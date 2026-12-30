// The tablet over Wi-Fi (#972): the extension's `tablet.js` and `paired.js` against the real Java of
// Device Link, `BrowserLink.java`, compiled here and run on 127.0.0.1 by `BrowserLinkStandIn.java`, so
// both sides are proven to speak one protocol. First in Node, then in a headless Brave with a copy of
// the extension whose manifest lets it reach the stand-in's port: the shipped one allows port 53318
// only. Runs where `javac` is: node --test extension/test/tablet.test.mjs
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE, openBrave } from '../../../../trials/brave-extension/open.mjs'
import { callTablet, finishPairing, nextCounter, PORT, startPairing, tabletAddress, TabletError } from '../tablet.js'

const EXTENSION = path.join(import.meta.dirname, '..')
/** The adapter the extension ships with: its manifest and background worker (#997). */
const SHELL = path.join(EXTENSION, 'shells', 'extension')
/** The reader is a product of the build, so it comes from there (#923). */
const BUILT = process.env.INK_PAGES_EXTENSION
const READER = 'page-reader.wasm'
const DEVICE_LINK = path.join(import.meta.dirname, '../../../../plugins/device-link/native')
// Device Link's Java and the shared HTTP reading it imports from sn-adapter (#791).
const DEVICE_LINK_SOURCES = [path.join(DEVICE_LINK, 'src'), path.join(import.meta.dirname, '../../../../packages/sn-adapter/native')].join(path.delimiter)
const onPath = (name) => ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, name)))
const java = { skip: !onPath('javac') && 'no javac on this computer' }
const brave = { skip: java.skip || (!onPath(BRAVE) && 'no Brave on this computer') }
const NOTE = '/storage/emulated/0/Note/Tests/Plans.note'
/** How long a line from the stand-in may take, in ms: a pairing step's own limit. */
const WAIT = 10_000
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

let work, note, tablet

/** The stand-in tablet: its port, and each line it prints, read in order by `next`. */
function standIn(classes, folder) {
  const child = spawn('java', ['-cp', classes, 'com.relay.localsend.BrowserLinkStandIn', folder, note.file], { stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = []
  const waiting = []
  let buffer = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    for (let end; (end = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(end + 1)) {
      lines.push(buffer.slice(0, end))
      waiting.splice(0).forEach((wake) => wake())
    }
  })
  /** The next line that starts with `kind`, past every line read before. */
  let read = 0
  const next = async (kind) => {
    for (const end = Date.now() + WAIT; Date.now() < end;) {
      while (read < lines.length) {
        const line = lines[read++]
        if (line.startsWith(`${kind} `)) return line.slice(kind.length + 1)
      }
      await Promise.race([new Promise((wake) => waiting.push(wake)), new Promise((wake) => setTimeout(wake, 200))])
    }
    throw new Error(`the stand-in printed no ${kind}; it printed: ${lines.join(' | ')}`)
  }
  const unread = () => lines.slice(read)
  // Its standard input closed, it stops; the kill, by this child's own PID, makes sure.
  return { child, folder, next, unread, stop: () => { child.stdin.end(); child.kill() } }
}

before(async () => {
  if (java.skip) return
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-tablet-'))
  const classes = path.join(work, 'classes')
  const built = spawnSync('javac', ['--release', '8', '-encoding', 'UTF-8', '-Xlint:-options', '-sourcepath', DEVICE_LINK_SOURCES,
    '-d', classes, path.join(DEVICE_LINK, 'tests/com/relay/localsend/BrowserLinkStandIn.java')], { encoding: 'utf8' })
  assert.equal(built.status, 0, built.stderr)
  note = { file: path.join(work, 'Plans.note'), bytes: new Uint8Array(70_000).map((_, at) => (at * 31) % 251) }
  fs.writeFileSync(note.file, note.bytes)
  fs.mkdirSync(path.join(work, 'tablet'))
  tablet = standIn(classes, path.join(work, 'tablet'))
  tablet.port = Number(await tablet.next('port'))
  tablet.classes = classes
})
after(() => {
  tablet?.stop()
  if (work) fs.rmSync(work, { recursive: true, force: true })
})

/** Pairs from Node as the extension does, the code read from the tablet's screen (its output). */
async function pairFromNode() {
  const started = await startPairing(tabletAddress('127.0.0.1', tablet.port))
  const pairing = await finishPairing(started, await tablet.next('code'))
  assert.equal(await tablet.next('ended'), 'paired')
  return { pairing, counter: 0 }
}

const ask = async (paired, request, options) => {
  paired.counter = nextCounter(paired.counter)
  return callTablet(paired.pairing, paired.counter, request, options)
}

test('a paired extension gets a note, the open page and an edit\'s answer in the request that asked', java, async () => {
  const paired = await pairFromNode()
  const pulled = await ask(paired, { request: 'pull', path: NOTE })
  assert.deepEqual(pulled.json, { status: 200, bytes: note.bytes.length, sha256: sha256(note.bytes) })
  assert.equal(sha256(pulled.bytes), sha256(note.bytes))
  assert.equal(JSON.parse(await tablet.next('call')).path, NOTE)
  assert.deepEqual((await ask(paired, { request: 'page' })).json, { status: 200, ok: true, openNote: NOTE, page: 1 })
  const edit = { request: 'edit', args: { path: NOTE, ops: [], edit: 'a'.repeat(32) }, base: sha256(note.bytes) }
  assert.deepEqual((await ask(paired, edit)).json, { status: 200, ok: true, written: 1 })
  assert.equal((await ask(paired, { request: 'edit', args: edit.args, base: 'b'.repeat(64) })).json.refusal, 'changed')
  assert.equal((await ask(paired, { request: 'edit-result', edit: 'a'.repeat(32) })).json.state, 'done')
  // The pairing keys cannot leave the extension.
  await assert.rejects(crypto.subtle.exportKey('raw', paired.pairing.request))
})

test('a wrong code is refused, and the tablet keeps nothing', java, async () => {
  const started = await startPairing(tabletAddress('127.0.0.1', tablet.port))
  const shown = await tablet.next('code')
  const wrong = String((Number(shown) + 1) % 1e6).padStart(6, '0')
  await assert.rejects(finishPairing(started, wrong), (error) => error instanceof TabletError && error.kind === 'wrong-code')
  assert.equal(await tablet.next('ended'), 'failed')
  await assert.rejects(finishPairing(started, 'one'), { kind: 'bad-code' })
})

test('the same request sent twice runs once, and an old counter is refused', java, async () => {
  const paired = await pairFromNode()
  paired.counter = nextCounter(paired.counter)
  await callTablet(paired.pairing, paired.counter, { request: 'page' })
  await assert.rejects(callTablet(paired.pairing, paired.counter, { request: 'page' }), { kind: 'replayed', status: 409 })
  await assert.rejects(callTablet(paired.pairing, paired.counter - 1, { request: 'page' }), { kind: 'replayed' })
})

test('forget ends the pairing on the tablet', java, async () => {
  const paired = await pairFromNode()
  assert.equal((await ask(paired, { request: 'forget' })).json.forgotten, true)
  await assert.rejects(ask(paired, { request: 'page' }), { kind: 'refused', status: 403 })
})

/**
 * Someone on the Wi-Fi who answers instead of the tablet: a well-formed start, then commitments he
 * cannot open for the right bits. The extension stops at its first check, so he gets only the opening
 * of round 0; and after a pairing, an answer that is not the tablet's is never taken as data.
 */
test('someone who answers instead of the tablet learns one bit at most and gets nothing', java, async (t) => {
  const seen = []
  const fake = http.createServer(async (request, response) => {
    const body = Buffer.concat(await Array.fromAsync(request))
    seen.push(body)
    const { publicKey } = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', publicKey))
    const reply = request.url.endsWith('/call') ? crypto.getRandomValues(new Uint8Array(64))
      : body[0] === 0 ? Buffer.concat([crypto.getRandomValues(new Uint8Array(16)), spki]) : crypto.getRandomValues(new Uint8Array(48))
    response.end(reply)
  })
  await new Promise((done) => fake.listen(0, '127.0.0.1', done))
  t.after(() => fake.close())
  const started = await startPairing(tabletAddress('127.0.0.1', fake.address().port))
  await assert.rejects(finishPairing(started, '123456'), { kind: 'not-the-tablet' })
  // The start, round 0 (a commitment only), and round 1, which opens round 0: nothing after.
  assert.equal(seen.length, 3)
  const paired = await pairFromNode()
  const impostor = { ...paired.pairing, port: fake.address().port }
  await assert.rejects(callTablet(impostor, nextCounter(0), { request: 'page' }), { kind: 'not-the-tablet' })
})

/**
 * A tablet that knows the code and plays every round, but holds another key: its last tag is wrong, so
 * the extension keeps no pairing. It also proves that the commitments in Node's own HMAC match
 * `tablet.js`'s.
 */
test('a tablet whose last tag does not prove the key is refused', async (t) => {
  const code = 271828
  const label = (name) => Buffer.from(`inktools-browser/1 ${name}`)
  const commit = (nonce, side, ex, index, bit) => createHmac('sha256', nonce)
    .update(Buffer.concat([label('commit'), Buffer.from(side), ex.sid, Buffer.from([index]), ex.pkE, ex.pkT, Buffer.from([bit])])).digest()
  let ex = null
  let nb = null
  const fake = http.createServer(async (request, response) => {
    const body = Buffer.concat(await Array.fromAsync(request))
    if (body[0] === 0) {
      const { publicKey } = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
      ex = { sid: randomBytes(16), pkE: body.subarray(1), pkT: Buffer.from(await crypto.subtle.exportKey('spki', publicKey)) }
      return response.end(Buffer.concat([ex.sid, ex.pkT]))
    }
    const index = body[17]
    const opened = index === 0 ? Buffer.alloc(16) : nb
    if (index === 20) return response.end(Buffer.concat([opened, randomBytes(16), randomBytes(32)]))
    nb = randomBytes(16)
    response.end(Buffer.concat([opened, commit(nb, 'tablet', ex, index, (code >> index) & 1)]))
  })
  await new Promise((done) => fake.listen(0, '127.0.0.1', done))
  t.after(() => fake.close())
  const started = await startPairing(tabletAddress('127.0.0.1', fake.address().port))
  await assert.rejects(finishPairing(started, String(code)), { kind: 'not-the-tablet' })
})

test('the port and the largest request are the Java\'s own values', async () => {
  const java = fs.readFileSync(path.join(DEVICE_LINK, 'src/com/relay/localsend/BrowserLink.java'), 'utf8')
  const tablet = await import('../tablet.js')
  assert.equal(tablet.PORT, Number(/int PORT = (\d+);/.exec(java)[1]))
  assert.equal(tablet.MOST.call, 1024 * 1024 + 1024)
  assert.match(java, /int MAX_CALL_BYTES = 1024 \* 1024 \+ 1024;/)
})

test('an address off the home network is refused before any request', () => {
  for (const host of ['8.8.8.8', 'tablet.example', '192.168.1.300', '::1']) {
    assert.throws(() => tabletAddress(host), { kind: 'bad-address' })
  }
  assert.deepEqual(tabletAddress('192.168.1.20'), { host: '192.168.1.20', port: 53318 })
})

test('no request leaves for an address off the home network, also one a pairing kept', async (t) => {
  const sent = t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(), { status: 400 }))
  const request = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  await assert.rejects(startPairing({ host: '8.8.8.8', port: 53318 }), { kind: 'bad-address' })
  await assert.rejects(callTablet({ host: '8.8.8.8', port: 53318, id: new Uint8Array(16), request }, 1, { request: 'page' }), { kind: 'bad-address' })
  assert.equal(sent.mock.callCount(), 0)
})

test('the manifest lets the page reach the tablet\'s port and Supernote Cloud\'s sites (#363), and nothing else', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(SHELL, 'manifest.json'), 'utf8'))
  const connect = /connect-src ([^;]*);/.exec(manifest.content_security_policy.extension_pages)[1]
  assert.equal(connect, `'self' http://*:${PORT} https://*.supernote.com https://*.amazonaws.com`)
})

// MARK: In Brave

/** A copy of the extension that may reach the stand-in, with an empty page to run modules in. */
function testBuild({ widened = true, worker = true } = {}) {
  const copy = path.join(work, `extension-${widened}-${worker}`)
  if (fs.existsSync(copy)) return copy
  fs.mkdirSync(copy)
  for (const name of fs.readdirSync(EXTENSION)) {
    if (/\.(js|html|css|json)$/.test(name)) fs.copyFileSync(path.join(EXTENSION, name), path.join(copy, name))
  }
  for (const name of fs.readdirSync(SHELL)) {
    fs.writeFileSync(path.join(copy, name), fs.readFileSync(path.join(SHELL, name), 'utf8').replaceAll("'../../", "'./"))
  }
  if (BUILT) fs.copyFileSync(path.join(BUILT, READER), path.join(copy, READER))
  fs.cpSync(path.join(EXTENSION, 'icons'), path.join(copy, 'icons'), { recursive: true })
  const manifest = JSON.parse(fs.readFileSync(path.join(copy, 'manifest.json'), 'utf8'))
  const csp = manifest.content_security_policy.extension_pages
  const shipped = `connect-src 'self' http://*:${PORT} `
  assert.ok(csp.includes(shipped))
  // The stand-in takes any free port, so the copy may reach every port, of this computer only.
  if (widened) manifest.content_security_policy.extension_pages = csp.replace(shipped, "connect-src 'self' http://127.0.0.1:* ")
  fs.writeFileSync(path.join(copy, 'manifest.json'), JSON.stringify(manifest))
  // Loads the shell adapter as `page.html` does (#997): `queue.saveEdit` asks `shell.offers`.
  fs.writeFileSync(path.join(copy, 'probe.html'), '<!doctype html><title>probe</title><script type="module" src="page-shell.js"></script>')
  // With no worker, only the test opens the database, at the version it chooses.
  if (!worker) fs.writeFileSync(path.join(copy, 'background.js'), '')
  return copy
}

async function attach(browser, targetId) {
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true })
  return async (expression) => {
    const { result, exceptionDetails } = await browser.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId)
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
}

/** Runs in a page once it has loaded. A new tab is a finished blank page first, which has no database. */
async function attachPage(browser, targetId) {
  const run = await attach(browser, targetId)
  for (const end = Date.now() + WAIT; Date.now() < end; await new Promise((wake) => setTimeout(wake, 20))) {
    // The page that loads replaces the blank one, so a question asked in between is lost.
    if (await run("location.href !== 'about:blank' && document.readyState === 'complete'").catch(() => false)) return run
  }
  throw new Error('Brave did not load the page')
}

/** The id Brave gives an extension loaded from a folder: SHA-256 of its path, in the letters a to p. */
const unpackedId = (folder) => [...createHash('sha256').update(fs.realpathSync(folder)).digest('hex').slice(0, 32)]
  .map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join('')

async function workerId(browser) {
  for (const end = Date.now() + WAIT; Date.now() < end; await new Promise((wake) => setTimeout(wake, 50))) {
    const { targetInfos } = await browser.send('Target.getTargets')
    const worker = targetInfos.find(({ type, url }) => type === 'service_worker' && url.endsWith('/background.js'))
    if (worker) return new URL(worker.url).host
  }
  throw new Error('Brave did not start the extension')
}

test('in Brave: version 7 of the database keeps the notes of version 1 and adds the tablet, the sends (#448), the settings (#927), the histories (#314), the sessions (#363) and the kept log lines (#767)', brave, async (t) => {
  const copy = testBuild({ worker: false })
  const browser = await openBrave({ extension: copy, args: ['--headless=new'] })
  t.after(() => browser.finish())
  const id = unpackedId(copy)
  const { targetId } = await browser.send('Target.createTarget', { url: `chrome-extension://${id}/probe.html` })
  const run = await attachPage(browser, targetId)
  await run(`new Promise((done, failed) => {
    const open = indexedDB.open('ink-pages', 1)
    open.onupgradeneeded = () => {
      const base = open.result
      base.createObjectStore('notes', { keyPath: 'id' }).createIndex('hash', 'hash')
      base.createObjectStore('words', { keyPath: 'id' })
      const edits = base.createObjectStore('edits', { keyPath: 'seq', autoIncrement: true })
      edits.createIndex('key', 'key', { unique: true })
      edits.createIndex('note', 'note')
      base.createObjectStore('backups', { keyPath: 'id' }).createIndex('note', 'note')
      open.transaction.objectStore('notes').add({ id: 'old', name: 'Old', size: 1, hash: 'h', route: 'computer', kept: 1, opened: 1, copy: new Blob([]) })
    }
    open.onsuccess = () => { open.result.close(); done() }
    open.onerror = () => failed(open.error)
  })`)
  assert.deepEqual(await run(`(async () => {
    const store = await import('./store.js')
    const library = await import('./library.js')
    return { stores: [...(await store.database()).objectStoreNames], notes: (await library.listNotes()).map(({ id }) => id) }
  })()`), { stores: ['backups', 'edits', 'events', 'history', 'logs', 'notes', 'sessions', 'settings', 'tablets', 'words'], notes: ['old'] })
})

test('in Brave: pairs, pulls, reads the open page and sends a waiting edit through the queue', { skip: brave.skip || (!BUILT && 'no build: make extension') }, async (t) => {
  const browser = await openBrave({ extension: testBuild(), args: ['--headless=new'] })
  t.after(() => browser.finish())
  const id = await workerId(browser)
  const { targetId } = await browser.send('Target.createTarget', { url: `chrome-extension://${id}/probe.html` })
  const run = await attachPage(browser, targetId)

  await run(`import('./paired.js').then((paired) => paired.startTabletPairing('127.0.0.1', ${tablet.port}))`)
  const code = await tablet.next('code')
  assert.deepEqual(await run(`import('./paired.js').then((paired) => paired.finishTabletPairing('${code}'))`), { host: '127.0.0.1', port: tablet.port })
  assert.equal(await tablet.next('ended'), 'paired')
  // Brave sent the extension's own Origin, and the tablet tied the pairing to it.
  const kept = fs.readFileSync(path.join(tablet.folder, 'browser-pairings.txt'), 'utf8').trim().split('\n').at(-1).split(' ')
  assert.equal(kept[2], `chrome-extension://${id}`)

  const pulled = await run(`import('./paired.js').then(async (paired) => {
    const { json, bytes } = await paired.pullFromTablet('${NOTE}')
    const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
    return { json, sum }
  })`)
  assert.deepEqual(pulled, { json: { status: 200, bytes: note.bytes.length, sha256: sha256(note.bytes) }, sum: sha256(note.bytes) })
  assert.equal((await run("import('./paired.js').then((paired) => paired.tabletPage())")).json.page, 1)

  // The real queue: the page keeps the edit, the worker sends it through the tablet's destination.
  const ops = [{ op: 'deleteElements', page: 0, nums: [3] }]
  await run(`(async () => {
    const [library, queue] = await Promise.all([import('./library.js'), import('./queue.js')])
    // Editing is on here: editing.test.mjs tests the notice before it (#927).
    await (await import('./editing.js')).turnOnEditing()
    const id = await library.keepNote({ name: 'Plans', copy: new Blob([new Uint8Array(${JSON.stringify([...note.bytes.slice(0, 4)])})]),
      hash: '${sha256(note.bytes)}', words: [[]], route: 'tablet' })
    await queue.saveEdit({ note: id, base: '${sha256(note.bytes)}', change: { path: '${NOTE}', ops: ${JSON.stringify(ops)} } })
  })()`)
  let call
  while (!(call = JSON.parse(await tablet.next('call'))).request.startsWith('edit'));
  assert.equal(call.request, 'edit')
  assert.deepEqual(call.args.ops, ops)
  assert.match(call.args.edit, /^[0-9a-f]{32}$/)
  await run(`(async () => {
    const queue = await import('./queue.js')
    for (const end = Date.now() + ${WAIT}; Date.now() < end; await new Promise((wake) => setTimeout(wake, 50))) {
      if ((await queue.waitingEdits()).length === 0) return
    }
    throw new Error('the edit is still waiting')
  })()`)

  // A note deleted on the tablet refuses its edit, named `gone` as on every connection (#903): nothing
  // ran, so the edit is never left in doubt.
  assert.deepEqual(await run(`(async () => {
    const [library, queue] = await Promise.all([import('./library.js'), import('./queue.js')])
    const id = (await library.listNotes())[0].id
    await queue.saveEdit({ note: id, base: '${sha256(note.bytes)}', change: { path: '/storage/emulated/0/Note/Gone.note', ops: [] } })
    for (const end = Date.now() + ${WAIT}; Date.now() < end; await new Promise((wake) => setTimeout(wake, 50))) {
      const [edit] = await queue.waitingEdits()
      if (edit?.reason) return { state: edit.state, reason: edit.reason }
    }
    throw new Error('the edit is still in doubt')
  })()`), { state: 'refused', reason: 'gone' })

  // What the database keeps cannot be exported.
  assert.equal(await run(`(async () => {
    const store = await import('./store.js')
    const kept = await store.transaction(['tablets'], 'readonly', ({ tablets }) => store.answer(tablets.get('tablet')))
    return crypto.subtle.exportKey('raw', kept.request).then(() => 'exported', () => 'refused')
  })()`), 'refused')
})

test('in Brave: the shipped manifest lets no request reach another port', brave, async (t) => {
  const browser = await openBrave({ extension: testBuild({ widened: false }), args: ['--headless=new'] })
  t.after(() => browser.finish())
  const id = await workerId(browser)
  const { targetId } = await browser.send('Target.createTarget', { url: `chrome-extension://${id}/probe.html` })
  const run = await attachPage(browser, targetId)
  assert.equal(await run(`import('./paired.js').then((paired) => paired.startTabletPairing('127.0.0.1', ${tablet.port}))
    .then(() => 'reached', (error) => error.kind ?? error.message)`), 'unreachable')
  assert.deepEqual(tablet.unread().filter((line) => line.startsWith('code ')), [])
})

test('in Brave: a web page cannot make the tablet show a code', brave, async (t) => {
  const page = `<!doctype html><script>
    const body = new Uint8Array(92)
    Promise.allSettled([
      fetch('http://127.0.0.1:${tablet.port}/inktools/v1/pair', { method: 'POST', mode: 'no-cors', body }),
      fetch('http://127.0.0.1:${tablet.port}/inktools/v1/pair', { method: 'POST', body }),
    ]).then((all) => { document.title = all.map(({ status }) => status).join(' ') })
  </script>`
  const site = http.createServer((request, response) => response.end(page))
  await new Promise((done) => site.listen(0, '127.0.0.1', done))
  t.after(() => site.close())
  const browser = await openBrave({ extension: testBuild(), args: ['--headless=new'] })
  t.after(() => browser.finish())
  const { targetId } = await browser.send('Target.createTarget', { url: `http://127.0.0.1:${site.address().port}/` })
  const run = await attach(browser, targetId)
  for (const end = Date.now() + WAIT; Date.now() < end && !(await run('document.title')); await new Promise((wake) => setTimeout(wake, 50)));
  // The no-cors request reached the tablet with the page's Origin and was refused; the other could not read.
  assert.equal(await run('document.title'), 'fulfilled rejected')
  assert.deepEqual(tablet.unread().filter((line) => line.startsWith('code ')), [])
})

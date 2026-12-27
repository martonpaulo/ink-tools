// Settings (#921) and the tablet reached from it (#493). In Node: every connection of `destinations.js`
// has its words, and the pairing's first step calls no address off the home network. In a headless Brave,
// with the build and `ContractTabletStandIn.java` on 127.0.0.1: a person pairs from Settings, sees the
// tablet's notes under Start, opens one, turns the tablet off and on, and forgets it; a tablet out of
// reach, and an address off the home network, give one sentence with one action.
//   INK_PAGES_EXTENSION=<build> node --test extension/test/settings.test.mjs
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { destinations } from '../destinations.js'
import { drive } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

const DEVICE_LINK = path.join(import.meta.dirname, '../../../../plugins/device-link/native')
// Device Link's Java and the shared HTTP reading it imports from sn-adapter (#791).
const DEVICE_LINK_SOURCES = [path.join(DEVICE_LINK, 'src'), path.join(import.meta.dirname, '../../../../packages/sn-adapter/native')].join(path.delimiter)
const onPath = (name) => ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, name)))
const extension = process.env.INK_PAGES_EXTENSION
const inBrave = {
  skip: !extension ? 'no build: make extension' : !onPath(BRAVE) ? 'no Brave on this computer' : !onPath('javac') && 'no javac on this computer',
  timeout: 120_000,
}
/** How long a line from the stand-in may take, in ms. */
const WAIT = 10_000

test('every connection has its words: name, state, account, setup, forget and each step', () => {
  for (const [route, connection] of Object.entries(destinations)) {
    const words = COPY.connection(route)
    assert.ok(words, `copy.js has no words for the route ${route}`)
    for (const key of ['name', 'needs', 'setUp', 'setUpTitle', 'forget', 'forgetTitle', 'forgetDetail', 'forgetFailed', 'place', 'listTitle']) {
      assert.equal(typeof words[key], 'string', `${route}: ${key}`)
    }
    for (const key of ['account', 'details']) assert.equal(typeof words[key], 'function', `${route}: ${key}`)
    for (const { ask } of connection.steps) {
      for (const key of ['label', 'hint', 'action']) assert.equal(typeof words.steps[ask]?.[key], 'string', `${route}: step ${ask} ${key}`)
    }
  }
})

test('the first step of a pairing calls no address off the home network', async (t) => {
  const sent = t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(), { status: 400 }))
  const [address] = destinations.tablet.steps
  for (const typed of ['8.8.8.8', '100.64.0.1', '172.32.0.1', 'tablet.example', '192.168.1.20:80:1', 'http://192.168.1.20', '']) {
    await assert.rejects(address.go(typed), { kind: 'bad-address' }, typed)
  }
  assert.equal(sent.mock.callCount(), 0)
  assert.match(COPY.connectionFailure('bad-address', 'tablet'), /home network/)
})

// MARK: In Brave

let work, tablet

/** The stand-in tablet: `next(kind)` reads its next line of that kind. */
function standIn(classes, keys, notes) {
  const child = spawn('java', ['-cp', classes, 'com.relay.localsend.ContractTabletStandIn', keys, notes], { stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = []
  let buffer = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    for (let end; (end = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(end + 1)) lines.push(buffer.slice(0, end))
  })
  let read = 0
  const next = async (kind) => {
    for (const end = Date.now() + WAIT; Date.now() < end; await new Promise((wake) => setTimeout(wake, 20))) {
      while (read < lines.length) {
        const line = lines[read++]
        if (line.startsWith(`${kind} `)) return line.slice(kind.length + 1)
      }
    }
    throw new Error(`the stand-in printed no ${kind}; it printed: ${lines.join(' | ')}`)
  }
  // Its standard input closed, it stops; the kill, by this child's own PID, makes sure.
  return { next, stop: () => { child.stdin.end(); child.kill() } }
}

before(async () => {
  if (inBrave.skip) return
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-settings-'))
  const classes = path.join(work, 'classes')
  const built = spawnSync('javac', ['--release', '8', '-encoding', 'UTF-8', '-Xlint:-options', '-sourcepath', DEVICE_LINK_SOURCES,
    '-d', classes, path.join(import.meta.dirname, 'ContractTabletStandIn.java')], { encoding: 'utf8' })
  assert.equal(built.status, 0, built.stderr)
  const notes = path.join(work, 'notes')
  fs.mkdirSync(notes)
  fs.mkdirSync(path.join(work, 'keys'))
  fs.copyFileSync(sample(WITH_WORDS).file, path.join(notes, `${WITH_WORDS}.note`))
  tablet = standIn(classes, path.join(work, 'keys'), notes)
  tablet.port = Number(await tablet.next('port'))
})
after(() => {
  tablet?.stop()
  if (work) fs.rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
})

/** A copy of the build that may reach the stand-in: the shipped one allows port 53318 only, on any address. */
function widened() {
  const copy = path.join(work, 'extension')
  if (fs.existsSync(copy)) return copy
  fs.cpSync(extension, copy, { recursive: true })
  const file = path.join(copy, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  const csp = manifest.content_security_policy.extension_pages
  manifest.content_security_policy.extension_pages = csp.replace("connect-src 'self' http://*:53318 ", "connect-src 'self' http://127.0.0.1:* ")
  assert.notEqual(manifest.content_security_policy.extension_pages, csp)
  fs.writeFileSync(file, JSON.stringify(manifest))
  return copy
}

const text = (id) => `document.getElementById('${id}').textContent`
const click = (selector) => `document.querySelector(${JSON.stringify(selector)}).click()`
const words = COPY.connection('tablet')
/** The note of the stand-in is kept, as a note of the tablet. */
const KEPT_FROM_TABLET = `(await (await import('./library.js')).listNotes())
  .some(({ name, route }) => name === '${WITH_WORDS}.note' && route === 'tablet')`

/** Opens Settings from Start, as the person does. */
async function openSettings(page) {
  await page.evaluate(click('#open-settings'))
  await page.until(`document.body.dataset.view === 'settings' && document.querySelector('#connections li')`)
}

/** Types into the open setup dialog and submits its step. */
async function answerStep(page, value) {
  await page.evaluate(`(() => { const field = document.getElementById('setup-field'); field.focus(); field.value = ${JSON.stringify(value)} })()`)
  await page.evaluate(click('#setup-go'))
}

test('in Brave: pairs from Settings, lists and opens a tablet note, turns the tablet off and on, and forgets it', inBrave, async () => {
  const page = await drive(widened(), { width: 1200, height: 800 })
  try {
    await openSettings(page)
    assert.equal(await page.evaluate(text('connection-tablet-status')), words.needs)
    assert.equal(await page.evaluate("document.querySelectorAll('#connections li').length"), Object.keys(destinations).length)
    // Nothing that cannot be changed is outside Details: the count of notes and Brave's count are inside it.
    assert.equal(await page.evaluate("document.getElementById('settings-details').open"), false)
    assert.ok(await page.evaluate(`document.getElementById('details-rows').textContent.includes('Brave')`))

    await page.evaluate(click('#connections button'))
    await page.until("document.getElementById('setup').open")
    await answerStep(page, `127.0.0.1:${tablet.port}`)
    const code = await tablet.next('code')
    await page.until(`${text('setup-label')} === ${JSON.stringify(words.steps.code.label)}`)
    // Enter in the field goes on with the step, as the primary button does.
    await page.evaluate(`(() => { const field = document.getElementById('setup-field'); field.focus(); field.value = '${code}' })()`)
    await page.press('Enter')
    assert.equal(await tablet.next('ended'), 'paired')
    await page.until("!document.getElementById('setup').open")
    await page.until(`${text('connection-tablet-status')} === 'On'`)
    assert.equal(await page.evaluate(text('connection-tablet-about')), words.account({ host: '127.0.0.1' }))
    assert.equal(await page.evaluate("document.querySelector('#connection-tablet-switch').checked"), true)

    await page.evaluate(click('#settings-done'))
    await page.until(`document.body.dataset.view === 'start' && document.querySelector('#places .kept-note')`)
    assert.equal(await page.evaluate("document.querySelector('#places h3').textContent"), words.listTitle)
    assert.equal(await page.evaluate("document.querySelector('#places .kept-note').textContent"), WITH_WORDS)
    await page.evaluate(click('#places .kept-note'))
    await page.until(`document.body.dataset.view === 'reading' && ${text('name')} === '${WITH_WORDS}.note'`)
    await page.until(`${text('place')}.endsWith('On the Tablet')`)
    // The page keeps the note it opened in its own time: a reload before that would lose it.
    await page.until(KEPT_FROM_TABLET)

    // Off: the pairing and the kept note stay, and Start lists nothing from the tablet.
    await page.reload("document.querySelector('#places .place[data-state=listed]')")
    await openSettings(page)
    await page.evaluate(click('#connection-tablet-switch'))
    await page.until(`${text('connection-tablet-status')} === 'Off'`)
    await page.evaluate(click('#settings-done'))
    await page.until(`document.body.dataset.view === 'start' && document.querySelector('#places .place[data-state=off]')`)
    assert.ok(await page.evaluate(`[...document.querySelectorAll('#kept .name')].some(({ textContent }) => textContent === '${WITH_WORDS}.note')`))
    await openSettings(page)
    await page.evaluate(click('#connection-tablet-switch'))
    await page.until(`${text('connection-tablet-status')} === 'On'`)

    // Forget: the tablet is asked to end the pairing, and the row asks to pair again.
    await page.evaluate(click('#connections .controls button'))
    await page.until("document.getElementById('forget').open")
    await page.evaluate(click('#forget-go'))
    await page.until(`${text('connection-tablet-status')} === ${JSON.stringify(words.needs)}`)
    // The note opened from the tablet stays kept, and so would its waiting edits.
    assert.ok(await page.evaluate(`(async () => ${KEPT_FROM_TABLET})()`))
  } finally {
    await page.brave.finish()
  }
})

test('in Brave: a tablet out of reach, or an address off the home network, gives one sentence with one action', inBrave, async () => {
  const closed = http.createServer()
  await new Promise((done) => closed.listen(0, '127.0.0.1', done))
  const { port } = closed.address()
  await new Promise((done) => closed.close(done))
  const page = await drive(widened(), { width: 1200, height: 800 })
  try {
    await openSettings(page)
    await page.evaluate(click('#connections button'))
    await page.until("document.getElementById('setup').open")
    await answerStep(page, `127.0.0.1:${port}`)
    await page.until(`${text('setup-notice')} === ${JSON.stringify(COPY.connectionFailure('unreachable', 'tablet'))}`)
    await answerStep(page, '8.8.8.8')
    await page.until(`${text('setup-notice')} === ${JSON.stringify(COPY.connectionFailure('bad-address', 'tablet'))}`)
    // Only the extension's own files were asked for: no request left for 8.8.8.8.
    assert.deepEqual(page.requests.filter((url) => !url.startsWith('chrome-extension://') && !url.includes(`127.0.0.1:${port}`)), [])
  } finally {
    await page.brave.finish()
  }
})

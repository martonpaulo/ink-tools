// Supernote Cloud (#363). In Node, against the stand-in of `fake-cloud.mjs`: the cases of the contract (#903)
// and of a whole-note save (`save-contract.mjs`, #891) on the cloud's connection, its choice to replace a note
// or not, and what its client refuses. In a headless Brave, with the build, the same stand-in on 127.0.0.1 and
// Brave told to find the cloud's hosts there: one test for each criterion. No request reaches Supernote Cloud
// or any address of Ratta.
//   INK_PAGES_EXTENSION=<build> node --test extension/test/cloud.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { Reader } from '../reader.js'
import { cloudConnectionOver, ROUTE, SITES } from '../cloud.js'
import { KNOWS, SIGNED_OUT, STATES, WAITS } from '../connection.js'
import { COPY } from '../copy.js'
import { replaceNote, sha256 as sha256Of } from '../save.js'
import { contractTests } from './contract.mjs'
import { drive } from './driver.mjs'
import { CODE, EMAIL, FakeCloud, NOTES, PASSWORD, toStandIn } from './fake-cloud.mjs'
import { sample } from './samples.mjs'
import { saveContract } from './save-contract.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const onPath = (name) => ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, name)))
const inBrave = { skip: !extension ? 'no build: make extension' : !onPath(BRAVE) && 'no Brave on this computer', timeout: 120_000 }
const md5 = (text) => createHash('md5').update(text).digest('hex')
const words = COPY.connection(ROUTE)
const TESTS = `${NOTES}/Tests`

// MARK: In Node

/** The cloud's connection over the stand-in, with its session in memory and the browser's parts recorded. */
function rig(cloud, { granted = true } = {}) {
  const kept = { record: null }
  const asked = []
  const parts = {
    fetch: cloud.fetcher(),
    kept: {
      get: async () => kept.record,
      put: async (record) => { kept.record = structuredClone(record) },
      forget: async () => { kept.record = null },
    },
    permissions: { request: async (origins) => (asked.push(['request', origins]), granted), remove: async (origins) => (asked.push(['remove', origins]), true) },
    rule: { add: async () => asked.push(['rule']), remove: async () => asked.push(['no rule']) },
  }
  return { kept, asked, parts, connection: cloudConnectionOver(parts) }
}

/** Signs in through the connection's steps, as Settings walks them: the email and the password, then the code when asked. */
async function signInBySteps(connection, cloud) {
  await connection.allow()
  const [account, code] = connection.steps
  const said = await account.go(EMAIL, PASSWORD)
  if (cloud.wantCode) {
    assert.equal(said?.done, undefined, 'the code step follows')
    await code.go(CODE)
  } else {
    assert.equal(said?.done, true, 'no code was asked, so the setup ends')
  }
}

contractTests('Supernote Cloud', async () => {
  const cloud = new FakeCloud()
  const { connection, parts } = rig(cloud)
  await signInBySteps(connection, cloud)
  const unreachable = async () => { throw new TypeError('Failed to fetch') }
  return {
    connection,
    lost: cloudConnectionOver({ ...parts, fetch: unreachable }),
    hold: async (name, bytes) => cloud.hold(`${TESTS}/${name}`, bytes),
    gone: `${TESTS}/Gone.note`,
    change: () => ({ move: [] }),
    close: () => {},
  }
}, { whole: 'the cloud takes whole notes only, through save.js' })

/** The cloud's connection over a new stand-in, signed in with no code. */
async function signedIn() {
  const cloud = new FakeCloud()
  cloud.wantCode = false
  const made = rig(cloud)
  await signInBySteps(made.connection, cloud)
  return { cloud, ...made }
}

saveContract(test, async () => {
  const { cloud, connection } = await signedIn()
  const where = `${TESTS}/Save.note`
  return {
    destination: connection,
    note: where,
    put: async (bytes) => (bytes === null ? cloud.files.delete(where) : cloud.hold(where, bytes)),
    read: async () => (cloud.files.has(where) ? new Uint8Array(cloud.files.get(where).bytes) : null),
    // The cloud's staged copy is in its file storage, never a file: a copy beside is any other file of its folder.
    beside: async () => [...cloud.files.keys()].some((one) => one !== where && one.startsWith(`${TESTS}/`)),
  }
}, 'Supernote Cloud')

test('the password is never kept: not after a refusal, nor after a sign-in with or without a code, and never sent as it is', async () => {
  for (const wantCode of [true, false]) {
    const cloud = new FakeCloud()
    cloud.wantCode = wantCode
    const { connection, kept } = rig(cloud)
    await connection.allow()
    await assert.rejects(connection.steps[0].go(EMAIL, 'Wrong-Invented-1'), { kind: 'refused' })
    assert.equal(kept.record, null, 'a refusal keeps nothing')
    await signInBySteps(connection, cloud)
    const held = JSON.stringify(kept.record)
    for (const secret of [PASSWORD, md5(PASSWORD), CODE]) assert.ok(!held.includes(secret), `the kept session holds no secret but its token (code: ${wantCode})`)
    assert.ok(cloud.requests.every(({ body }) => !body.includes(PASSWORD) && !body.includes(md5(PASSWORD))), 'the password left only as its salted digest')
    assert.equal(kept.record.email, EMAIL)
    assert.ok(cloud.issued.includes(kept.record.token))
  }
})

test('Sign Out asks the service to end the session, and deletes it here even with no network', async () => {
  const cloud = new FakeCloud()
  cloud.wantCode = false
  const { connection, kept, asked, parts } = rig(cloud)
  await signInBySteps(connection, cloud)
  await connection.forget()
  assert.equal(cloud.calls('user/logout').length, 1)
  assert.equal(cloud.sessions.size, 0)
  assert.equal(kept.record, null)
  assert.deepEqual(asked.at(-1), ['remove', SITES], 'the site is given back')

  await signInBySteps(connection, cloud)
  const offline = cloudConnectionOver({ ...parts, fetch: async () => { throw new TypeError('Failed to fetch') } })
  await assert.rejects(offline.forget(), { kind: 'unreachable' }, 'the person is told the service did not answer')
  assert.equal(kept.record, null, 'the token is gone here in any case')
  assert.deepEqual(await connection.state(), { is: STATES.needs, account: null })
})

test('a session the service ended is a session that ended: the token goes, and the state says to sign in again', async () => {
  const cloud = new FakeCloud()
  cloud.wantCode = false
  const { connection, kept } = rig(cloud)
  await signInBySteps(connection, cloud)
  cloud.hold(`${TESTS}/One.note`, Buffer.from('one'))
  cloud.expire()
  await assert.rejects(connection.list(), { kind: SIGNED_OUT })
  assert.equal(kept.record.token, undefined)
  assert.deepEqual(await connection.state(), { is: STATES.needs, account: null, ended: true })
  assert.equal(await connection.on(), false)
  await assert.rejects(connection.read(`${TESTS}/One.note`), { kind: SIGNED_OUT })
})

test('the site is asked for first, and a refusal sends nothing and keeps nothing', async () => {
  const cloud = new FakeCloud()
  const { connection, kept, asked } = rig(cloud, { granted: false })
  await assert.rejects(connection.allow(), { kind: 'site-refused' })
  assert.deepEqual(asked, [['request', SITES]], 'no rule is added for a site the person refused')
  assert.equal(kept.record, null)
  assert.deepEqual(cloud.requests, [])
})

test('a wrong code is said, and the right one signs in', async () => {
  const cloud = new FakeCloud()
  const { connection, kept } = rig(cloud)
  await connection.allow()
  const [account, code] = connection.steps
  await account.go(EMAIL, PASSWORD)
  await assert.rejects(code.go('000000'), { kind: 'wrong-code' })
  assert.ok(code.again.includes('wrong-code'), 'the same step is asked again')
  await code.go(` ${CODE} `)
  assert.equal(typeof kept.record.token, 'string')
})

test('the list walks the folders under Note, and a note read is the one the cloud holds, checked by its MD5', async () => {
  const cloud = new FakeCloud()
  cloud.wantCode = false
  const { connection, parts } = rig(cloud)
  await signInBySteps(connection, cloud)
  cloud.hold(`${NOTES}/Top.note`, Buffer.from('top'))
  cloud.hold(`${TESTS}/Deep/Inside.note`, Buffer.from('inside'))
  cloud.hold(`${TESTS}/picture.png`, Buffer.from('not a note'))
  const { notes, more } = await connection.list()
  assert.equal(more, false)
  assert.deepEqual(notes.map(({ where, name }) => [where, name]).sort(),
    [[`${TESTS}/Deep/Inside.note`, 'Inside'], [`${NOTES}/Top.note`, 'Top']])
  assert.equal(Buffer.from((await connection.read(`${NOTES}/Top.note`)).bytes).toString(), 'top')
  // The storage gives other bytes than the cloud declares: the note did not arrive whole.
  const damaging = async (address, options) => {
    const answer = await cloud.fetcher()(address, options)
    return new URL(address).hostname.endsWith('.amazonaws.com') ? new Response('other bytes') : answer
  }
  await assert.rejects(cloudConnectionOver({ ...parts, fetch: damaging }).read(`${NOTES}/Top.note`), { kind: 'incomplete' })
})

const OLD = Buffer.from('the note as Ink Pages read it')
const NEW = new Uint8Array(Buffer.from('the note with the edit'))
const THEIRS = Buffer.from('the note with ink added on the tablet meanwhile')

/** Saves NEW over the note `where` of `cloud`, read as OLD, as the queue does. */
const saveOver = async (connection, where) => replaceNote(connection, { note: where, before: await sha256Of(OLD), bytes: NEW, backUp: async () => {} })

test('a save replaces the note in place, with its id and no second file, while the cloud holds the copy that was read', async () => {
  const { cloud, connection } = await signedIn()
  const where = cloud.hold(`${TESTS}/Plan.note`, OLD)
  const { id } = cloud.files.get(where)
  assert.equal(await saveOver(connection, where), 'replaced')
  assert.deepEqual(new Uint8Array(cloud.files.get(where).bytes), NEW)
  assert.equal(cloud.files.get(where).id, id, 'the same note, as the tablet knows it')
  assert.deepEqual([...cloud.files.keys()], [where])
  const [finish] = cloud.calls('file/2/files/upload/finish')
  const sent = JSON.parse(finish.body)
  assert.deepEqual([sent.path, sent.fileName, sent.content_hash, sent.size], ['NOTE/Note/Tests/', 'Plan.note', md5(NEW), NEW.length])
})

test('a note the cloud changed since it was read is never written over: the save says so and the cloud keeps its copy', async () => {
  const { cloud, connection } = await signedIn()
  const where = cloud.hold(`${TESTS}/Plan.note`, THEIRS)
  assert.equal(await saveOver(connection, where), 'changed')
  assert.deepEqual(cloud.files.get(where).bytes, THEIRS)
  assert.deepEqual(cloud.calls('file/2/files/upload/finish'), [], 'nothing was made the note')
})

test('a note changed in the cloud after the copy went to the storage, just before the one step, is never written over', async () => {
  const { cloud, parts } = await signedIn()
  const where = cloud.hold(`${TESTS}/Plan.note`, OLD)
  // The tablet saves the note while Ink Pages reads it to compare: after the download, before the last look.
  const fetch = cloud.fetcher()
  let changed = false
  const racing = cloudConnectionOver({ ...parts, fetch: async (address, options) => {
    const answer = await fetch(address, options)
    if (!changed && (options?.method ?? 'GET') === 'GET' && new URL(address).hostname.endsWith('.amazonaws.com')) {
      changed = true
      cloud.hold(where, THEIRS)
    }
    return answer
  } })
  assert.equal(await saveOver(racing, where), 'changed')
  assert.ok(changed)
  assert.deepEqual(cloud.files.get(where).bytes, THEIRS)
  assert.deepEqual(cloud.calls('file/2/files/upload/finish'), [])
})

test('a storage that refuses the copy leaves the note as it was, and a session that ended says so', async () => {
  const { cloud, connection } = await signedIn()
  const where = cloud.hold(`${TESTS}/Plan.note`, OLD)
  cloud.refuseUploads = 2
  await assert.rejects(saveOver(connection, where), (error) => error.kind === 'notSent' && error.cause?.kind === 'failed')
  assert.deepEqual(cloud.files.get(where).bytes, OLD)
  cloud.expire()
  await assert.rejects(saveOver(connection, where), (error) => error.kind === 'notSent' && error.cause?.kind === SIGNED_OUT)
  assert.deepEqual(cloud.files.get(where).bytes, OLD)
  assert.deepEqual(await connection.state(), { is: STATES.needs, account: null, ended: true })
})

test('an edit is never sent as it is: it waits for the queue\'s whole save, with no request, and is never in doubt', async () => {
  const cloud = new FakeCloud()
  const { connection } = rig(cloud)
  const edit = { key: 'k', note: { id: 'n', name: 'One', route: ROUTE, where: `${TESTS}/One.note` }, base: '0'.repeat(64), change: { move: [] } }
  assert.equal(connection.readOnly, undefined, 'its notes open for editing')
  assert.deepEqual(await connection.send(edit), { waits: WAITS.whole })
  assert.equal(await connection.knows(edit), KNOWS.absent)
  assert.deepEqual(cloud.requests, [])
})

// MARK: In Brave

let cloud, served, work

before(async () => {
  if (inBrave.skip) return
  cloud = new FakeCloud()
  served = await cloud.serve()
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-cloud-'))
})
after(async () => {
  await served?.close()
  if (work) fs.rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
})

/**
 * A copy of the build, `name`, whose cloud sites a person already allowed: Brave's own question cannot be
 * answered in a headless Brave, and it answers at once for a site allowed. With `destinations`, that file of
 * this folder replaces destinations.js.
 */
function copyOf(name, destinations) {
  const copy = path.join(work, name)
  if (fs.existsSync(copy)) return copy
  fs.cpSync(extension, copy, { recursive: true })
  const file = path.join(copy, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  manifest.host_permissions = manifest.optional_host_permissions
  delete manifest.optional_host_permissions
  fs.writeFileSync(file, JSON.stringify(manifest))
  if (destinations) fs.copyFileSync(path.join(import.meta.dirname, destinations), path.join(copy, 'destinations.js'))
  return copy
}

const open = (copy, size = {}) => drive(copy, { width: 1200, height: 800, ...size, args: toStandIn(served.port) })
const text = (id) => `document.getElementById('${id}').textContent`
const click = (selector) => `document.querySelector(${JSON.stringify(selector)}).click()`
const status = text('connection-cloud-status')
const signInButton = "document.getElementById('connection-cloud-status').closest('li').querySelector('.controls button')"
const signOutButton = "document.getElementById('connection-cloud-status').closest('li').querySelector('.controls button:last-child')"
/** A press the person makes, so Brave may ask its question from it. */
const press = (page, expression) => page.send('Runtime.evaluate', { expression: `${expression}.click()`, userGesture: true })

async function openSettings(page) {
  await page.evaluate(click('#open-settings'))
  await page.until(`document.body.dataset.view === 'settings' && document.getElementById('connection-cloud-status')`)
}

async function fill(page, values) {
  await page.evaluate(`(() => { for (const [id, value] of Object.entries(${JSON.stringify(values)})) document.getElementById(id).value = value })()`)
  await page.evaluate(click('#setup-go'))
}

/** Signs in from Settings as the person does: Sign In…, the email and the password, then the code when it is asked. */
async function signIn(page, { password = PASSWORD } = {}) {
  await openSettings(page)
  await press(page, signInButton)
  await page.until("document.getElementById('setup').open")
  await fill(page, { 'setup-field': EMAIL, 'setup-secret': password })
  if (cloud.wantCode) {
    await page.until(`${text('setup-label')} === ${JSON.stringify(words.steps.code.label)}`)
    await fill(page, { 'setup-field': CODE })
  }
  await page.until(`!document.getElementById('setup').open && ${status} === 'On'`)
}

/** Every storage area of the extension, as text by area: its databases, its two key stores, its caches and its files. */
const STORED = `(async () => {
  const areas = {}
  const all = (request) => new Promise((done, fail) => { request.onsuccess = () => done(request.result); request.onerror = () => fail(request.error) })
  for (const { name } of await indexedDB.databases()) {
    const base = await all(indexedDB.open(name))
    for (const store of base.objectStoreNames) areas[name + '/' + store] = JSON.stringify(await all(base.transaction(store).objectStore(store).getAll()))
    base.close()
  }
  areas.local = JSON.stringify({ ...localStorage })
  areas.session = JSON.stringify({ ...sessionStorage })
  areas.cookies = document.cookie
  areas.caches = JSON.stringify(await caches.keys())
  const files = []
  const walk = async (folder) => {
    for await (const entry of folder.values()) {
      if (entry.kind === 'directory') await walk(entry)
      else files.push(entry.name + ' ' + await (await entry.getFile()).text())
    }
  }
  await walk(await navigator.storage.getDirectory())
  areas.files = files.join('\\n')
  return areas
})()`

/** The areas whose text holds one of `secrets`. */
const holding = (areas, secrets) => Object.keys(areas).filter((area) => secrets.some((secret) => areas[area].includes(secret)))

/** The files of a profile Brave left, by path, that hold one of `secrets`, as text or as UTF-16. */
function filesHolding(profile, secrets) {
  return fs.readdirSync(profile, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => {
      const bytes = fs.readFileSync(file)
      return secrets.some((secret) => bytes.includes(secret) || bytes.includes(Buffer.from(secret, 'utf16le')))
    })
}

test('in Brave: the sign-in sheet asks for the email and the password, and for the code only when the service asks', inBrave, async () => {
  const page = await open(copyOf('granted'))
  try {
    cloud.wantCode = false
    await openSettings(page)
    assert.equal(await page.evaluate(status), words.needs)
    await press(page, signInButton)
    await page.until("document.getElementById('setup').open")
    assert.equal(await page.evaluate(text('setup-title')), words.setUpTitle)
    assert.equal(await page.evaluate(text('setup-label')), words.steps.account.label)
    assert.equal(await page.evaluate(text('setup-secret-label')), words.steps.account.secret)
    assert.equal(await page.evaluate("document.getElementById('setup-secret').type"), 'password')
    assert.equal(await page.evaluate("document.getElementById('setup-secret').hidden"), false)
    await fill(page, { 'setup-field': EMAIL, 'setup-secret': PASSWORD })
    await page.until(`!document.getElementById('setup').open && ${status} === 'On'`)
    assert.equal(await page.evaluate(text('connection-cloud-about')), words.account({ email: EMAIL }))
    assert.equal(cloud.calls('user/mail/validcode').length, 0, 'no code was asked for')

    await page.evaluate(`${signOutButton}.click()`)
    await page.until("document.getElementById('forget').open")
    await page.evaluate(click('#forget-go'))
    await page.until(`${status} === ${JSON.stringify(words.needs)}`)

    cloud.wantCode = true
    await press(page, signInButton)
    await page.until("document.getElementById('setup').open")
    await fill(page, { 'setup-field': EMAIL, 'setup-secret': PASSWORD })
    await page.until(`${text('setup-label')} === ${JSON.stringify(words.steps.code.label)}`)
    assert.equal(await page.evaluate("document.getElementById('setup-secret').hidden"), true, 'the code step has one field')
    await fill(page, { 'setup-field': '111111' })
    await page.until(`${text('setup-notice')} === ${JSON.stringify(COPY.connectionFailure('wrong-code', ROUTE))}`)
    assert.equal(await page.evaluate(text('setup-label')), words.steps.code.label, 'a wrong code asks for the code again')
    await fill(page, { 'setup-field': CODE })
    await page.until(`!document.getElementById('setup').open && ${status} === 'On'`)
  } finally {
    await page.brave.finish()
  }
})

test('in Brave: no storage area holds the password after a refusal, a closed sheet or a sign-in', inBrave, async () => {
  cloud.wantCode = true
  const page = await open(copyOf('granted'))
  const secrets = [PASSWORD, md5(PASSWORD)]
  const { profile } = page.brave
  try {
    await openSettings(page)
    await press(page, signInButton)
    await page.until("document.getElementById('setup').open")
    await fill(page, { 'setup-field': EMAIL, 'setup-secret': `${PASSWORD}-wrong` })
    await page.until(`${text('setup-notice')} === ${JSON.stringify(COPY.connectionFailure('refused', ROUTE))}`)
    assert.equal(await page.evaluate("document.getElementById('setup-secret').value"), '', 'the field let go of it with the request')
    assert.deepEqual(holding(await page.evaluate(STORED), [...secrets, `${PASSWORD}-wrong`]), [], 'after a refusal')

    await page.evaluate("document.getElementById('setup-secret').value = " + JSON.stringify(PASSWORD))
    await page.evaluate(click('#setup-cancel'))
    assert.equal(await page.evaluate("document.getElementById('setup-secret').value"), '', 'Cancel let go of it')
    await page.until("!document.getElementById('setup').open")
    // Escape closes the sheet too, and lets go of it once the sheet is closed.
    await press(page, signInButton)
    await page.until("document.getElementById('setup').open")
    await page.evaluate("document.getElementById('setup-secret').value = " + JSON.stringify(PASSWORD))
    await page.evaluate("document.getElementById('setup-secret').focus()")
    await page.press('Escape')
    await page.until("!document.getElementById('setup').open && document.getElementById('setup-secret').value === ''")
    assert.deepEqual(holding(await page.evaluate(STORED), secrets), [], 'after a closed sheet')

    await signIn(page)
    const areas = await page.evaluate(STORED)
    assert.deepEqual(holding(areas, secrets), [], 'after a sign-in')
    await page.brave.quit()
    assert.deepEqual(filesHolding(profile, [...secrets, `${PASSWORD}-wrong`]), [], 'no file of the profile holds it')
  } finally {
    await page.brave.finish()
  }
})

test('in Brave: the session token is kept only in the extension\'s database, and Sign Out deletes it, with no network too', inBrave, async () => {
  cloud.wantCode = false
  const page = await open(copyOf('granted'))
  const { profile } = page.brave
  try {
    await signIn(page)
    const token = cloud.issued.at(-1)
    assert.deepEqual(holding(await page.evaluate(STORED), [token]), ['ink-pages/sessions'])
    await page.evaluate(`${signOutButton}.click()`)
    await page.until("document.getElementById('forget').open")
    assert.equal(await page.evaluate(text('forget-go')), words.forgetGo)
    await page.evaluate(click('#forget-go'))
    await page.until(`${status} === ${JSON.stringify(words.needs)}`)
    assert.equal(cloud.calls('user/logout').at(-1).headers['x-access-token'], token, 'the service was asked to end it')
    assert.deepEqual(holding(await page.evaluate(STORED), [token]), [])

    await signIn(page)
    const second = cloud.issued.at(-1)
    const asked = cloud.calls('user/logout').length
    await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    await page.evaluate(`${signOutButton}.click()`)
    await page.until("document.getElementById('forget').open")
    await page.evaluate(click('#forget-go'))
    await page.until(`${status} === ${JSON.stringify(words.needs)} && ${text('settings-notice')} === ${JSON.stringify(words.forgetFailed)}`)
    assert.equal(cloud.calls('user/logout').length, asked, 'no request left')
    assert.deepEqual(holding(await page.evaluate(STORED), [second]), [], 'the token is gone here all the same')
    await page.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    await page.brave.quit()
    const extensionData = (file) => /IndexedDB/.test(file)
    assert.deepEqual(filesHolding(profile, [cloud.issued[0]]).filter((file) => !extensionData(file)), [], 'a token is only ever in the database')
  } finally {
    await page.brave.finish()
  }
})

/** Waits in Node until `holds()` is true, and names `what` when it never is. */
async function eventually(holds, what) {
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((wake) => setTimeout(wake, 50))) if (holds()) return
  assert.fail(`never: ${what}`)
}

/** Puts the sample `name` in the cloud's Tests folder, signs in and opens it from the list On Supernote Cloud. */
async function openFromCloud(page, name) {
  const where = cloud.hold(`${TESTS}/${name}.note`, sample(name).bytes)
  await signIn(page)
  await page.evaluate(click('#settings-done'))
  await page.until(`document.querySelector('#places .place[data-route=cloud] .kept-note')`)
  assert.equal(await page.evaluate("document.querySelector('#places .place[data-route=cloud] h3').textContent"), words.listTitle)
  await page.evaluate(`[...document.querySelectorAll('#places .place[data-route=cloud] .kept-note')].find(({ textContent }) => textContent === '${name}').click()`)
  await page.until(`document.body.dataset.view === 'reading' && ${text('name')} === '${name}.note' && ${text('place')}.includes(${JSON.stringify(words.listTitle)})`)
  return where
}

test('in Brave: a session that ended says «Sign in again», and the kept notes and waiting edits stay', inBrave, async () => {
  cloud.wantCode = false
  const page = await open(copyOf('granted'))
  try {
    await openFromCloud(page, 'blank')
    await page.until("(await (await import('./library.js')).listNotes()).some(({ route }) => route === 'cloud')")
    // A waiting edit of another note, for a tablet that is not paired: the session's end must not touch it.
    await page.evaluate(`(async () => {
      const [library, { answer, transaction }] = await Promise.all([import('./library.js'), import('./store.js')])
      const id = await library.keepNote({ name: 'Other.note', copy: new File([new Uint8Array(8)], 'Other.note'), hash: '0'.repeat(64), words: [], route: 'tablet', where: 'Note/Tests/Other.note' })
      await transaction(['edits'], 'readwrite', ({ edits }) => answer(edits.add({ key: crypto.randomUUID(), note: id, base: '0'.repeat(64),
        target: null, change: {}, made: Date.now(), state: 'waiting', backup: null, reason: null })))
    })()`)
    cloud.expire()
    await page.reload(`document.querySelector('#places .place[data-route=cloud] .count')?.textContent === ${JSON.stringify(COPY.connectionFailure(SIGNED_OUT, ROUTE))}`)
    assert.match(COPY.connectionFailure(SIGNED_OUT, ROUTE), /Sign in again/)
    await openSettings(page)
    await page.until(`${status} === ${JSON.stringify(words.signIn)}`)
    assert.equal(words.signIn, 'Sign in again')
    const kept = await page.evaluate("import('./library.js').then(async ({ listNotes }) => (await listNotes()).map(({ name, route, edits }) => [name, route, edits]).sort())")
    assert.deepEqual(kept, [['Other.note', 'tablet', 1], ['blank.note', 'cloud', 0]])
  } finally {
    await page.brave.finish()
  }
})

test('in Brave: the cloud\'s sites are optional and asked only from the press, and a refusal leaves everything as it was', inBrave, async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.optional_host_permissions, SITES)
  assert.equal(manifest.host_permissions, undefined, 'no site is asked for at install')
  const page = await open(copyOf('refusing', 'refusing-cloud.js'))
  try {
    const before = cloud.requests.length
    await openSettings(page)
    assert.equal(await page.evaluate("sessionStorage.getItem('asked')"), null, 'nothing was asked before the press')
    await press(page, signInButton)
    await page.until(`${text('settings-notice')} === ${JSON.stringify(COPY.connectionFailure('site-refused', ROUTE))}`)
    assert.equal(await page.evaluate("sessionStorage.getItem('asked')"), '1')
    assert.equal(await page.evaluate("document.getElementById('setup').open"), false)
    assert.equal(await page.evaluate(status), words.needs)
    assert.equal(cloud.requests.length, before, 'no request left')
  } finally {
    await page.brave.finish()
  }
})

test('in Brave: Ink Pages asks whether a cloud note changed when it opens and when it gets the focus, never on a timer', inBrave, async () => {
  cloud.wantCode = false
  const page = await open(copyOf('granted'))
  try {
    const downloads = () => cloud.calls('file/3/files/download_v3').length
    const before = downloads()
    const where = await openFromCloud(page, 'blank')
    // The note was read, then asked about once more when it opened.
    await eventually(() => downloads() >= before + 2, 'the note was asked about when it opened')
    const asked = downloads()
    await new Promise((wake) => setTimeout(wake, 3000))
    assert.equal(cloud.calls('file/3/files/download_v3').length, asked, 'nothing is asked while nothing happens')
    assert.equal(await page.evaluate(text('bar-notice')), '')
    cloud.hold(where, sample('content').bytes)
    await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    await page.until(`${text('bar-notice')} === ${JSON.stringify(COPY.changedThere({ name: 'blank.note', route: ROUTE }))}`)
  } finally {
    await page.brave.finish()
  }
})

/** The reader in Node, over the build's WebAssembly, to make the edits the page makes and the notes they write. */
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
const SHIFT = 20

/** An element of the sample `name` that the shared writer moves: its target, the page's move of it, and the note written. */
function movable(name, where) {
  reader.open(sample(name).bytes)
  for (let number = 1; number <= 64; number += 1) {
    const target = reader.target(0, [number])
    if (!target || target.elements.length !== 1) continue
    const [box] = target.elements
    const rect = { left: box.left + SHIFT, top: box.top + SHIFT, right: box.right + SHIFT, bottom: box.bottom + SHIFT }
    const bytes = reader.written(target, { path: where, ops: [{ op: 'modifyElements', page: 0, num: number, rect }] })
    if (bytes.length > 0) return { target, change: { move: [rect] }, bytes: bytes.slice() }
  }
  return assert.fail(`the writer moves no element of ${name}`)
}

/** Keeps one edit of the open cloud note, as the page's `edit` does once editing is on, and resolves its key. */
const keepEdit = (page, { target, change }) => page.evaluate(`(async () => {
  const [library, queue] = await Promise.all([import('./library.js'), import('./queue.js')])
  await (await import('./editing.js')).turnOnEditing()
  const note = (await library.listNotes()).find(({ route }) => route === 'cloud')
  return queue.saveEdit({ note: note.id, base: note.hash, target: ${JSON.stringify(target)}, change: ${JSON.stringify(change)} })
})()`)
const waitingKeys = "import('./queue.js').then(async ({ waitingEdits }) => (await waitingEdits()).map(({ key }) => key))"
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

test('in Brave: an edit of a cloud note replaces it there, in place, and the line says Synced', inBrave, async () => {
  cloud.wantCode = false
  const page = await open(copyOf('granted'))
  try {
    const where = await openFromCloud(page, 'content')
    assert.doesNotMatch(await page.evaluate(text('place')), /Read-Only/)
    const { id } = cloud.files.get(where)
    const finished = cloud.calls('file/2/files/upload/finish').length
    const made = movable('content', where)
    const key = await keepEdit(page, made)
    await page.until(`(await ${waitingKeys}).every((one) => one !== ${JSON.stringify(key)}) && document.getElementById('sync').dataset.state === 'synced'`)
    assert.equal(await page.evaluate("document.getElementById('sync-word').textContent"), COPY.sync({ is: 'synced' }))
    assert.equal(sha256(cloud.files.get(where).bytes), sha256(made.bytes), 'the cloud holds the note the shared writer wrote')
    assert.equal(cloud.files.get(where).id, id, 'the same note, with its id')
    assert.deepEqual([...cloud.files.keys()].filter((one) => one.startsWith(`${TESTS}/content`)), [where], 'no second file')
    assert.equal(cloud.calls('file/2/files/upload/finish').length, finished + 1, 'saved once')
  } finally {
    await page.brave.finish()
  }
})

test('in Brave: a cloud note changed there since it was read keeps both copies, and the cloud\'s is never written over', inBrave, async () => {
  cloud.wantCode = false
  const page = await open(copyOf('granted'))
  try {
    const where = await openFromCloud(page, 'content')
    const finished = cloud.calls('file/2/files/upload/finish').length
    // The tablet saved the note meanwhile; the page did not look again yet.
    const theirs = sample('blank').bytes
    cloud.hold(where, theirs)
    await keepEdit(page, movable('content', where))
    const sentence = COPY.editFailure({ reason: 'changed' }, { name: 'content.note', route: ROUTE })
    await page.until(`document.getElementById('refused-notice').textContent === ${JSON.stringify(sentence)}`)
    await page.until("(await (await import('./library.js')).listNotes()).length === 2")
    const kept = await page.evaluate("import('./library.js').then(async ({ listNotes }) => (await listNotes()).map(({ hash, conflict }) => [hash, Boolean(conflict)]))")
    assert.ok(kept.some(([hash, conflict]) => hash === sha256(theirs) && conflict), 'the cloud\'s copy is kept beside')
    assert.ok(kept.some(([hash, conflict]) => hash === sha256(sample('content').bytes) && conflict), 'with the copy the edit was made on')
    assert.equal(sha256(cloud.files.get(where).bytes), sha256(theirs), 'the cloud keeps its own copy')
    assert.equal(cloud.calls('file/2/files/upload/finish').length, finished, 'nothing was made the note')
  } finally {
    await page.brave.finish()
  }
})

test('in Brave: a session that ends during a save keeps the edit waiting for «Sign in again», never as a save the cloud refused', inBrave, async () => {
  cloud.wantCode = false
  const page = await open(copyOf('granted'))
  try {
    const where = await openFromCloud(page, 'content')
    cloud.expireOn = 'file/3/files/upload/apply'
    const key = await keepEdit(page, movable('content', where))
    const reason = `import('./queue.js').then(async ({ waitingEdits }) => (await waitingEdits()).find((one) => one.key === ${JSON.stringify(key)})?.reason)`
    await page.until(`(await ${reason}) === ${JSON.stringify(SIGNED_OUT)}`)
    assert.equal(sha256(cloud.files.get(where).bytes), sha256(sample('content').bytes), 'the note there is as it was')
    await openSettings(page)
    await page.until(`${status} === ${JSON.stringify(words.signIn)}`)
  } finally {
    await page.brave.finish()
  }
})

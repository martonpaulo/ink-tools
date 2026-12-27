// The contract of every connection (#903), in Node with no browser: the cases of `contract.mjs` on a fake
// connection held in memory, and on the paired tablet (`paired.js`) against the real Java of Device Link's
// `BrowserLink.java`, run on 127.0.0.1 by `ContractTabletStandIn.java` where `javac` is. Also what
// `connected` refuses.
//   node --test extension/test/connection.test.mjs
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { CALLS, ConnectionError, connected, KNOWS, REFUSED, SIGNED_OUT, STATES, WAITS } from '../connection.js'
import { connectionOver, STAGE_PART } from '../paired.js'
import { replaceNote, SaveError } from '../save.js'
import { callTablet, finishPairing, nextCounter, startPairing, tabletAddress } from '../tablet.js'
import { contractTests, STOPPED } from './contract.mjs'
import { saveContract } from './save-contract.mjs'

const DEVICE_LINK = path.join(import.meta.dirname, '../../../../plugins/device-link/native')
// Device Link's Java and the shared HTTP reading it imports from sn-adapter (#791).
const DEVICE_LINK_SOURCES = [path.join(DEVICE_LINK, 'src'), path.join(import.meta.dirname, '../../../../packages/sn-adapter/native')].join(path.delimiter)
const onPath = (name) => ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, name)))
/** How long a line from the stand-in may take, in ms. */
const WAIT = 10_000
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

// MARK: A fake connection

/**
 * A connection held in memory, with the contract's rules and nothing else: a ledger of keys, a base check,
 * a note that stops half-way and the person's switch in `setup`. `reachable` is false on its `lost` view.
 */
function memoryConnection(notes, ledger, setup, reachable) {
  const reach = () => {
    if (!reachable) throw new ConnectionError('unreachable')
  }
  const held = (where) => {
    reach()
    if (!notes.has(where)) throw new ConnectionError('gone')
    return notes.get(where)
  }
  return {
    route: 'memory',
    on: async () => setup.account !== null && setup.on,
    state: async () => ({ is: setup.account === null ? STATES.needs : setup.on ? STATES.on : STATES.off, account: setup.account }),
    turn: async (on) => { setup.on = on },
    forget: async () => Object.assign(setup, { account: null, on: false }),
    steps: [{ ask: 'name', go: async (name) => Object.assign(setup, { account: { name }, on: true }) }],
    list: async () => (reach(), { notes: [...notes.keys()].map((where) => ({ where, name: where })), more: false }),
    read: async (where) => ({ bytes: held(where), hash: sha256(held(where)) }),
    look: async (where) => sha256(held(where)),
    async send({ key, base, change }) {
      reach()
      if (!notes.has(change.where)) return { refused: REFUSED.gone }
      if (sha256(notes.get(change.where)) !== base) return { refused: REFUSED.changed }
      if (change.where === STOPPED) {
        ledger.set(key, 'started')
        throw new ConnectionError('unreachable')
      }
      notes.set(change.where, Uint8Array.of(...notes.get(change.where), ...change.add))
      ledger.set(key, 'done')
      return { applied: true }
    },
    async knows({ key }) {
      reach()
      const state = ledger.get(key)
      return state === 'done' ? KNOWS.applied : state === 'started' ? KNOWS.unknown : KNOWS.absent
    },
  }
}

contractTests('a fake connection', async () => {
  const notes = new Map()
  const ledger = new Map()
  const setup = { account: { name: 'Sample' }, on: true }
  return {
    connection: memoryConnection(notes, ledger, setup, true),
    lost: memoryConnection(notes, ledger, setup, false),
    hold: async (name, bytes) => (notes.set(name, bytes), name),
    gone: 'Gone.note',
    change: (where) => ({ where, add: [1] }),
    close: () => {},
  }
})

// MARK: The paired tablet

const NOTES = '/storage/emulated/0/Note/Tests'

/** The stand-in tablet, its notes in `notes`; `next(kind)` reads its next line of that kind. */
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

/** A port on 127.0.0.1 that nothing answers: a tablet asleep or gone from the network. */
async function closedPort() {
  const server = http.createServer()
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address()
  await new Promise((done) => server.close(done))
  return port
}

/**
 * The stand-in tablet run and paired from Node: its pairing, its notes' folder, `ask`, one request over a
 * counter shared by every view of it, as `askTablet` keeps it before each request leaves, and `close`.
 */
async function pairedStandIn() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-contract-'))
  const classes = path.join(work, 'classes')
  const built = spawnSync('javac', ['--release', '8', '-encoding', 'UTF-8', '-Xlint:-options', '-sourcepath', DEVICE_LINK_SOURCES,
    '-d', classes, path.join(import.meta.dirname, 'ContractTabletStandIn.java')], { encoding: 'utf8' })
  assert.equal(built.status, 0, built.stderr)
  const notes = path.join(work, 'notes')
  fs.mkdirSync(notes)
  fs.mkdirSync(path.join(work, 'keys'))
  const tablet = standIn(classes, path.join(work, 'keys'), notes)
  const close = () => {
    tablet.stop()
    fs.rmSync(work, { recursive: true, force: true })
  }
  try {
    const port = Number(await tablet.next('port'))
    const started = await startPairing(tabletAddress('127.0.0.1', port))
    const pairing = await finishPairing(started, await tablet.next('code'))
    assert.equal(await tablet.next('ended'), 'paired')
    let counter = 0
    const askOver = (kept) => (request, options) => {
      counter = nextCounter(counter)
      return callTablet(kept, counter, request, options)
    }
    // The pairing as `paired.js` keeps it, held in memory here: there is no database in Node.
    let kept = { host: pairing.host, port: pairing.port, made: 1 }
    const keeper = {
      get: async () => kept,
      turn: async (on) => { kept = { ...kept, off: !on } },
      forget: async () => { kept = null },
    }
    return { pairing, notes, askOver, keeper, close }
  } catch (error) {
    close()
    throw error
  }
}

const java = { skip: !onPath('javac') && 'no javac on this computer' }

contractTests('the paired tablet over Wi-Fi', async () => {
  const { pairing, notes, askOver, keeper, close } = await pairedStandIn()
  return {
    connection: connectionOver(askOver(pairing), keeper),
    lost: connectionOver(askOver({ ...pairing, port: await closedPort() }), keeper),
    hold: async (name, bytes) => (fs.writeFileSync(path.join(notes, name), bytes), `${NOTES}/${name}`),
    gone: `${NOTES}/Gone.note`,
    change: (where) => ({ path: where, ops: [] }),
    close,
  }
}, java)

// MARK: A whole note on the paired tablet (#994)

/** One stand-in tablet for every whole-note case, stopped when the file's tests end. */
let shared = null
const tablet = async () => {
  shared ??= await pairedStandIn()
  return shared
}
after(() => shared?.close())

/** A fresh view of the shared tablet's note `name`, as `saveContract` opens one. */
async function wholeNote(name) {
  const { pairing, notes, askOver, keeper } = await tablet()
  const where = `${NOTES}/${name}`
  const file = path.join(notes, name)
  const copy = path.join(notes, `.${name}.part`)
  fs.rmSync(copy, { force: true })
  return {
    ask: askOver(pairing),
    destination: connectionOver(askOver(pairing), keeper),
    note: where,
    file,
    copy,
    put: async (bytes) => (bytes === null ? fs.rmSync(file, { force: true }) : fs.writeFileSync(file, bytes)),
    read: async () => (fs.existsSync(file) ? new Uint8Array(fs.readFileSync(file)) : null),
    beside: async () => fs.existsSync(copy),
  }
}

saveContract((name, body) => test(name, java, body), () => wholeNote('Save.note'), 'the paired tablet over Wi-Fi')

test('a note larger than one call is sent in parts, and the copy read back is the note (#994)', java, async () => {
  const note = await wholeNote('Large.note')
  const bytes = Uint8Array.from({ length: STAGE_PART * 3 + 5 }, (_, at) => (at * 7) % 251)
  await note.put(Uint8Array.of(1))
  const before = sha256(Uint8Array.of(1))
  assert.equal(await replaceNote(note.destination, { note: note.note, before, bytes, backUp: async () => {} }), 'replaced')
  assert.deepEqual(await note.read(), bytes)
  assert.equal(await note.beside(), false)
})

test('one part of the most a call holds is staged, and one byte over is refused as in Device Link (#994)', java, async () => {
  const note = await wholeNote('Part.note')
  const stage = (size) => note.ask({ request: 'stage', path: note.note, offset: 0, data: Buffer.alloc(size, 7).toString('base64'), last: true })
  // `stage` of Device Link's `browser.ts` refuses a part of more than `STAGE_MOST.bytes` of note, counted
  // without the base64 padding: a full part ends in one `=`, and `paired.js` sends parts of exactly that size.
  const full = await stage(STAGE_PART)
  assert.equal(full.json.status, 200)
  assert.equal(full.json.bytes, STAGE_PART)
  const over = await stage(STAGE_PART + 1)
  assert.deepEqual({ status: over.json.status, refusal: over.json.refusal }, { status: 400, refusal: 'bad-request' })
  // The part that was refused wrote nothing: the copy is still the full part.
  assert.equal(fs.statSync(note.copy).size, STAGE_PART)
})

test('a connection cut between the parts leaves the old note, and the next try starts the copy anew (#994)', java, async () => {
  const note = await wholeNote('Cut.note')
  const bytes = Uint8Array.from({ length: STAGE_PART * 2 + 9 }, (_, at) => at % 199)
  await note.put(Uint8Array.of(1))
  let calls = 0
  const cut = { ...note.destination, stage: async (where, all) => {
    // The first try sends two parts of three and loses the third; the second tries the whole note.
    if (calls++ === 0) {
      for (const at of [0, STAGE_PART]) {
        await note.ask({ request: 'stage', path: where, offset: at, data: Buffer.from(all.subarray(at, at + STAGE_PART)).toString('base64') })
      }
      assert.equal(await note.beside(), true)
      throw new Error('the connection was cut')
    }
    return note.destination.stage(where, all)
  } }
  const before = sha256(Uint8Array.of(1))
  assert.equal(await replaceNote(cut, { note: note.note, before, bytes, backUp: async () => {} }), 'replaced')
  assert.deepEqual(await note.read(), bytes)
  assert.equal(await note.beside(), false)
})

test('a swap is refused for the note that is open on the tablet, and the old note stays (#994)', java, async () => {
  const note = await wholeNote('Open.note')
  await note.put(Uint8Array.of(1))
  const before = sha256(Uint8Array.of(1))
  await assert.rejects(replaceNote(note.destination, { note: note.note, before, bytes: Uint8Array.of(2), backUp: async () => {} }),
    (error) => error instanceof SaveError && error.kind === 'notSent' && error.cause?.kind === 'open')
  assert.deepEqual(await note.read(), Uint8Array.of(1))
  assert.equal(await note.beside(), false)
})

test('a pairing the tablet no longer knows is a session that ended, and forgetting it still works (#897)', java, async () => {
  const { pairing, askOver, keeper, close } = await pairedStandIn()
  try {
    const ask = askOver(pairing)
    const connection = connectionOver(ask, keeper)
    // The tablet forgets the pairing, as a fifth pairing or a new install does: it answers 403 from then on.
    assert.equal((await ask({ request: 'forget' })).json.forgotten, true)
    for (const call of [() => connection.list(), () => connection.read(`${NOTES}/Any.note`), () => connection.look(`${NOTES}/Any.note`),
      () => connection.send({ key: 'one', base: '0'.repeat(64), change: { path: `${NOTES}/Any.note`, ops: [] } }),
      () => connection.knows({ key: 'one' })]) {
      await assert.rejects(call(), { kind: SIGNED_OUT })
    }
    // Nothing is left on the tablet to forget, so forgetting here ends the pairing with no failure.
    await connection.forget()
    assert.equal(await keeper.get(), null)
  } finally {
    close()
  }
})

test('an edit the tablet answers with no note open waits, and every other refusal is a refusal (#878)', async () => {
  const sendTo = (json) => connectionOver(async () => ({ json }), {}).send({ key: 'one', base: '0'.repeat(64), change: { path: `${NOTES}/Any.note`, ops: [] } })
  assert.deepEqual(await sendTo({ status: 422, refusal: 'no-note-open' }), { waits: WAITS.noNote })
  assert.deepEqual(await sendTo({ status: 422, refusal: 'not-open' }), { refused: REFUSED.invalid, why: 'not-open' })
  assert.deepEqual(await sendTo({ status: 409, refusal: 'changed' }), { refused: REFUSED.changed })
})

// MARK: The list of connections

const complete = (route) => ({ route, steps: [], ...Object.fromEntries(CALLS.map((call) => [call, async () => {}])) })

test('connected gives each connection by its route', () => {
  const one = complete('one')
  const other = complete('other')
  assert.deepEqual(connected([one, other]), { one, other })
  assert.deepEqual(connected([]), {}, 'with no connection the list is empty, and every note keeps its edits')
  assert.ok(Object.isFrozen(connected([one])))
})

test('connected refuses a connection that lacks a call of the contract, or a route', () => {
  for (const call of CALLS) {
    const { [call]: _, ...lacking } = complete('lacking')
    assert.throws(() => connected([lacking]), new RegExp(`lacking.*${call}`))
  }
  assert.throws(() => connected([{ ...complete(''), route: '' }]), /route/)
  assert.throws(() => connected([{ ...complete('stepless'), steps: undefined }]), /stepless.*steps/)
  assert.throws(() => connected([{ ...complete('nameless'), steps: [{ go: async () => {} }] }]), /nameless.*steps/)
})

test('connected refuses two connections on one route', () => {
  assert.throws(() => connected([complete('same'), complete('same')]), /same/)
})

// Every connection can be missing or off (#903), in a real, headless Brave with throwaway profiles. For each
// connection of `destinations.js`, and the stand-in of `fake-destination.js`, a copy of the build lacks it:
// its file is deleted and its line left out. The page still opens a note, and an edit of every route is
// kept: sent through a connection that is on, waiting for one that is missing or off. A conflict keeps the
// computer's note whole beside the other side's. Nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/connections.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { drive } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const options = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer', timeout: 120_000 }
const SOURCE = path.join(import.meta.dirname, '..')
const FAKE = { name: 'fakeConnection', file: 'fake-destination.js' }
const WAIT = 20_000

/** The connections `destinations.js` lists: one `import { name } from './file.js'` line each. */
function shippedConnections() {
  const text = fs.readFileSync(path.join(SOURCE, 'destinations.js'), 'utf8')
  const found = [...text.matchAll(/^import \{ (\w+) \} from '\.\/([\w-]+\.js)'$/gmu)]
    .map(([, name, file]) => ({ name, file })).filter(({ file }) => file !== 'connection.js')
  assert.ok(found.length > 0, 'destinations.js lists no connection')
  // In the order of Settings' rows, which need not be the order of the imports.
  const listed = /connected\(\[([\w, ]+)\]\)/u.exec(text)?.[1].split(', ') ?? []
  assert.deepEqual([...listed].sort(), found.map(({ name }) => name).sort(), 'destinations.js gives every connection it imports, once')
  return found
}

let folder, fakeRoute
const connections = []

before(async () => {
  if (options.skip) return
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-connections-'))
  // Each connection's route, from a copy of the build that has them all, where their imports resolve.
  const whole = path.join(folder, 'routes')
  fs.cpSync(extension, whole, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, FAKE.file), path.join(whole, FAKE.file))
  for (const one of [...shippedConnections(), FAKE]) {
    const module = await import(path.join(whole, one.file))
    connections.push({ ...one, route: module[one.name].route })
  }
  fakeRoute = connections.at(-1).route
})
after(() => {
  if (folder) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
})

/** A copy of the build with every connection but `left`: its file deleted, its line out of `destinations.js`. */
function buildWithout(left) {
  const copy = path.join(folder, `without-${left?.route ?? 'none'}`)
  fs.cpSync(extension, copy, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, FAKE.file), path.join(copy, FAKE.file))
  if (left) fs.rmSync(path.join(copy, left.file))
  const kept = connections.filter((one) => one !== left)
  fs.writeFileSync(path.join(copy, 'destinations.js'), [
    "import { connected } from './connection.js'",
    ...kept.map(({ name, file }) => `import { ${name} } from './${file}'`),
    `export const destinations = connected([${kept.map(({ name }) => name).join(', ')}])`,
    '',
  ].join('\n'))
  return copy
}

/** Runs `body` in the page with the extension's modules at hand, and gives back its value. */
const inPage = (page, body) => page.evaluate(`(async () => {
  const [library, queue] = await Promise.all([import('./library.js'), import('./queue.js')])
  // Editing is on here: editing.test.mjs tests the notice before it (#927).
  await (await import('./editing.js')).turnOnEditing()
  // The stand-in's ledger, in a copy that has it.
  const fake = await import('./${FAKE.file}').catch(() => null)
  const send = () => chrome.runtime.sendMessage({ call: 'send' })
  const until = async (held, what) => {
    for (const end = Date.now() + ${WAIT}; Date.now() < end; await new Promise((wake) => setTimeout(wake, 20))) {
      if (await held()) return
    }
    throw new Error('never: ' + what)
  }
  ${body}
})()`)

async function opensANote(page) {
  const note = sample('blank')
  await page.choose(note.file)
  await page.until(`document.getElementById('name').textContent === '${path.basename(note.file)}'`)
}

test('without each connection in turn, the page opens a note and every route keeps its edits', options, async (t) => {
  for (const left of connections) {
    await t.test(`without ${left.route}`, async () => {
      const page = await drive(buildWithout(left))
      try {
        await opensANote(page)
        const states = await inPage(page, `
          const routes = ${JSON.stringify(connections.map(({ route }) => route))}
          const keys = {}
          for (const route of routes) {
            const note = await library.keepNote({ name: route + '.note', copy: new Blob([new Uint8Array([1, 2, 3])]),
              hash: 'hash of ' + route, words: [[]], route })
            keys[route] = await queue.saveEdit({ note, base: 'hash of ' + route, change: { path: '/storage/emulated/0/Note/Tests/Plans.note', ops: [] } })
          }
          // Two whole rounds: an edit a connection that is off took would be in doubt after the first.
          await send()
          await send()
          const waiting = await queue.waitingEdits()
          const applied = fake ? await fake.applied() : {}
          return Object.fromEntries(routes.map((route) => [route, {
            state: waiting.find(({ key }) => key === keys[route])?.state ?? 'sent', applied: applied[keys[route]] ?? 0 }]))`)
        for (const { route } of connections) {
          // The stand-in is the one connection on here: a paired tablet needs a pairing these copies lack.
          const expected = route === left.route || route !== fakeRoute ? { state: 'waiting', applied: 0 } : { state: 'sent', applied: 1 }
          assert.deepEqual(states[route], expected, `${route}, without ${left.route}`)
        }
      } finally {
        await page.brave.finish()
      }
    })
  }
})

test('a note changed on both sides keeps two whole copies, never a merged one, and the page says so (#360)', options, async () => {
  const page = await drive(buildWithout(null))
  try {
    const theirs = [...sample(WITH_WORDS).bytes]
    const kept = await inPage(page, `
      const bytes = new Uint8Array([9, 8, 7, 6, 5])
      const note = await library.keepNote({ name: 'Conflict.note', copy: new Blob([bytes]), hash: 'hash of conflict', words: [[]],
        route: ${JSON.stringify(fakeRoute)}, where: 'Note/Tests/Conflict.note' })
      const key = crypto.randomUUID()
      await fake.plan({ at: key, refuse: 'changed', theirs: ${JSON.stringify(theirs)} })
      await queue.saveEdit({ note, base: 'hash of conflict', change: { ops: [] } }, key)
      let notes
      await until(async () => (notes = await library.listNotes()).length === 2, 'the other copy was kept')
      // More rounds keep no third copy.
      await send()
      await send()
      const edit = (await queue.waitingEdits()).find((one) => one.key === key)
      const copies = await Promise.all((await library.listNotes()).map(async ({ id }) => {
        const one = await library.noteOf(id)
        return { id, name: one.name, route: one.route, where: one.where, conflict: one.conflict, hash: one.hash,
          bytes: [...new Uint8Array(await one.copy.arrayBuffer())] }
      }))
      const mine = copies.find(({ id }) => id === note)
      const other = copies.find(({ id }) => id !== note)
      const backup = (await library.backupsOf(note)).find(({ id }) => id === edit.backup)
      const { notSearched } = (await library.loadIndex()).find('a')
      return { count: copies.length, state: edit.state, reason: edit.reason, mine, other, backup: backup?.hash ?? null,
        applied: (await fake.applied())[key] ?? 0, otherSearched: !notSearched.includes(other.id) }`)
    assert.equal(kept.count, 2, 'two copies, never three')
    assert.deepEqual([kept.state, kept.reason, kept.applied], ['refused', 'changed', 0], 'the edit stays, not sent')
    assert.deepEqual(kept.mine.bytes, [9, 8, 7, 6, 5], 'the computer\'s copy is whole')
    assert.equal(kept.mine.hash, 'hash of conflict')
    assert.equal(kept.backup, 'hash of conflict', 'its backup stays')
    assert.deepEqual(kept.other.bytes, theirs, 'the other side\'s copy is whole, never merged')
    assert.match(kept.other.hash, /^[0-9a-f]{64}$/u)
    assert.equal(kept.otherSearched, true, 'Find reads the words of the other copy')
    assert.deepEqual([kept.other.name, kept.other.route, kept.other.where], ['Conflict.note', fakeRoute, 'Note/Tests/Conflict.note'])
    assert.deepEqual(kept.mine.conflict, { with: kept.other.id, side: 'edited' })
    assert.deepEqual(kept.other.conflict, { with: kept.mine.id, side: 'place' })
    // The first screen says which copy is which.
    await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    await page.until("document.getElementById('kept').querySelectorAll('li').length === 2")
    const rows = await page.evaluate("[...document.getElementById('kept').querySelectorAll('.detail')].map(({ textContent }) => textContent)")
    // Its refused edit stays with its copy, and counts as waiting nowhere (#314).
    assert.ok(rows.some((row) => row.startsWith('Two copies: changed on both sides') && !row.includes('waiting')), rows.join(' | '))
    assert.ok(rows.some((row) => row.startsWith('Two copies: the newer one from')), rows.join(' | '))
  } finally {
    await page.brave.finish()
  }
})

/** Runs `body` as `inPage` does, in a page of a build with every connection, and closes its Brave. */
async function inNewPage(body) {
  const page = await drive(buildWithout(null))
  try {
    return await inPage(page, body)
  } finally {
    await page.brave.finish()
  }
}

test('a refused edit keeps its connection\'s own name of the refusal, for the page to say (#897)', options, async () => {
  const refused = await inNewPage(`
    const note = await library.keepNote({ name: 'Refused.note', copy: new Blob([new Uint8Array([4, 2])]), hash: 'hash of refused', words: [[]],
      route: ${JSON.stringify(fakeRoute)} })
    const key = crypto.randomUUID()
    await fake.plan({ at: key, refuse: 'invalid', why: 'pen-down' })
    await queue.saveEdit({ note, base: 'hash of refused', change: { ops: [] } }, key)
    let edit
    await until(async () => (edit = (await queue.waitingEdits()).find((one) => one.key === key))?.state === 'refused', 'the edit was refused')
    return { reason: edit.reason, why: edit.why }`)
  assert.deepEqual(refused, { reason: 'invalid', why: 'pen-down' })
})

test('a session that ended keeps the edits waiting, says «Sign in again», then sends each once (#360)', options, async () => {
  const page = await drive(buildWithout(null))
  try {
    const ended = await inPage(page, `
      const note = await library.keepNote({ name: 'Session.note', copy: new Blob([new Uint8Array([3, 1])]), hash: 'hash of session', words: [[]],
        route: ${JSON.stringify(fakeRoute)} })
      await fake.plan({ signedOut: true })
      const keys = [crypto.randomUUID(), crypto.randomUUID()]
      for (const key of keys) await queue.saveEdit({ note, base: 'hash of session', change: { ops: [] } }, key)
      await send()
      await send()
      const waiting = (await queue.waitingEdits()).filter((edit) => edit.note === note)
      const [listed] = await library.listNotes()
      return { keys, edits: waiting.map(({ key, reason }) => [key, reason]), signIn: listed.signIn }`)
    assert.deepEqual(ended.edits.map(([key]) => key), ended.keys, 'both edits wait, in their order')
    assert.equal(ended.edits[0][1], 'signedOut')
    assert.equal(ended.signIn, true)
    await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    await page.until("document.getElementById('kept').textContent.includes('Sign in again')")

    const after = await inPage(page, `
      await fake.plan({})
      await send()
      await until(async () => (await queue.waitingEdits()).length === 0, 'the edits were sent')
      const [listed] = await library.listNotes()
      return { applied: await fake.applied(), order: await fake.order(), signIn: listed.signIn }`)
    assert.deepEqual(after.order, ended.keys, 'sent in the order they were made')
    for (const key of ended.keys) assert.equal(after.applied[key], 1, `${key} once`)
    assert.equal(after.signIn, false)
  } finally {
    await page.brave.finish()
  }
})

test('an edit whose connection was lost stays in doubt until it can be asked, then is sent once', options, async () => {
  const page = await drive(buildWithout(null))
  try {
    const states = await inPage(page, `
      const note = await library.keepNote({ name: 'Lost.note', copy: new Blob([new Uint8Array([4, 5])]), hash: 'hash of lost', words: [[]],
        route: ${JSON.stringify(fakeRoute)} })
      const key = crypto.randomUUID()
      await fake.plan({ at: key, lost: true })
      await queue.saveEdit({ note, base: 'hash of lost', change: { ops: [] } }, key)
      const state = async () => (await queue.waitingEdits()).find((one) => one.key === key)?.state ?? 'sent'
      // Two whole rounds while it is out of reach: the send, then a ledger that cannot be asked.
      await send()
      await send()
      const lost = await state()
      await fake.plan({})
      await send()
      return { lost, after: await state(), applied: (await fake.applied())[key] ?? 0 }`)
    assert.deepEqual(states, { lost: 'sending', after: 'sent', applied: 1 })
  } finally {
    await page.brave.finish()
  }
})

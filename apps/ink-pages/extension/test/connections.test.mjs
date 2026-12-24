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
import { sample } from './samples.mjs'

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
  assert.match(text, new RegExp(`connected\\(\\[${found.map(({ name }) => name).join(', ')}\\]\\)`), 'destinations.js gives every connection it imports')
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

test('a conflict keeps the computer\'s note whole, with its backup and its edit', options, async () => {
  const page = await drive(buildWithout(null))
  try {
    const kept = await inPage(page, `
      const bytes = new Uint8Array([9, 8, 7, 6, 5])
      const note = await library.keepNote({ name: 'Conflict.note', copy: new Blob([bytes]), hash: 'hash of conflict', words: [[]], route: ${JSON.stringify(fakeRoute)} })
      const key = crypto.randomUUID()
      await fake.plan({ at: key, refuse: 'changed' })
      await queue.saveEdit({ note, base: 'hash of conflict', change: { ops: [] } }, key)
      let edit
      await until(async () => (edit = (await queue.waitingEdits()).find((one) => one.key === key))?.state === 'refused', 'the edit was refused')
      const copy = await library.noteOf(note)
      const backup = (await library.backupsOf(note)).find(({ id }) => id === edit.backup)
      return { reason: edit.reason, hash: copy.hash, bytes: [...new Uint8Array(await copy.copy.arrayBuffer())], backup: backup?.hash ?? null,
        applied: (await fake.applied())[key] ?? 0 }`)
    assert.deepEqual(kept, { reason: 'changed', hash: 'hash of conflict', bytes: [9, 8, 7, 6, 5], backup: 'hash of conflict', applied: 0 })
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

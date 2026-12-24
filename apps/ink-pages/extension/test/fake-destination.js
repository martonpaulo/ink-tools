// A stand-in tablet for the tests of the queue (#971): storage.test.mjs copies the built extension and
// puts this file in place of destinations.js, so the shipped extension never holds it. Its ledger is a
// database of its own, so it outlives a stopped worker and a closed Brave, as a tablet would.
//
// It gives the contract of connection.js (#903), on the route `fake`, and holds no note: it only applies
// edits. `plan({ at, hang })` makes the send of edit `at` stop for good, `before` or `after` it applied,
// once: the test then stops the worker in the middle of that send. `plan({ at, refuse, why })` refuses it with
// that reason instead, as a note that changed meanwhile is refused, and `why` its own name of the refusal (#897), and `plan({ at, lost: true })` makes
// its send and its ledger out of reach until the next plan. `plan({ unlisted: true })` makes its list of notes
// out of reach, as a tablet that is away (#333). `sentOf(key)` is the base, the
// aim (#892) and the change (#893) an applied edit came with.
// For #360: `plan({ off: true })` turns it off, as a connection that is away; `plan({ signedOut: true })`
// ends its session, so every call rejects with the kind `signedOut` until the next plan; `theirs`, an array
// of bytes, is the note `read` gives, as the other side changed it. `order()` is the keys in the order
// they were applied.
// For #992: `hold(bytes)` gives it a note of its own, which `read` gives and `send` checks `base` against as
// Device Link's `browser.ts` does: an edit on another copy is refused `changed`, and each applied edit
// changes the note's bytes. `held()` is those bytes; `plan({ unread: true })` makes `read` out of reach.
// For #878: `plan({ closed: true })` is a tablet with no note open: `send` writes nothing and answers that the
// edit waits, and `sends()` counts the edits it was asked to save. `stage`, `swap` and `discard` replace the
// note of `hold` whole, as `save.js` asks, a note open or not; `saves()` counts those, `plan({ swapLost: true })`
// loses the answer of the next swap after it was made, with the note out of reach until the next plan.
import { ConnectionError, connected, WAITS } from './connection.js'

const NAME = 'fake-destination'

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 2)
    request.addEventListener('upgradeneeded', () => {
      for (const store of ['applied', 'plan', 'sent']) {
        if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store)
      }
    })
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => reject(request.error))
  })
}

async function run(store, work) {
  const base = await database()
  const transaction = base.transaction([store], 'readwrite', { durability: 'strict' })
  const request = work(transaction.objectStore(store))
  const value = await new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => reject(request.error))
  })
  await new Promise((resolve, reject) => {
    transaction.addEventListener('complete', resolve)
    transaction.addEventListener('abort', () => reject(transaction.error))
  })
  base.close()
  return value
}

/** How many times each key was applied. */
export const applied = () => run('applied', (store) => store.getAll()).then(async (counts) => {
  const keys = await run('applied', (store) => store.getAllKeys())
  return Object.fromEntries(keys.map((key, at) => [key, counts[at]]))
})

/** The base, the aim and the change the applied edit `key` came with; undefined for one never applied. */
export const sentOf = (key) => run('sent', (store) => store.get(key))

export const plan = (value) => run('plan', (store) => store.put(value, 'plan'))

const never = () => new Promise(() => {})

/** The keys in the order they were applied. */
export const order = async () => (await run('plan', (store) => store.get('order'))) ?? []

/** The note it holds, an array of bytes, or undefined (#992). */
export const held = () => run('plan', (store) => store.get('note'))
export const hold = (bytes) => run('plan', (store) => store.put([...bytes], 'note'))

const count = async (what) => run('plan', (store) => store.get(what)).then((value) => value ?? 0)
const countOne = async (what) => {
  const before = await count(what)
  await run('plan', (store) => store.put(before + 1, what))
}
/** How many times `send` was asked to save an edit, and how many times a whole note was swapped in (#878). */
export const sends = () => count('sends')
export const saves = () => count('saves')

async function apply(key) {
  const count = await run('applied', (store) => store.get(key))
  await run('applied', (store) => store.put((count ?? 0) + 1, key))
  const done = await order()
  await run('plan', (store) => store.put([...done, key], 'order'))
}

const planned = async () => {
  const value = await run('plan', (store) => store.get('plan'))
  if (value?.signedOut) throw new ConnectionError('signedOut')
  return value
}

const sha256 = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map((byte) => byte.toString(16).padStart(2, '0')).join('')

export const fakeConnection = {
  route: 'fake',
  on: async () => !(await run('plan', (store) => store.get('plan')))?.off,
  async state() {
    return { is: await this.on() ? 'on' : 'off', account: {} }
  },
  turn: async () => {},
  forget: async () => {},
  steps: [],
  async list() {
    if ((await planned())?.unlisted) throw new ConnectionError('unreachable')
    return { notes: [], more: true }
  },
  async read() {
    const value = await planned()
    if (value?.unread) throw new ConnectionError('unreachable')
    const own = await held()
    if (own) return { bytes: new Uint8Array(own), hash: await sha256(new Uint8Array(own)) }
    const theirs = value?.theirs
    if (!theirs) throw new ConnectionError('gone')
    const bytes = new Uint8Array(theirs)
    return { bytes, hash: await sha256(bytes) }
  },
  async look(where) {
    return (await this.read(where)).hash
  },
  async stage(_note, bytes) {
    await planned()
    await run('plan', (store) => store.put([...bytes], 'part'))
    return sha256(bytes)
  },
  async swap(_note, part, replacing) {
    const own = await held()
    if (await sha256(new Uint8Array(own)) !== replacing) return false
    const staged = await run('plan', (store) => store.get('part'))
    if (await sha256(new Uint8Array(staged)) !== part) throw new ConnectionError('unreachable')
    await hold(staged)
    await countOne('saves')
    const value = await planned()
    if (value?.swapLost) {
      await plan({ ...value, unread: true })
      throw new ConnectionError('unreachable')
    }
    return true
  },
  discard: async () => run('plan', (store) => store.delete('part')),
  async send({ key, base, aimed, change }) {
    await countOne('sends')
    const planned = await run('plan', (store) => store.get('plan'))
    if (planned?.signedOut) throw new ConnectionError('signedOut')
    if (planned?.at === key && planned.refuse) return { refused: planned.refuse, ...(planned.why && { why: planned.why }) }
    if (planned?.at === key && planned.lost) throw new ConnectionError('unreachable')
    if (planned?.closed) return { waits: WAITS.noNote }
    const hang = planned?.at === key && !planned.done ? planned.hang : null
    if (hang) await plan({ ...planned, done: true })
    if (hang === 'before') return never()
    const own = await held()
    if (own && base !== await sha256(new Uint8Array(own))) return { refused: 'changed' }
    await run('sent', (store) => store.put({ base, aimed: aimed ?? null, change }, key))
    await apply(key)
    // The note an applied edit leaves is another copy, with another hash.
    if (own) await hold([...own, own.length % 256])
    if (hang === 'after') return never()
    return { applied: true }
  },
  async knows({ key }) {
    const planned = await run('plan', (store) => store.get('plan'))
    if (planned?.signedOut) throw new ConnectionError('signedOut')
    if (planned?.at === key && planned.lost) throw new ConnectionError('unreachable')
    return (await run('applied', (store) => store.get(key))) ? 'applied' : 'absent'
  },
}

export const destinations = connected([fakeConnection])

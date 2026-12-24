// A stand-in tablet for the tests of the queue (#971): storage.test.mjs copies the built extension and
// puts this file in place of destinations.js, so the shipped extension never holds it. Its ledger is a
// database of its own, so it outlives a stopped worker and a closed Brave, as a tablet would.
//
// It gives the contract of connection.js (#903), on the route `fake`, and holds no note: it only applies
// edits. `plan({ at, hang })` makes the send of edit `at` stop for good, `before` or `after` it applied,
// once: the test then stops the worker in the middle of that send. `plan({ at, refuse })` refuses it with
// that reason instead, as a note that changed meanwhile is refused, and `plan({ at, lost: true })` makes
// its send and its ledger out of reach until the next plan. `plan({ unlisted: true })` makes its list of notes
// out of reach, as a tablet that is away (#333).
import { ConnectionError, connected } from './connection.js'

const NAME = 'fake-destination'

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.addEventListener('upgradeneeded', () => {
      request.result.createObjectStore('applied')
      request.result.createObjectStore('plan')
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

export const plan = (value) => run('plan', (store) => store.put(value, 'plan'))

const never = () => new Promise(() => {})

async function apply(key) {
  const count = await run('applied', (store) => store.get(key))
  await run('applied', (store) => store.put((count ?? 0) + 1, key))
}

const gone = async () => {
  throw new ConnectionError('gone')
}

export const fakeConnection = {
  route: 'fake',
  on: async () => true,
  async list() {
    const planned = await run('plan', (store) => store.get('plan'))
    if (planned?.unlisted) throw new ConnectionError('unreachable')
    return []
  },
  read: gone,
  look: gone,
  async send({ key }) {
    const planned = await run('plan', (store) => store.get('plan'))
    if (planned?.at === key && planned.refuse) return { refused: planned.refuse }
    if (planned?.at === key && planned.lost) throw new ConnectionError('unreachable')
    const hang = planned?.at === key && !planned.done ? planned.hang : null
    if (hang) await plan({ ...planned, done: true })
    if (hang === 'before') return never()
    await apply(key)
    if (hang === 'after') return never()
    return { applied: true }
  },
  async knows({ key }) {
    const planned = await run('plan', (store) => store.get('plan'))
    if (planned?.at === key && planned.lost) throw new ConnectionError('unreachable')
    return (await run('applied', (store) => store.get(key))) ? 'applied' : 'absent'
  },
}

export const destinations = connected([fakeConnection])

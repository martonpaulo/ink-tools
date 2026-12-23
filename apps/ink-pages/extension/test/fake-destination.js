// A stand-in tablet for the tests of the queue (#971): storage.test.mjs copies the built extension and
// puts this file in place of destinations.js, so the shipped extension never holds it. Its ledger is a
// database of its own, so it outlives a stopped worker and a closed Brave, as a tablet would.
//
// `plan({ at, hang })` makes the send of edit `at` stop for good, `before` or `after` it applied, once:
// the test then stops the worker in the middle of that send.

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

export const destinations = {
  fake: {
    async send({ key }) {
      const planned = await run('plan', (store) => store.get('plan'))
      const hang = planned?.at === key && !planned.done ? planned.hang : null
      if (hang) await plan({ ...planned, done: true })
      if (hang === 'before') return never()
      await apply(key)
      if (hang === 'after') return never()
      return { applied: true }
    },
    async knows({ key }) {
      return (await run('applied', (store) => store.get(key))) ? 'applied' : 'absent'
    },
  },
}

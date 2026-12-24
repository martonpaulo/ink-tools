// The contract of a whole-note save (#891): every connection that saves a whole note runs these cases
// on itself, and save.test.mjs runs them on a fake. Each case breaks one step of `replaceNote` and
// checks that the note is then whole, the old one or the new one, and that no copy stays beside it.
//
// `saveContract(test, open)` adds the cases. `open()` resolves a fresh connection with one note:
//
//   { destination, note, put(bytes), read() → bytes or null, beside() → true while a copy is beside it }
//
// `put` and `read` reach the note around the destination, as another device would.
import assert from 'node:assert/strict'
import { replaceNote, SaveError, sha256 } from '../save.js'

const OLD = new TextEncoder().encode('the note as the computer read it')
const NEW = new TextEncoder().encode('the note with the edit')
const OTHER = new TextEncoder().encode('the note with ink added on the tablet meanwhile')

/** The steps a case breaks, and how: an answer lost before the call ran, or after. */
const LOST = { before: 'before', after: 'after' }

/** `destination` with the call `step` answering nothing, once, before or after it ran. */
function breaking(destination, step, when, { times = 1 } = {}) {
  let left = times
  return {
    ...destination,
    [step]: async (...args) => {
      if (left > 0 && when === LOST.before) {
        left -= 1
        throw new Error(`${step}: the answer was lost before it ran`)
      }
      const value = await destination[step](...args)
      if (left > 0 && when === LOST.after) {
        left -= 1
        throw new Error(`${step}: the answer was lost after it ran`)
      }
      return value
    },
  }
}

async function save(connection, destination, { backUp = async () => {} } = {}) {
  const before = await sha256(OLD)
  return replaceNote(destination, { note: connection.note, before, bytes: NEW, backUp })
}

const kind = (expected) => (error) => error instanceof SaveError && error.kind === expected

/** Adds the contract's cases to `test`, the runner of node:test. */
export function saveContract(test, open, name) {
  const fresh = async () => {
    const connection = await open()
    await connection.put(OLD)
    return connection
  }
  const whole = async (connection, bytes) => {
    assert.deepEqual(await connection.read(), bytes)
    assert.equal(await connection.beside(), false, 'a copy stays beside the note')
  }

  test(`${name}: a save replaces the note`, async () => {
    const connection = await fresh()
    assert.equal(await save(connection, connection.destination), 'replaced')
    await whole(connection, NEW)
  })

  test(`${name}: a backup that fails sends nothing`, async () => {
    const connection = await fresh()
    const backUp = () => Promise.reject(new Error('no space'))
    await assert.rejects(save(connection, connection.destination, { backUp }), kind('backup'))
    await whole(connection, OLD)
  })

  test(`${name}: a copy that cannot be written beside the note leaves the old note`, async () => {
    const connection = await fresh()
    const destination = breaking(connection.destination, 'stage', LOST.before, { times: 2 })
    await assert.rejects(save(connection, destination), kind('notSent'))
    await whole(connection, OLD)
  })

  test(`${name}: a copy that reads back other bytes is never swapped in`, async () => {
    const connection = await fresh()
    const destination = { ...connection.destination, stage: async (...args) => {
      await connection.destination.stage(...args)
      return sha256(OTHER)
    } }
    await assert.rejects(save(connection, destination), kind('notSent'))
    await whole(connection, OLD)
  })

  test(`${name}: a note that changed meanwhile stays, and the caller reads it again`, async () => {
    const connection = await fresh()
    const destination = { ...connection.destination, stage: async (...args) => {
      const staged = await connection.destination.stage(...args)
      await connection.put(OTHER)
      return staged
    } }
    assert.equal(await save(connection, destination), 'changed')
    await whole(connection, OTHER)
  })

  test(`${name}: a swap whose answer was lost before it ran is tried again`, async () => {
    const connection = await fresh()
    assert.equal(await save(connection, breaking(connection.destination, 'swap', LOST.before)), 'replaced')
    await whole(connection, NEW)
  })

  test(`${name}: a swap whose answer was lost after it ran is read from the note`, async () => {
    const connection = await fresh()
    assert.equal(await save(connection, breaking(connection.destination, 'swap', LOST.after)), 'replaced')
    await whole(connection, NEW)
  })

  test(`${name}: a swap that never answers leaves the old note`, async () => {
    const connection = await fresh()
    const destination = breaking(connection.destination, 'swap', LOST.before, { times: 2 })
    await assert.rejects(save(connection, destination), kind('notSent'))
    await whole(connection, OLD)
  })

  test(`${name}: a note that cannot be read after the swap is unknown, never a success`, async () => {
    const connection = await fresh()
    const destination = breaking(connection.destination, 'look', LOST.before)
    await assert.rejects(save(connection, destination), kind('unknown'))
    await whole(connection, NEW)
  })

  test(`${name}: a note gone after the swap is unknown, never a success`, async () => {
    const connection = await fresh()
    const destination = { ...connection.destination, swap: async (...args) => {
      const done = await connection.destination.swap(...args)
      await connection.put(null)
      return done
    } }
    await assert.rejects(save(connection, destination), kind('unknown'))
    assert.equal(await connection.beside(), false, 'a copy stays beside the note')
  })
}

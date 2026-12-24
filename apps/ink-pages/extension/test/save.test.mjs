// The steps of a whole-note save (#891), on a fake connection in memory: the contract every connection
// that saves a whole note runs (save-contract.mjs). No build and no browser.
import test from 'node:test'
import { ConnectionError, REFUSED } from '../connection.js'
import { sha256 } from '../save.js'
import { saveContract } from './save-contract.mjs'

const NOTE = 'Note/Tests/Save.note'

/** A place that keeps notes, with the calls save.js needs and nothing more. */
function fakeConnection() {
  const notes = new Map()
  const staged = new Map()
  const destination = {
    async stage(note, bytes) {
      staged.set(note, bytes.slice())
      return sha256(staged.get(note))
    },
    async swap(note, part, replacing) {
      const copy = staged.get(note)
      if (!copy || (await sha256(copy)) !== part) throw new Error('no staged copy with that digest')
      const now = notes.has(note) ? await sha256(notes.get(note)) : null
      if (now !== replacing) return false
      notes.set(note, copy)
      staged.delete(note)
      return true
    },
    look: async (note) => {
      if (!notes.has(note)) throw new ConnectionError(REFUSED.gone)
      return sha256(notes.get(note))
    },
    discard: async (note) => {
      staged.delete(note)
    },
  }
  return {
    destination,
    note: NOTE,
    put: async (bytes) => (bytes === null ? notes.delete(NOTE) : notes.set(NOTE, bytes.slice())),
    read: async () => notes.get(NOTE) ?? null,
    beside: async () => staged.has(NOTE),
  }
}

saveContract(test, async () => fakeConnection(), 'a fake connection')

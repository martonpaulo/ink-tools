// Each note's history of edits, for Undo and Redo (#314), in the extension's database (`store.js`, store
// `history`), so the background worker sees the backups an Undo needs and never removes them (#890). The
// rules are the core's: the order of Undo and Redo is `EditHistory` and what each does is `UndoChoice`, both
// asked through the reader (`reader.js`); this file only keeps what they need.
//
// A record is `{ note, state, entries }`: `state` the core's history as the reader gave it last, whose edits are
// the keys of the first edit of each entry, and `entries` by that key, each `{ now, prev }`. `now` is the edit
// that gave the note its present state for that entry: the edit itself, its Undo or its Redo, as
// `{ key, target, effect, change, base, backup, dropped, restored }`. `key` is its key in the queue, `backup` the
// backup that takes it back, kept before its send, `dropped` an edit an Undo took off the queue before it left,
// and `restored` a backup put back, which has no key. `prev` is the `now` before it, which the note keeps when
// `now` is refused.
import { answer, transaction } from './store.js'

/** A note with no history yet. */
const fresh = (note) => ({ note, state: null, entries: {} })

/** The history of `note`, or a fresh one. */
export const historyOf = (note) => transaction(['history'], 'readonly', async ({ history }) =>
  (await answer(history.get(note))) ?? fresh(note))

/** The keys the core's history `state` still holds, done and undone. */
const keysOf = (state) => new Set([...(state?.done ?? []), ...(state?.undone ?? [])].map(({ edit }) => edit))

/**
 * Keeps `record`, without the entries its history no longer holds: their backups are free again. The page
 * reads a record, asks the reader, then keeps it, while the background worker may name the backup of a send
 * meanwhile (`applied`): a backup the kept record names for an edit is never lost.
 */
export function keepHistory(record) {
  const keys = keysOf(record.state)
  return transaction(['history'], 'readwrite', async ({ history }) => {
    const named = new Map()
    for (const { now, prev } of Object.values((await answer(history.get(record.note)))?.entries ?? {})) {
      for (const edit of [now, prev]) if (typeof edit?.key === 'string' && typeof edit.backup === 'string') named.set(edit.key, edit.backup)
    }
    const withBackup = (edit) => (edit && edit.backup == null && named.has(edit.key) ? { ...edit, backup: named.get(edit.key) } : edit)
    const entries = Object.fromEntries(Object.entries(record.entries).filter(([key]) => keys.has(key))
      .map(([key, entry]) => [key, { ...entry, now: withBackup(entry.now), prev: withBackup(entry.prev) }]))
    await answer(history.put({ ...record, entries }))
  })
}

/** The entry of `record` whose present edit has the queue key `key`, as `[first key, entry]`, or undefined. */
export const entryOf = (record, key) => Object.entries(record.entries).find(([, { now }]) => now.key === key)

/** Inside a transaction over `history`: every backup a history names, which no limit removes (#890). */
export async function heldIn({ history }) {
  const held = new Set()
  for (const { entries } of await answer(history.getAll())) {
    for (const { now, prev } of Object.values(entries)) {
      for (const backup of [now?.backup, prev?.backup]) if (typeof backup === 'string') held.add(backup)
    }
  }
  return held
}

/** Every backup a history names now. */
export const heldBackups = () => transaction(['history'], 'readonly', heldIn)

/**
 * Inside a transaction over `history`: the queue applied `edit`, so the backup kept before its send is the one
 * that takes it back, for the entry whose present edit it is.
 */
export async function applied({ history }, edit) {
  const record = await answer(history.get(edit.note))
  const found = record && entryOf(record, edit.key)
  if (!found || typeof edit.backup !== 'string') return
  const [key, entry] = found
  await answer(history.put({ ...record, entries: { ...record.entries, [key]: { ...entry, now: { ...entry.now, backup: edit.backup } } } }))
}

/** Removes the history of `note`, inside a transaction over `history`, with the note itself. */
export const forgetHistory = ({ history }, note) => answer(history.delete(note))

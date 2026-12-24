// The one way a whole note the computer wrote replaces the one at its destination (#891), for every
// connection that saves a whole note: kept as a backup, written beside the note, read back and
// compared, swapped in one step only while the note is still the one that was read, then read again.
// A cut connection leaves the old note or the new one, never a part of either. The same steps in the
// core are `WritePath.replaceNote` (Sources/InkPagesKit/NoteDestination.swift); a change to one is made
// to the other. `test/save-contract.mjs` breaks each step; every connection runs it.
//
// A connection that saves a whole note gives, beside the contract of connection.js:
//
//   stage(note, bytes)            writes `bytes` beside `note`, hidden, over what an earlier try left,
//                                 and resolves the SHA-256 of that copy as read back. The note itself
//                                 is not touched, whatever fails.
//   swap(note, part, replacing)   puts the staged copy, which must still have the digest `part`, in
//                                 the place of `note` in one step, only while the note has the digest
//                                 `replacing` (absent for null). Resolves false when the note is another
//                                 one by now, which it then stays.
//   discard(note)                 removes the copy a stopped try left beside `note`, if any.
//
// It also gives `look(note)` of the contract: the note's SHA-256 now, a rejection of kind `gone` when it
// is not there. Any other rejection of any call is an answer lost, never a refusal.

import { REFUSED } from './connection.js'

/** How often a save is tried: again once, when its answer was lost and the note does not have it. */
const TRIES = 2
const HEX = 16

/** Why a save did not replace the note. `kind`: `backup`, `notSent` or `unknown`. */
export class SaveError extends Error {
  constructor(kind, cause = null) {
    super(`the save failed: ${kind}`)
    this.kind = kind
    this.cause = cause
  }
}

/** The lowercase hex SHA-256 of `bytes`, as the library and the tablet name a copy. */
export async function sha256(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(HEX).padStart(2, '0')).join('')
}

/**
 * Replaces `note` at `destination` with `bytes`, which the reader proved. `before` is the digest of the
 * note the bytes were written from, null for a new note; `backUp` keeps the computer's copy first.
 * Resolves `'replaced'`, or `'changed'` when the note changed since `before`, so the caller reads it
 * again and makes the edit on it. Rejects with a SaveError: `backup` and `notSent` left the note as it
 * was; `unknown` is a note whose bytes are neither the old ones nor the new ones.
 */
export async function replaceNote(destination, { note, before, bytes, backUp }) {
  try {
    await backUp()
  } catch (error) {
    throw new SaveError('backup', error)
  }
  const written = await sha256(bytes)
  let stopped = null
  // A swap whose answer was lost: from then on only the note's bytes say what happened.
  let doubtful = false
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    let staged
    try {
      staged = await destination.stage(note, bytes)
    } catch (error) {
      stopped = error
      continue
    }
    if (staged !== written) {
      await destination.discard(note).catch(() => {})
      throw new SaveError('notSent', new Error('the copy beside the note is not the one written'))
    }
    try {
      if (await destination.swap(note, written, before)) return settled(destination, note, before, written, true)
      if (!doubtful) {
        await destination.discard(note).catch(() => {})
        return 'changed'
      }
    } catch (error) {
      stopped = error
      doubtful = true
    }
    if ((await settled(destination, note, before, written, false)) === 'replaced') return 'replaced'
  }
  await destination.discard(note).catch(() => {})
  throw new SaveError('notSent', stopped)
}

/**
 * What the note is now: `'replaced'` when it has the new bytes. After a swap that said it was done,
 * any other note is unknown; after a lost answer, the old note is `'old'`, so the save is tried again.
 */
async function settled(destination, note, before, written, swapped) {
  let now
  try {
    now = await destination.look(note)
  } catch (error) {
    if (error?.kind !== REFUSED.gone) throw new SaveError('unknown', error)
    now = null
  }
  if (now === written) return 'replaced'
  if (!swapped && now === before) return 'old'
  throw new SaveError('unknown')
}

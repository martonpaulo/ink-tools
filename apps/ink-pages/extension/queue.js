// The waiting edits (#971, #360, #888): kept in the extension's database before anything is sent, so a
// stopped worker or a closed Brave loses none, and sent once each. The page saves an edit through the
// background worker with `saveEdit`; the worker keeps it with `keep` and sends with `sendWaiting`.
import { backUp } from './library.js'
import { answer, transaction } from './store.js'

/** An edit's states while it is in the queue; a sent one leaves it. */
export const STATE = { waiting: 'waiting', sending: 'sending', unknown: 'unknown', refused: 'refused' }
/** How many times the page asks the worker to keep an edit, and how long it waits between, in ms. */
const TRIES = 5
const PAUSE = 150

// MARK: The page's side

/**
 * Saves an edit of a kept note made on the copy whose SHA-256 is `base`, and resolves its key once the
 * worker kept it. A worker stopped meanwhile is asked again with the same key, so the edit is kept once.
 */
export async function saveEdit({ note, base, change }, key = crypto.randomUUID()) {
  let last
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    try {
      const reply = await chrome.runtime.sendMessage({ call: 'keep', edit: { key, note, base, change } })
      if (reply?.kept === key) return key
      last = new Error(reply?.failure ?? 'the worker gave no answer')
    } catch (error) {
      last = error
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE * (attempt + 1)))
  }
  throw Object.assign(new Error(`the edit was not saved: ${last?.message}`), { kind: 'notSaved' })
}

/** The waiting edits, oldest first. */
export const waitingEdits = () => transaction(['edits'], 'readonly', ({ edits }) => answer(edits.getAll()))

// MARK: The worker's side

const isText = (value) => typeof value === 'string' && value.length > 0
/** The most a change may hold, as JSON: an edit carries targets, never a page. */
const MOST_CHANGE = 1024 * 1024

/** Keeps an edit once by its key: a second call with the same key keeps nothing more. */
export function keep(edit, now = Date.now()) {
  const { key, note, base, change } = edit ?? {}
  if (![key, note, base].every(isText) || change === undefined || JSON.stringify(change).length > MOST_CHANGE) {
    return Promise.reject(Object.assign(new Error('not an edit'), { kind: 'invalid' }))
  }
  return transaction(['notes', 'edits'], 'readwrite', async ({ notes, edits }) => {
    if (await answer(edits.index('key').getKey(key)) !== undefined) return key
    if (!await answer(notes.getKey(note))) throw Object.assign(new Error('no such note'), { kind: 'gone' })
    await answer(edits.add({ key, note, base, change, made: now, state: STATE.waiting, backup: null, reason: null }))
    return key
  })
}

let running = null
let again = false

/**
 * Sends every waiting edit through the connection of its note's route (`destinations.js`), one at a time,
 * each note's in the order they were made. A note whose connection is missing or off keeps its edits
 * waiting. Calls made while it runs make it run once more at the end.
 */
export function sendWaiting(destinations) {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        await sendRound(destinations)
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

async function sendRound(destinations) {
  const edits = await waitingEdits()
  const notes = [...new Set(edits.map(({ note }) => note))]
  for (const id of notes) {
    const note = await transaction(['notes'], 'readonly', ({ notes: kept }) => answer(kept.get(id)))
    const destination = note && Object.hasOwn(destinations, note.route) ? destinations[note.route] : null
    // An edit sent through a connection that is off would only fall in doubt.
    if (destination && await destination.on().catch(() => false)) await sendNote(destination, note)
  }
}

/** Sends one note's edits until one stops the others: a refusal, an answer lost, an edit nobody can tell. */
async function sendNote(destination, note) {
  const subject = { id: note.id, name: note.name, route: note.route }
  for (;;) {
    const [edit] = (await waitingEdits()).filter((one) => one.note === note.id)
    if (!edit || edit.state === STATE.unknown || edit.state === STATE.refused) return
    const sent = { key: edit.key, note: subject, base: edit.base, change: edit.change }
    if (edit.state === STATE.sending) {
      // A worker stopped in the middle of this send: the connection says whether it has the edit. One
      // that cannot be asked now leaves it in doubt for the next round; only its answer makes it unknown.
      let known
      try {
        known = await destination.knows(sent)
      } catch {
        return
      }
      if (known === 'applied') {
        await finish(edit)
        continue
      }
      if (known !== 'absent') return mark(edit, STATE.unknown, 'unknown')
    } else {
      await startSending(edit)
    }
    let result
    try {
      result = await destination.send(sent)
    } catch {
      // A lost answer is never a refusal: the edit stays in doubt for `knows` on the next round.
      return
    }
    if (result?.applied === true) await finish(edit)
    else return mark(edit, STATE.refused, String(result?.refused ?? 'refused'))
  }
}

/** Backs up the note's copy, names that backup in the edit and marks it being sent, in one step. */
function startSending(edit) {
  return transaction(['notes', 'backups', 'edits'], 'readwrite', async (stores) => {
    const note = await answer(stores.notes.get(edit.note))
    const backup = await backUp(stores, note)
    const current = await answer(stores.edits.get(edit.seq))
    await answer(stores.edits.put({ ...current, state: STATE.sending, backup }))
  })
}

const finish = (edit) => transaction(['edits'], 'readwrite', ({ edits }) => answer(edits.delete(edit.seq)))

const mark = (edit, state, reason) => transaction(['edits'], 'readwrite', async ({ edits }) => {
  const current = await answer(edits.get(edit.seq))
  if (current) await answer(edits.put({ ...current, state, reason }))
})

// The waiting edits (#971, #360, #888): kept in the extension's database before anything is sent, so a
// stopped worker or a closed Brave loses none, and sent once each. The page saves an edit through the
// background worker with `saveEdit`; the worker keeps it with `keep` and sends with `sendWaiting`.
//
// An edit made on a page keeps its target (#892): the page's id and its elements' boxes, never a place, from
// the moment it is made until it is sent. Only then is it aimed, on the note's copy as it is at that moment,
// so pages added, removed or moved meanwhile never move it to another page; a target that is gone is never
// sent, and the edit stays, refused with the part that is missing.
//
// A second edit of the same selection starts from where the first one left it (#893): each edit keeps its
// `effect`, and a command reads the kept copy with the edits ahead applied (`editsAhead`, the reader's
// `placed`). Its target stays the boxes on the kept copy. When an edit is refused, each later one made on the
// same elements goes with it, as REFUSED_BEFORE.
//
// A note that changed on both sides (#360) keeps two whole copies, never a merged one: its edit is refused
// as `changed` and stays, with its own copy, and the other side's copy is read through the connection and
// kept beside it (`keepBeside`); the comparison of `compare.js` (#909) shows what differs and settles them. A
// connection whose session ended keeps its edits waiting, each marked `signedOut` until an answer comes, so the page
// says «Sign in again».
//
// After the connection applied an edit, the kept copy is the connection's again before the next edit of the
// note leaves (#992): the note is marked `stale` in the step that ends the edit, and read again through the
// connection at its `where`, so the next edit is aimed on, and sent with the hash of, the copy the far side
// now holds. While that copy cannot be read, the note's edits wait. A note with no address there has only
// its own copy, and is never marked.
//
// A note the shared writer may write only as a copy (#923), one of another model than the Manta, is never sent
// an edit: each one waits as COPY_ONLY, and Download a Copy holds them.
//
// A connection with no note open writes nothing and says so (#878). An edit that the shared writer can make is
// then written on the kept copy and replaces the note through the connection (`save.js`); any other one goes
// back to waiting, with that reason, and each later round, at the moments that send already, asks again. A
// note is never opened from here. `whole`, the two digests of such a save, stays on the edit while it is
// `sending`, so after a lost answer the note itself says which one it holds.
//
// Each outcome of a send is an event of `sync.js` (#448), written in the transaction that changes the edit,
// and every change is announced to the open pages.
//
// No edit is kept before the person turned editing on (#927): `keep` is the one door every edit passes,
// and it refuses one as EDITING_OFF until the choice of `editing.js` is made. The page shows the notice then.
//
// A refused edit stays, for its message and Try Again (#314), but counts nowhere as waiting and stops no later
// edit of its note: an edit of the same elements went with it, and any other is aimed again when it leaves.
// Only a note that changed on the other side stops its later edits. After an applied edit, each waiting edit
// made on the old copy keeps its target where the applied edit put its elements (the reader's `placed`).
import { KNOWS, REFUSED, SIGNED_OUT } from './connection.js'
import { editingIsOn } from './editing.js'
import { helperRequest, MAP_VALUES } from './helper-request.js'
import { applied as historyApplied, historyOf } from './history.js'
import { backUp, keepBeside, renewCopy } from './library.js'
import { logFailure } from './log.js'
import { replaceNote, sha256 } from './save.js'
import { shell } from './shell.js'
import { answer, transaction } from './store.js'
import { announce, COPY_ONLY, EVENTS, record } from './sync.js'

/** An edit's states while it is in the queue; a sent one leaves it. */
export const STATE = { waiting: 'waiting', sending: 'sending', unknown: 'unknown', refused: 'refused' }
/** Why an edit was refused before it left: its page, or one of its elements, is no longer on the note. */
export const MISSING = { page: 'missing-page', element: 'missing-element' }
/** Why an edit was refused before it left: it was made on an element where a refused edit before it put it (#893). */
export const REFUSED_BEFORE = 'refused-before'
/** Why an edit was not kept: the person has not turned editing on yet (#927). */
export const EDITING_OFF = 'editingOff'
/** What `keep` rejects for an edit made on the copy that a renewal has just replaced (#314). */
const COPY_CHANGED = 'copyChanged'
/** Why an edit was refused after part of it reached the note: the connection wrote some of it (#314). */
export const PARTLY = 'partly'
/**
 * Why an applied move or resize was refused: the tablet also moved or took ink the edit did not name, and its note
 * was put back as it was (#701). INK_MOVED_KEPT: it could not be put back, so the note keeps what the tablet wrote.
 */
export const INK_MOVED = 'inkMoved'
export const INK_MOVED_KEPT = 'inkMovedKept'
/**
 * Why an edit was refused as `changed` while the other side holds the kept copy's own bytes: the edit's `base` is a copy
 * the note does not remember, so it is no change of the other side. It stops no later edit and is never read for again.
 */
export const UNKNOWN_BASE = 'unknownBase'
/** How many times the page asks the worker to keep an edit, and how long it waits between, in ms. */
const TRIES = 5
const PAUSE = 150

// MARK: The page's side

/**
 * Saves an edit of a kept note made on the copy whose SHA-256 is `base`, and resolves its key once the
 * worker kept it. A worker stopped meanwhile is asked again with the same key, so the edit is kept once.
 * Before the person turned editing on it rejects EDITING_OFF at once; the page's `edit` asks them then.
 * `target` is what an edit made on a page is aimed at, as the reader's `target` gives it; an edit of the
 * whole note has none. `effect` is what the edit does to its target's elements, as the core's `ElementEffect`
 * reads it (#893): the map's six values, or `'removed'`; none for an edit that leaves them where they are. A
 * later command reads the elements where it puts them (`editsAhead`), while the target keeps their boxes on
 * the kept copy. A move made on a page (#898) is `{ move }`: each element of the target's new box, in its order,
 * which the connection gives the elements where the queue aimed them.
 * shortcut: one page per target; an edit of several pages (a move, a removal, a template) names its pages
 * in `change` until the first such command lands with its own target (#898).
 */
export async function saveEdit({ note, base, target, effect, change }, key = crypto.randomUUID()) {
  let last
  if (!shell.offers.keep) throw Object.assign(new Error(`the ${shell.name} shell keeps no edit`), { kind: 'notSaved' })
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const reply = await shell.keep({ key, note, base, target, effect, change })
    if (reply?.kept === key) return key
    // A refusal is an answer, not a stopped worker: asking again keeps nothing.
    if (reply?.failure === EDITING_OFF || reply?.failure === COPY_CHANGED) throw Object.assign(new Error(reply.failure), { kind: reply.failure })
    last = new Error(reply?.failure ?? 'the worker gave no answer')
    await new Promise((resolve) => setTimeout(resolve, PAUSE * (attempt + 1)))
  }
  throw Object.assign(new Error(`the edit was not saved: ${last?.message}`), { kind: 'notSaved' })
}

/** The waiting edits, oldest first. */
export const waitingEdits = () => transaction(['edits'], 'readonly', ({ edits }) => answer(edits.getAll()))

/**
 * The edits of `note` that its kept copy does not hold yet, oldest first: every one that will still happen, so
 * never a refused one, after the one the connection applied while the copy it left is not read again (#992).
 */
const unsent = (note) => transaction(['notes', 'edits'], 'readonly', async ({ notes, edits }) => {
  const kept = await answer(notes.get(note))
  const own = (await answer(edits.index('note').getAll(note))).filter(({ state }) => state !== STATE.refused)
  return kept?.stale && kept.applied ? [kept.applied, ...own] : own
})

/**
 * The edits of `note` that a command reads with its kept copy (#893): every one still to be sent or in
 * doubt, oldest first, as `{ target, effect }`, for the reader's `placed`. A refused one is left out: it will
 * not happen. Drawing an edit at once and Undo (#314) read the same list.
 */
export const editsAhead = async (note) => (await unsent(note))
  .filter((edit) => edit.target)
  .map(aheadOf)

/** What an edit inserts on its target's page (#264), `{ insert }` as the reader's `ahead` and `copy` take it, else nothing. */
const insertOf = (change) => (Array.isArray(change?.insert) ? { insert: change.insert } : {})

/** An edit as the reader's `ahead` draws it (#314): its target, its effect, and what it inserts (#264). */
export const aheadOf = ({ target, effect, change }) => ({ target, effect: effect ?? null, ...insertOf(change) })

/**
 * The edits of `note` that Download a Copy writes into its copy (#887): the same ones as `editsAhead`, and
 * those of the whole note too, with no target, so the page names every one the copy cannot hold. Each keeps
 * its `key`, which a note only on this computer keeps as downloaded (#683); the reader's `copy` reads the rest.
 */
export const editsToCopy = async (note) => (await unsent(note))
  .map(({ key, target, effect, change }) => ({ key, target: target ?? null, effect: effect ?? null, ...insertOf(change) }))

/**
 * The edits of the edited copy of a note changed on both sides that the comparison writes into it (#909): those of
 * `editsToCopy`, and the ones refused because the note changed on the other side, which stay with their copy, oldest first.
 */
export const editsOfConflict = (note) => transaction(['edits'], 'readonly', async ({ edits }) => (await answer(edits.index('note').getAll(note)))
  .filter(({ state, reason }) => state !== STATE.refused || reason === REFUSED.changed)
  .map(({ key, target, effect, change }) => ({ key, target: target ?? null, effect: effect ?? null, ...insertOf(change) })))

// MARK: The worker's side

const isText = (value) => typeof value === 'string' && value.length > 0
const SIDES = ['left', 'top', 'right', 'bottom']
const isBox = (box) => SIDES.every((side) => Number.isInteger(box?.[side])) && Object.keys(box).length === SIDES.length
/** A target as `EditTarget` encodes it: a page id, or null for the place after the last page, and boxes. */
const isTarget = (target) => target === undefined || ((target?.page === null || isText(target?.page))
  && Array.isArray(target.elements) && target.elements.every(isBox) && Object.keys(target).length === 2)
/** A map that only shifts: a move. */
const isShift = (effect) => Array.isArray(effect) && effect.length === MAP_VALUES && [1, 0, 0, 1].every((value, at) => effect[at] === value)
/** A map's six values: a move, a resize. */
const isMap = (effect) => Array.isArray(effect) && effect.length === MAP_VALUES && effect.every(Number.isFinite)
/** One `[dx, dy]` of whole page pixels per element of the target: Align and Distribute (#336). */
const isShifts = (effect, target) => Array.isArray(effect) && effect.length > 0 && effect.length === target?.elements?.length
  && effect.every((shift) => Array.isArray(shift) && shift.length === 2 && shift.every(Number.isInteger))
/** An effect as `ElementEffect` reads it, on an edit with a target: a map's values, each element's shift, or `'removed'`. */
const isEffect = (effect, target) => effect === undefined || effect === null || (target !== undefined
  && (effect === 'removed' || isMap(effect) || isShifts(effect, target)))
/**
 * The most a change may hold, as JSON: an edit carries targets and, for an inserted picture, its PNG (#264), never a
 * page. It is also the size limit of an edit that the page makes an inserted picture fit.
 */
export const MOST_CHANGE = 1024 * 1024

/**
 * Keeps an edit once by its key: a second call with the same key keeps nothing more. Before the person turned
 * editing on, it keeps none and rejects EDITING_OFF.
 */
export function keep(edit, now = Date.now()) {
  const { key, note, base, target, effect, change } = edit ?? {}
  if (![key, note, base].every(isText) || !isTarget(target) || !isEffect(effect, target) || change === undefined
    || JSON.stringify({ target, change }).length > MOST_CHANGE) {
    return Promise.reject(Object.assign(new Error('not an edit'), { kind: 'invalid' }))
  }
  return transaction(['notes', 'edits', 'settings'], 'readwrite', async ({ notes, edits, settings }) => {
    if (!await editingIsOn(settings)) throw Object.assign(new Error('editing is off'), { kind: EDITING_OFF })
    if (await answer(edits.index('key').getKey(key)) !== undefined) return key
    const kept = await answer(notes.get(note))
    if (!kept) throw Object.assign(new Error('no such note'), { kind: 'gone' })
    // The page read a copy a renewal has replaced since, one renewal ago or more: its target names boxes on that copy,
    // which no renewal moved (`renewCopy` moves only the edits kept), so the edit is made again on the new one (#314).
    const renewed = kept.hash !== base && [kept.renewedFrom ?? []].flat().includes(base)
    if (target && renewed) throw Object.assign(new Error('the copy was renewed'), { kind: COPY_CHANGED })
    // An edit that names no element has nothing a renewal would move: it is made on the copy kept now, as `renewCopy`
    // makes the ones that waited, so it never leaves with a hash the far side no longer holds (#992).
    await answer(edits.add({
      key, note, base: renewed ? kept.hash : base, target: target ?? null, effect: effect ?? null, change, made: now,
      state: STATE.waiting, backup: null, reason: null,
    }))
    return key
  }).finally(announce)
}

let running = null
let again = false

/**
 * Sends every waiting edit through the connection of its note's route (`destinations.js`), one at a time,
 * each note's in the order they were made. A note whose connection is missing or off keeps its edits
 * waiting. Calls made while it runs make it run once more at the end. `aim(note, target)` resolves where
 * a target is on a kept note's copy now, as the reader's `aim` answers, `words(bytes)` a copy's words, and
 * `write(note, target, change)` the whole note with an edit made by the shared writer, or null, and
 * `placed(target, edits)` where a target's elements are after edits, as the reader's `placed` (`aim.js`).
 * `copyOnly(note)` whether its copy may be written only as a copy, null when that is not known (`aim.js`).
 * `inkMoved(note, target, bytes)` the number of the first element of a kept note's copy that the note `bytes` moved
 * or took besides `target`'s, else null (`aim.js`, #701).
 */
export function sendWaiting(destinations, aim, words, write, placed, copyOnly, inkMoved) {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        await sendRound(destinations, aim, words, write, placed, copyOnly, inkMoved)
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

async function sendRound(destinations, aim, words, write, placed, copyOnly, inkMoved) {
  const edits = await waitingEdits()
  const notes = [...new Set(edits.map(({ note }) => note))]
  for (const id of notes) {
    const note = await transaction(['notes'], 'readonly', ({ notes: kept }) => answer(kept.get(id)))
    const destination = note && Object.hasOwn(destinations, note.route) ? destinations[note.route] : null
    // An edit sent through a connection that is off would only fall in doubt.
    if (destination && await destination.on().catch(() => false)) await sendNote(destination, note, aim, words, write, placed, copyOnly, inkMoved)
  }
}

/**
 * Sends one note's edits until one stops the others: a note changed on the other side, an answer lost, an edit
 * nobody can tell, one that has to wait. A refused edit stops none (#314): the next one goes.
 */
async function sendNote(destination, note, aim, words, write, placed, copyOnly, inkMoved) {
  const subject = { id: note.id, name: note.name, route: note.route, where: note.where }
  const { route } = note
  // The times of the edit whose turn it is (#530): when its turn came, and how long reading copies back took.
  let turn = null
  for (;;) {
    const edit = (await waitingEdits()).find((one) => one.note === note.id && (one.state !== STATE.refused || one.reason === REFUSED.changed))
    if (edit?.state === STATE.unknown) return
    // The other copy waits to be kept while it cannot be read; each round tries again.
    if (edit?.state === STATE.refused) {
      if (!await keepBoth(destination, note.id, words)) return
      await settleUnknownBase(edit, route)
      continue
    }
    // The copy an applied edit left is read first, after the last edit too, so the page shows it; one that
    // cannot be read keeps the next edit waiting.
    const reading = Date.now()
    const renewed = await renew(destination, note.id, words, placed)
    if (renewed === false || !edit) return
    if (turn?.key !== edit.key) turn = { key: edit.key, came: reading, renew: 0 }
    turn.renew += Date.now() - reading
    // The waiting edits were moved onto the new copy: read them again.
    if (renewed === RENEWED) continue
    // `effect` says what an edit of elements does, so a connection can make it of `aimed` (#314).
    const sent = { key: edit.key, note: subject, base: edit.base, change: edit.change, ...(edit.effect && { effect: edit.effect }) }
    if (edit.state === STATE.sending) {
      // A worker stopped in the middle of this send: the connection says whether it has the edit. One
      // that cannot be asked now leaves it in doubt for the next round; only its answer makes it unknown.
      let known
      try {
        known = edit.whole ? await wholeKnown(destination, note.where, edit.whole) : await destination.knows(sent)
      } catch (error) {
        return lost(edit, error, route)
      }
      if (known === 'applied') {
        // A whole save was the shared writer's, which reads its note back before it counts.
        const kept = edit.whole ? true : await keptInk(destination, edit, route, inkMoved)
        if (kept === null) return
        // Its other steps ran in an earlier round, after which the answer was lost or the worker stopped.
        if (kept) await finish(edit, route, { total: Date.now() - edit.made })
        continue
      }
      if (known !== 'absent') return markUnknown(edit, route)
      // The person discarded it meanwhile (#838): it never left, so it is never sent now.
      if (await leaveIfDiscarded(edit)) continue
      // The next answer is the connection's own again, so its ledger settles it.
      if (edit.whole) await amend(edit, { whole: null })
    }
    // Nothing leaves for a note written only as a copy (#923); the edit waits, once marked so. A copy the reader
    // cannot read has no known model, and its edit goes on as before: the shared writer never writes it.
    let only
    let at
    const aiming = Date.now()
    try {
      only = await copyOnly(note) === true
      if (!only) at = await aimOf(edit, note.id, aim)
    } catch {
      // The reader or the copy cannot be opened now: the edit waits for the next round, never sent unaimed, and
      // the other notes' edits still go.
      return
    }
    if (only) return edit.reason === COPY_ONLY ? undefined : backToWaiting(edit, COPY_ONLY)
    if (at.missing) {
      await refuse(edit, route, at.missing)
      continue
    }
    const backingUp = Date.now()
    // An Undo took it off the queue meanwhile (#314): nothing leaves.
    if (edit.state !== STATE.sending && !await startSending(edit)) continue
    const sending = Date.now()
    let result
    let whole = false
    try {
      result = await destination.send({ ...sent, ...at, change: changeOf(edit) })
      if (result?.waits) {
        const saved = await saveWhole(destination, edit, at, subject, write)
        whole = Boolean(saved)
        result = saved ?? result
      }
    } catch (error) {
      // A lost answer is never a refusal: the edit stays in doubt for `knows` on the next round.
      return lost(edit, error, route)
    }
    if (result?.applied === true) {
      // The times end at the answer (`sync.js`'s STEPS); the read-back below is not one of them.
      const now = Date.now()
      // The shared writer reads its note back before it counts (`NoteWriter.readBack`); a connection's is read here.
      const kept = whole ? true : await keptInk(destination, edit, route, inkMoved)
      // The note cannot be read now: the edit stays being sent, and `knows` settles it on the next round.
      if (kept === null) return
      if (kept) {
        await finish(edit, route, {
          waited: turn.came - edit.made, renew: turn.renew, aim: backingUp - aiming, backup: sending - backingUp, send: now - sending, total: now - edit.made,
        })
      }
      continue
    }
    if (result?.waits) return backToWaiting(edit, String(result.waits))
    // Part of the edit reached the note (#314): it is refused as PARTLY, and the note's copy is read again.
    const partly = result?.partly === true
    const reason = partly ? PARTLY : String(result?.refused ?? REFUSED.invalid)
    // `why` is the connection's own name of the refusal, which the page says in its words (#897).
    await refuse(edit, route, reason, result?.why, partly)
    if (reason === REFUSED.changed) {
      if (!await keepBoth(destination, note.id, words)) return
      await settleUnknownBase(edit, route)
    }
  }
}

/**
 * Whether the connection that applied a move or a resize left the rest of its page as the kept copy has it (#701):
 * the tablet may move or take ink under a picture it moves. Resolves true for any other edit, and for a note the
 * reader cannot read, which `renew` keeps as the far side's copy; false once the edit is refused, the note put back
 * as it was when it can be (`save.js`), else marked `stale`; null when the note cannot be read now.
 */
async function keptInk(destination, edit, route, inkMoved) {
  if (typeof inkMoved !== 'function' || !edit.target || !(isMap(edit.effect) || isShifts(edit.effect, edit.target))) return true
  const note = await transaction(['notes'], 'readonly', ({ notes }) => answer(notes.get(edit.note)))
  // The kept copy is still the one the edit was aimed on: `finish` has not replaced it.
  if (typeof note?.where !== 'string') return true
  let now
  try {
    now = new Uint8Array((await destination.read(note.where)).bytes)
  } catch {
    return null
  }
  // shortcut: a note the reader cannot read is not checked; it is kept as the far side's copy, as `renew` does.
  const moved = await inkMoved(note, edit.target, now).catch(() => null)
  if (!Number.isInteger(moved)) return true
  let back = null
  if (['stage', 'swap', 'discard'].every((call) => typeof destination[call] === 'function')) {
    const bytes = new Uint8Array(await note.copy.arrayBuffer())
    // `startSending` kept the backup, in the step that marked the edit as being sent.
    back = await replaceNote(destination, { note: note.where, before: await sha256(now), bytes, backUp: async () => {} })
      .catch(logFailure)
  }
  const put = back === 'replaced'
  // A note put back is the kept copy again; one that is not is read again, so the page shows what the tablet wrote.
  await refuse(edit, route, put ? INK_MOVED : INK_MOVED_KEPT, undefined, !put)
  return false
}

/**
 * Keeps the other side's copy beside a note whose edit was refused because it changed there: read whole
 * through the connection, at the note's address, and never merged. One that cannot be read now waits for
 * the next round; a note with no address there has only its own copy in the extension. Resolves true when the other
 * side holds the kept copy's own bytes: nothing changed there, so no second copy is kept.
 */
async function keepBoth(destination, id, words) {
  const note = await transaction(['notes'], 'readonly', ({ notes }) => answer(notes.get(id)))
  if (!note || note.conflict || typeof note.where !== 'string') return false
  let bytes
  try {
    bytes = new Uint8Array((await destination.read(note.where)).bytes)
  } catch {
    return false
  }
  const hash = await sha256(bytes)
  if (hash === note.hash) return true
  const copy = new Blob([bytes])
  // A copy the reader cannot read is still kept whole; Find only has none of its words.
  const pages = await words(bytes).catch(() => [])
  // A copy that cannot be kept now, on a full disk for one, is tried again on the next round; the other
  // notes of this round still go.
  await keepBeside(id, { copy, hash, words: pages }).catch(logFailure)
  return false
}

/** Gives an edit refused as `changed` its own reason, once the other side proved to hold the kept copy (UNKNOWN_BASE). */
const settleUnknownBase = (edit, route) => transaction(['edits', 'events'], 'readwrite', async (stores) => {
  const current = await answer(stores.edits.get(edit.seq))
  if (current?.state !== STATE.refused || current.reason !== REFUSED.changed) return
  await answer(stores.edits.put({ ...current, reason: UNKNOWN_BASE }))
  await record(stores, { note: edit.note, route, kind: EVENTS.refused, reason: UNKNOWN_BASE })
}).finally(announce)

/**
 * Makes an edit the connection cannot take yet by replacing the whole note (#878): written on the kept copy by
 * the shared writer, then `replaceNote`. The writer reads the edit as the helper's request that the connection
 * would have sent, from where `at` aimed it on `subject`, the note (`helper-request.js`). Resolves what `send`
 * resolves, or null when the edit has to wait: the connection saves no whole note, the writer cannot make the edit,
 * or the note was left as it was. An answer lost rejects, with `whole` kept on the edit for `wholeKnown`.
 */
async function saveWhole(destination, edit, { base, aimed }, subject, write) {
  if (!edit.target || !['stage', 'swap', 'discard'].every((call) => typeof destination[call] === 'function')) return null
  const note = await transaction(['notes'], 'readonly', ({ notes }) => answer(notes.get(edit.note)))
  // The copy the edit was aimed on, at the address it was read from; nothing else is written over.
  if (typeof note?.where !== 'string' || note.hash !== base) return null
  const request = helperRequest(changeOf(edit), aimed, subject)
  if (!request) return null
  const bytes = await write(note, edit.target, request).catch(logFailure)
  if (!bytes) return null
  await amend(edit, { whole: { from: base, to: await sha256(bytes) } })
  try {
    // `startSending` kept the backup, in the step that marked the edit as being sent.
    const saved = await replaceNote(destination, { note: note.where, before: base, bytes, backUp: async () => {} })
    return saved === 'replaced' ? { applied: true } : { refused: REFUSED.changed }
  } catch (error) {
    if (error?.kind === 'notSent') return null
    // Why it got no answer, a session that ended for one, is the cause.
    throw error?.cause ?? error
  }
}

/** What became of a whole save whose answer was lost: the note at `where` is the new one, the old one, or another. */
async function wholeKnown(destination, where, { from, to }) {
  let now
  try {
    now = await destination.look(where)
  } catch (error) {
    // A note no longer there holds no edit: the send says so.
    if (error?.kind === REFUSED.gone) return KNOWS.absent
    throw error
  }
  return now === to ? KNOWS.applied : now === from ? KNOWS.absent : KNOWS.unknown
}

/** What `renew` resolves when it kept a new copy, so the waiting edits are read again. */
const RENEWED = 'renewed'

/**
 * Reads again, through the connection, the copy of a note marked `stale` after an applied edit, and keeps
 * it in place of the old one (`renewCopy`), with each waiting edit made on the old copy aimed where the applied
 * edit put its elements (#314). Resolves RENEWED once it did, true when the kept copy already
 * was the one to send from, and false while it cannot be read or kept, so the note's next edit waits for
 * the next round (#992).
 * shortcut: the copy is read just after the answer, so a change the person makes on the tablet in that
 * moment is taken in as the far side's copy, as `browser.ts` reads `base` just before the edit; a hash in
 * the connection's answer to `send` would close it, once the tablet's helper gives one.
 */
async function renew(destination, id, words, placed) {
  const note = await transaction(['notes'], 'readonly', ({ notes }) => answer(notes.get(id)))
  if (!note?.stale) return true
  try {
    const bytes = new Uint8Array((await destination.read(note.where)).bytes)
    const pages = await words(bytes).catch(() => [])
    const targets = {}
    // An applied insert moves no element (#264): each waiting edit keeps its target, placed as it was.
    if (note.applied?.target) {
      const made = (await waitingEdits()).filter((one) => one.note === id && one.base === note.hash && one.target)
      // An edit of the history that an Undo took off the queue (#314) is aimed the same way, for Redo.
      const dropped = Object.values((await historyOf(id)).entries).map(({ now }) => now)
        .filter(({ dropped: off, base, target }) => off && base === note.hash && target)
      for (const { key, target } of [...made, ...dropped]) {
        const boxes = await placed(target, [note.applied])
        // An element the applied edit deleted is not there: the edit keeps its target and is refused when aimed.
        targets[key] = boxes.every(Boolean) ? { page: target.page, elements: boxes } : target
      }
    }
    const kept = await renewCopy(id, { from: note.hash, copy: new Blob([bytes]), hash: await sha256(bytes), words: pages, targets })
    // The open page draws the new copy (#314).
    if (kept) announce()
    return kept ? RENEWED : false
  } catch {
    return false
  }
}

/**
 * An answer lost leaves the edit as it is, marked `signedOut` while its connection's session has ended, and
 * `lost` with the time of the first loss, which is the one event of it however many rounds find no answer.
 */
const lost = (edit, error, route, now = Date.now()) => transaction(['edits', 'events'], 'readwrite', async (stores) => {
  const reason = error?.kind === SIGNED_OUT ? SIGNED_OUT : null
  const current = await answer(stores.edits.get(edit.seq))
  if (!current || (current.reason === reason && current.lost)) return
  if (!current.lost) await record(stores, { note: current.note, route, kind: EVENTS.lost, reason }, now)
  await answer(stores.edits.put({ ...current, reason, lost: current.lost ?? now }))
}).finally(announce)

/**
 * Where an edit with a target is on its note's copy now: `{ base, aimed: { page, elements } }`, `base` the
 * SHA-256 of that copy, or `{ missing }` with a reason of MISSING. Nothing for an edit with no target.
 */
async function aimOf(edit, id, aim) {
  if (!edit.target) return {}
  const note = await transaction(['notes'], 'readonly', ({ notes }) => answer(notes.get(id)))
  if (!note) throw Object.assign(new Error('no such note'), { kind: 'gone' })
  const found = await aim(note, edit.target)
  if (found?.missing) {
    if (!Object.hasOwn(MISSING, found.missing)) throw new Error(`the reader missed ${found.missing}`)
    return { missing: MISSING[found.missing] }
  }
  if (!Number.isInteger(found?.page) || !Array.isArray(found.elements)) throw new Error('the reader gave no aim')
  return { base: note.hash, aimed: { page: found.page, elements: found.elements, ...(Array.isArray(found.pictures) && { pictures: found.pictures }) } }
}

/** Changes `fields` of an edit still in the queue. */
const amend = (edit, fields) => transaction(['edits'], 'readwrite', async ({ edits }) => {
  const current = await answer(edits.get(edit.seq))
  if (current) await answer(edits.put({ ...current, ...fields }))
}).finally(announce)

/** The connection wrote nothing and can take the edit later: it waits as before, with the reason (#878). */
const backToWaiting = async (edit, reason) => {
  // A discarded edit that did not leave never waits again (#838).
  if (!await leaveIfDiscarded(edit)) await amend(edit, { state: STATE.waiting, reason, lost: null, whole: null })
}

/**
 * Stops the edit the person discarded while it was being sent (#838), so it is never sent: it is marked refused as
 * `discarded`, which `discardEdit` reads, removes and reports as removed. Resolves whether it did.
 */
const leaveIfDiscarded = (edit) => transaction(['edits'], 'readwrite', async ({ edits }) => {
  const current = await answer(edits.get(edit.seq))
  if (!current?.discarded) return false
  await answer(edits.put({ ...current, state: STATE.refused, reason: DISCARDED_REASON }))
  return true
}).finally(announce)

/**
 * The change of an edit as it leaves: the Undo or Redo of a move already sent (`undoes`, #314) names no place
 * when it is made, so each element's new box is worked out here, from where its target was just aimed.
 */
function changeOf({ change, effect, target }) {
  if (change?.undoes === undefined || !target) return change
  const by = isShift(effect) ? () => { const [, , , , dx, dy] = effect; return [dx, dy] } : isShifts(effect, target) ? (at) => effect[at] : null
  if (!by) return change
  return {
    ...change,
    move: target.elements.map(({ left, top, right, bottom }, at) => {
      const [dx, dy] = by(at)
      return { left: left + dx, top: top + dy, right: right + dx, bottom: bottom + dy }
    }),
  }
}

/**
 * Backs up the note's copy, names that backup in the edit and marks it being sent, in one step. Resolves false,
 * changing nothing, when the edit no longer waits: an Undo took it off the queue meanwhile (#314).
 */
function startSending(edit) {
  return transaction(['notes', 'backups', 'edits', 'history'], 'readwrite', async (stores) => {
    const current = await answer(stores.edits.get(edit.seq))
    if (current?.state !== STATE.waiting) return false
    const note = await answer(stores.notes.get(edit.note))
    const backup = await backUp(stores, note)
    // An earlier send's reason and whole save (#878) say nothing about this one.
    await answer(stores.edits.put({ ...current, state: STATE.sending, backup, reason: null, whole: null }))
    return true
  }).finally(announce)
}

/**
 * The connection applied the edit: it leaves the queue, the note's list says it arrived with the time of each
 * step of its send, `steps` (`sync.js`'s STEPS, #530), its history keeps the backup that takes it back (#314),
 * and a note the connection can be asked for is marked `stale`, with what the edit did, until its new copy is
 * read (#992).
 */
const finish = (edit, route, steps) => transaction(['notes', 'edits', 'events', 'history'], 'readwrite', async (stores) => {
  const current = await answer(stores.edits.get(edit.seq))
  await answer(stores.edits.delete(edit.seq))
  await record(stores, { note: edit.note, route, kind: EVENTS.sent, steps })
  await historyApplied(stores, current ?? edit)
  const note = await answer(stores.notes.get(edit.note))
  // An insert stays drawn until the new copy is read (#264): it moves no element, so it re-aims no later edit.
  const inserted = insertOf(edit.change).insert
  const applied = edit.target && (edit.effect || inserted)
    ? { target: edit.target, effect: edit.effect ?? null, ...(inserted && { change: { insert: inserted } }) } : null
  if (typeof note?.where === 'string') await answer(stores.notes.put({ ...note, stale: true, applied }))
}).finally(announce)

/** Nobody can say whether the edit arrived: it stays in the list as unknown, never sent again by itself. */
const markUnknown = (edit, route) => transaction(['edits', 'events'], 'readwrite', async (stores) => {
  const current = await answer(stores.edits.get(edit.seq))
  if (!current) return
  await answer(stores.edits.put({ ...current, state: STATE.unknown, reason: 'unknown' }))
  await record(stores, { note: edit.note, route, kind: EVENTS.unknown, reason: 'unknown' })
}).finally(announce)

const sameBox = (one, other) => SIDES.every((side) => one[side] === other[side])
/** Whether two targets name one element: the same page, and a box they both hold. */
const share = (one, other) => Boolean(one && other) && one.page === other.page
  && one.elements.some((box) => other.elements.some((it) => sameBox(box, it)))

/**
 * Refuses an edit and, in the same step, each waiting edit of its note made after it on one of the same
 * elements, and so on down the queue (#893): that edit was made where the refused one would have put the
 * elements, so it is refused as REFUSED_BEFORE, never sent from a place they never reached. An edit of other
 * elements keeps waiting, and is aimed again when it is sent. The page draws them taken back (#314). `stale`
 * says part of the edit reached the note, whose copy is then read again.
 */
const refuse = (edit, route, reason, why, stale = false) => transaction(['notes', 'edits', 'events'], 'readwrite', async (stores) => {
  const { edits } = stores
  const current = await answer(edits.get(edit.seq))
  if (!current) return
  const note = stale && await answer(stores.notes.get(edit.note))
  if (typeof note?.where === 'string') await answer(stores.notes.put({ ...note, stale: true, applied: null }))
  await answer(edits.put({ ...current, state: STATE.refused, reason, ...(typeof why === 'string' && { why }) }))
  await record(stores, { note: edit.note, route, kind: EVENTS.refused, reason })
  const refused = [current.target]
  for (const later of await answer(edits.index('note').getAll(edit.note))) {
    if (later.seq <= edit.seq || later.state !== STATE.waiting || !refused.some((one) => share(one, later.target))) continue
    refused.push(later.target)
    await answer(edits.put({ ...later, state: STATE.refused, reason: REFUSED_BEFORE }))
    await record(stores, { note: edit.note, route, kind: EVENTS.refused, reason: REFUSED_BEFORE })
  }
}).finally(announce)

// MARK: Undo and Try Again (#314)

/** The edit of key `key` in the queue, with its place there, inside a transaction over `edits`. */
async function byKey(edits, key) {
  const seq = await answer(edits.index('key').getKey(key))
  return seq === undefined ? undefined : answer(edits.get(seq))
}

/** A refused edit and each one refused with it after it, as REFUSED_BEFORE, of the same note, in order. */
async function refusedWith(edits, current) {
  const own = await answer(edits.index('note').getAll(current.note))
  return own.filter((one) => one.seq === current.seq
    || (one.seq > current.seq && one.state === STATE.refused && one.reason === REFUSED_BEFORE))
}

/**
 * Takes the waiting edit `key` off the queue, so it is never sent: an Undo of an edit that has not left.
 * Resolves false, changing nothing, once it left or is gone.
 */
export const drop = (key) => transaction(['edits'], 'readwrite', async ({ edits }) => {
  const current = await byKey(edits, key)
  if (current?.state !== STATE.waiting) return false
  await answer(edits.delete(current.seq))
  return true
}).finally(announce)

/**
 * Try Again: the refused edit `key`, and each one refused with it, wait to be sent again, aimed again when they
 * leave. Resolves false when it is not refused. The page asks the background worker to send.
 */
export const retry = (key) => transaction(['edits'], 'readwrite', async ({ edits }) => {
  const current = await byKey(edits, key)
  if (current?.state !== STATE.refused) return false
  for (const { why, ...one } of await refusedWith(edits, current)) await answer(edits.put({ ...one, state: STATE.waiting, reason: null, whole: null }))
  return true
}).finally(announce)

/**
 * The person closed the message of the refused edit `key`: it and each one refused with it leave the queue.
 * A note that changed on the other side keeps its refused edit with its copy (#360). Resolves whether they left.
 */
export const discard = (key) => transaction(['edits'], 'readwrite', async ({ edits }) => {
  const current = await byKey(edits, key)
  if (current?.state !== STATE.refused || current.reason === REFUSED.changed) return false
  for (const { seq } of await refusedWith(edits, current)) await answer(edits.delete(seq))
  return true
}).finally(announce)

/** The reason of an edit that never left because the person discarded it while it was sent; `discardEdit` removes it at once. */
const DISCARDED_REASON = 'discarded'

/** How long `discardEdit` waits for a send, and how often it looks, in ms. */
const DISCARD_WAIT = 12_000
const DISCARD_PAUSE = 50

/** What `discardEdit` says: it never left, it is already there (Undo can take it back), or nobody can tell yet. */
export const DISCARDED = { removed: 'removed', sent: 'sent', unknown: 'unknown', pending: 'pending' }

/**
 * Discards the edit `key` (#838): one that waits or is refused leaves the queue and is DISCARDED.removed. One being
 * sent is marked, so it is never sent again, also after the browser stops the worker; this waits, up to `timeout`
 * ms, for the send to end and says what happened: DISCARDED.sent when it is already on the far side (the edit
 * left the queue applied), DISCARDED.removed when it never left, DISCARDED.unknown when nobody can tell, and
 * DISCARDED.pending when the send still runs at the end of the wait. An edit not in the queue is DISCARDED.sent.
 */
export async function discardEdit(key, timeout = DISCARD_WAIT, pause = DISCARD_PAUSE) {
  const end = Date.now() + timeout
  for (;;) {
    const found = await transaction(['edits'], 'readwrite', async ({ edits }) => {
      const current = await byKey(edits, key)
      if (!current) return DISCARDED.sent
      if (current.state === STATE.waiting || current.state === STATE.refused) {
        for (const { seq } of current.state === STATE.refused ? await refusedWith(edits, current) : [current]) await answer(edits.delete(seq))
        return DISCARDED.removed
      }
      if (current.state === STATE.unknown) return DISCARDED.unknown
      if (!current.discarded) await answer(edits.put({ ...current, discarded: true }))
      return DISCARDED.pending
    }).finally(announce)
    if (found !== DISCARDED.pending || Date.now() >= end) return found
    await new Promise((wake) => setTimeout(wake, pause))
  }
}

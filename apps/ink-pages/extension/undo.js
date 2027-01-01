// The page's side of #314: each edit drawn at once and sent in the background, a refused one taken back with its
// reason and Try Again, and Undo and Redo on waiting and on sent edits. The rules are the core's, asked through
// the open note's reader: a page is drawn with the edits ahead written in by the same writer as a copy (`ahead`),
// the order of Undo and Redo is `EditHistory` (`history`), and what each does is `UndoChoice` (`undoChoice`).
// The queue (`queue.js`) and the history (`history.js`) keep what they decide. `page.js` calls `followEdits`
// once, `follow` once it kept the open note, and its one door `edit` hands each new edit to `made`.
import { COPY, insertedBy } from './copy.js'
import { $ } from './dom.js'
import { destinations } from './destinations.js'
import { logFailure } from './log.js'
import { sayIn } from './helping.js'
import { pressedOf } from './keys.js'
import { entryOf, historyOf, keepHistory } from './history.js'
import { backupOf, backUpNote, keepBeside, noteOf, renewCopy } from './library.js'
import { aheadOf, discard, drop, editsAhead, INK_MOVED, INK_MOVED_KEPT, MISSING, PARTLY, REFUSED_BEFORE, retry, saveEdit, STATE, UNKNOWN_BASE, waitingEdits } from './queue.js'
import { REFUSED } from './connection.js'
import { replaceNote, sha256 } from './save.js'
import { shell } from './shell.js'
import { CHANNEL } from './sync.js'

/** What the writer leaves out of a page's drawing: an edit it does not make yet, or one with no effect. */
const NOT_DRAWN = new Set(['move', 'delete', 'change', 'insert'])
/** Refusals that the same edit, sent again, would meet again: their sentence says what to do instead. */
const FINAL = new Set([REFUSED.changed, REFUSED.gone, ...Object.values(MISSING), PARTLY, INK_MOVED, INK_MOVED_KEPT, UNKNOWN_BASE, 'no-element', 'page-out-of-range'])
/** What a step's queue change throws when its target left the queue meanwhile, so the choice is made again. */
const AGAIN = Symbol('again')

/**
 * The calls of `page.js`: `current()`, `redraw(pages)`, `remark(page, words, on)`, `show(page)`, `reopen(note)`,
 * `renewed(hash, words)` once the open note's reader holds another copy, and `moved()` once the edits ahead changed.
 */
let page = null
/** The open note as the page draws it: its worker, the hash of the copy it holds, and the edits ahead drawn. */
let known = null
/** The presses of Undo and Redo, one step after another: one pressed while a step runs waits for it (#965, rule 8). */
let steps = Promise.resolve()
/** The follows asked for, one after another, so none opens a copy while another draws. */
let following = Promise.resolve()

/** Starts following the queue for the page, with the calls of `page.js`. */
export function followEdits(calls) {
  page = calls
  new BroadcastChannel(CHANNEL).addEventListener('message', () => void follow())
  $('undo').addEventListener('click', () => void step(false))
  $('redo').addEventListener('click', () => void step(true))
  $('retry').textContent = COPY.retry
  $('retry').addEventListener('click', () => void tryAgain())
  $('refused-close').addEventListener('click', () => void closeRefused())
  addEventListener('keydown', keys)
  void showControls()
}

/**
 * Draws the open note as the queue now has it: the copy kept after a send, read again into its reader, and the
 * edits ahead over it; then the refusal and the controls. A copy marked `stale` is not read again yet, so the
 * page keeps showing the edit the connection applied (#992).
 */
export function follow() {
  following = following.then(followNow, followNow)
  return following
}

async function followNow() {
  const shown = page.current()
  if (!shown?.id) {
    hideRefused()
    return showControls()
  }
  const kept = await noteOf(shown.id).catch(() => null)
  if (!kept || shown !== page.current()) return
  if (known?.worker !== shown.worker) known = { worker: shown.worker, hash: shown.hash, ahead: null }
  if (!kept.stale && kept.hash !== known.hash) {
    const opened = await shown.worker.call('open', new File([kept.copy], shown.name))
    if (shown !== page.current()) return
    // A page added, taken out or turned (#341) is laid out again whole.
    if (!samePages(opened.pages, shown.pages)) return page.reopen(kept)
    known = { worker: shown.worker, hash: kept.hash, ahead: null }
    await page.renewed(kept.hash, opened.words)
    page.redraw(null)
  }
  if (await drawAhead(shown)) page.moved()
  if (!kept.stale) $('pages').dataset.copy = known.hash
  await showRefused(shown, kept)
  await showControls()
}

/** Whether two notes' pages have the same sizes, in the same order, so the page's sheets hold the other copy too. */
const samePages = (one, other) => one.length === other.length
  && one.every(({ width, height }, at) => width === other[at].width && height === other[at].height)

/**
 * Draws again the pages the edits ahead change, with `extra` after them, and names the pages they leave out. A
 * new edit is drawn over the edits ahead as last read, so it does not wait for the database (#314). Resolves
 * whether the edits drawn changed.
 */
async function drawAhead(shown, extra = []) {
  if (known?.worker !== shown.worker) return false
  const queued = extra.length > 0 && known.edits ? known.edits : await editsAhead(shown.id)
  if (extra.length === 0) known.edits = queued
  const edits = [...queued, ...extra]
  const ahead = JSON.stringify(edits)
  if (ahead === known.ahead) return false
  known.ahead = ahead
  const { pages, unwritten } = await shown.worker.call('ahead', edits)
  if (shown !== page.current()) return false
  page.redraw(pages)
  known.notDrawn = unwritten.filter(({ kind, page: on }) => NOT_DRAWN.has(kind) && on !== null)
  const left = new Set(known.notDrawn.map(({ page: on }) => on))
  for (const { page: on } of shown.pages) page.remark(on, COPY.notShownYet, left.has(on))
  return true
}

/**
 * The edits ahead the pages of `shown` do not draw yet, as the reader's `ahead` names them (#901): an export, drawn
 * as the pages are, names them before it starts.
 */
export const notDrawn = (shown) => (known?.worker === shown.worker ? known.notDrawn ?? [] : [])

/**
 * A new edit `key` through the page's one door: drawn before the background worker answers, recorded for Undo,
 * then kept by `keep`. It is recorded first, so the backup of its send finds its entry however fast the send
 * is; a refused keep takes it out of the history again and draws the page as it was.
 */
export async function made(edit, key, keep) {
  const shown = page.current()
  const ours = shown?.id === edit.note
  const drawing = ours && edit.target ? drawAhead(shown, [aheadOf(edit)]) : null
  try {
    if (ours) await record(shown, key, edit)
    try {
      return await keep()
    } catch (error) {
      if (ours) await forget(shown, key)
      throw error
    }
  } finally {
    await drawing?.catch(logFailure)
    void follow()
  }
}

/** Records the edit `key` as the newest one Undo takes back. */
async function record(shown, key, { target, effect, change, base }) {
  const kept = await historyOf(shown.id)
  const { state } = await shown.worker.call('history', { state: kept.state, action: 'record', key })
  const now = { key, target: target ?? null, effect: effect ?? null, change, base, backup: null }
  // An insert (#264) is named by what it adds: it moves no element, so it has no effect; one that also removes its
  // target is a Convert to Text (#342).
  const inserted = insertedBy(change)
  const entry = { now, prev: null, effect: effect ?? null, ...(inserted && { inserted }) }
  await keepHistory({ ...kept, state, entries: { ...kept.entries, [key]: entry } })
}

/**
 * Records a whole note the page replaced through save.js, the note turned of `turned` (#341) or with the new pages of
 * `backgrounds` (#340), as the newest edit Undo takes back: it has no effect and its key is in no queue, so the core's
 * choice is to put `backup`, the copy it replaced, back, as for a deletion. `base` is the hash of the copy it made.
 */
export async function replaced(shown, { backup, base, turned = false, backgrounds = false }) {
  const key = crypto.randomUUID()
  const kept = await historyOf(shown.id)
  const { state } = await shown.worker.call('history', { state: kept.state, action: 'record', key })
  const now = { key, target: null, effect: null, change: null, base, backup }
  await keepHistory({ ...kept, state, entries: { ...kept.entries, [key]: { now, prev: null, effect: null, turned, backgrounds } } })
}

/** Takes the edit `key`, never kept, out of the history, as a refused first send. */
async function forget(shown, key) {
  const kept = await historyOf(shown.id)
  const { state } = await shown.worker.call('history', { state: kept.state, action: 'refused', key, first: true })
  await keepHistory({ ...kept, state })
}

/**
 * The edit `key` left the queue because the person discarded it before it left (#838): a first send is forgotten, as a
 * refused one; the present edit of any other entry is marked dropped, so Undo never takes back what never happened.
 */
export async function discarded(key) {
  const shown = page?.current()
  if (!shown?.id) return
  const kept = await historyOf(shown.id)
  const found = Object.entries(kept.entries).find(([, one]) => one.now.key === key)
  if (!found) return
  const [first, entry] = found
  if (entry.prev === null) return forget(shown, first)
  await keepHistory({ ...kept, entries: { ...kept.entries, [first]: { ...entry, now: { ...entry.now, dropped: true } } } })
}

/** Whether Undo, as it is now, takes back the edit `key` of the open note: the one left on the far side (#838). */
export async function undoTakes(key) {
  const shown = page?.current()
  if (!shown?.id) return false
  const kept = await historyOf(shown.id)
  const look = await shown.worker.call('history', { state: kept.state, action: 'look' })
  return Boolean(look.undo) && kept.entries[look.undo]?.now.key === key
}

// MARK: Undo and Redo

/** Where the present edit of an entry stands, for the core's `UndoChoice`. */
async function stateOf(now) {
  if (now.restored) return 'applied'
  if (now.dropped) return 'dropped'
  const queued = (await waitingEdits()).find(({ key }) => key === now.key)
  if (!queued) return 'applied'
  return { [STATE.waiting]: 'waiting', [STATE.sending]: 'onItsWay' }[queued.state] ?? 'missed'
}

/** Undo, or with `redo` Redo: run after the step before it ends, so no press is dropped. */
function step(redo) {
  steps = steps.then(() => stepNow(redo))
  return steps
}

/** Undo, or with `redo` Redo, of the open note: what the core's history and choice say, kept, then said. */
async function stepNow(redo) {
  const shown = page.current()
  if (!shown?.id) return
  if ($('refused').dataset.step) hideRefused()
  const words = { step: COPY.step(redo) }
  try {
    for (let tries = 0; tries < 2; tries += 1) {
      const kept = await historyOf(shown.id)
      const look = await shown.worker.call('history', { state: kept.state, action: 'look' })
      const first = redo ? look.redo : look.undo
      const entry = first && kept.entries[first]
      if (!entry) return
      const choice = await shown.worker.call('undoChoice', await stateOf(entry.now), entry.now.effect)
      const taken = await take(shown, choice, entry.now, words)
      if (typeof taken === 'string') return stopped(shown, taken)
      const { now, keep } = taken
      const { state } = await shown.worker.call('history', { state: kept.state, action: redo ? 'redo' : 'undo' })
      // Kept before the queue has the new edit, as `made` does, so its send's backup finds its entry.
      await keepHistory({ ...kept, state, entries: { ...kept.entries, [first]: { ...entry, now, prev: entry.now } } })
      try {
        await keep?.()
      } catch (error) {
        await keepHistory(kept)
        if (error === AGAIN) continue
        throw error
      }
      const at = now.target ? await shown.worker.call('aim', now.target).catch(() => null) : null
      const on = Number.isInteger(at?.page) ? at.page : null
      const name = COPY.editName(entry.effect, entry.inserted, entry.turned, entry.backgrounds)
      $('undo-said').textContent = redo ? COPY.redone(name, on) : COPY.undone(name, on)
      if (on !== null) page.show(on)
      return
    }
  } catch (error) {
    logFailure(error)
    stopped(shown, COPY.undoFailed(words))
  } finally {
    void follow()
  }
}

/**
 * Does `choice` to `now`, the present edit of an entry, and resolves `{ now, keep }`: the entry's new present
 * edit, and the call that changes the queue once the history names it, which throws AGAIN when `now` left the
 * queue meanwhile. Resolves a sentence when nothing changed.
 */
async function take(shown, { choice, effect }, now, { step: named }) {
  const kept = await noteOf(shown.id)
  const words = { name: shown.name, route: kept.route, step: named }
  switch (choice) {
    case 'drop':
      return { now: { ...now, dropped: true }, keep: async () => { if (!await drop(now.key)) throw AGAIN } }
    case 'again': {
      const key = crypto.randomUUID()
      const edit = { note: shown.id, base: kept.hash, target: now.target, effect: now.effect, change: now.change }
      return { now: { ...now, key, base: kept.hash, dropped: false, backup: null }, keep: () => saveEdit(edit, key) }
    }
    case 'reverse': {
      const queued = (await waitingEdits()).find(({ key }) => key === now.key)
      // Made on the copy its target was made on, the undo goes after it, and the queue moves it to the copy the
      // target leaves; once that copy is kept, it is made there, on the elements where the target put them.
      let target = queued?.target ?? now.target
      let base = queued?.base ?? now.base
      if (!queued && base !== kept.hash) {
        const boxes = await shown.worker.call('placed', now.target, [{ target: now.target, effect: now.effect }])
        if (!boxes.every(Boolean)) return COPY.undoUnknown(words)
        target = { page: now.target.page, elements: boxes }
        base = kept.hash
      }
      const key = crypto.randomUUID()
      const change = { undoes: now.key }
      return { now: { key, target, effect, change, base, backup: null }, keep: () => saveEdit({ note: shown.id, base, target, effect, change }, key) }
    }
    case 'backup':
      return putBack(shown, kept, now, words)
    default:
      return COPY.undoUnknown(words)
  }
}

/**
 * Puts back the backup that takes `now` back, kept before its send, only on the note `now` left: the copy kept
 * now (#889). A note the other side changed since is not replaced: its copy is kept beside, and Undo still
 * offers the edit. A connection that cannot save a whole note says so.
 * shortcut: the note `now` left is the copy read again after its send, so a change made on the tablet in that
 * moment counts as the edit's (see `renew` in queue.js); a hash in the connection's answer would close it.
 */
async function putBack(shown, kept, now, words) {
  const destination = destinations[kept.route]
  if (!now.backup || !destination?.stage || typeof kept.where !== 'string') return COPY.undoNeedsBackup(words)
  if ((await waitingEdits()).some(({ note, state }) => note === shown.id && state !== STATE.refused)) return COPY.undoWaits(words)
  // The copy the edit left is not read again yet: replacing by the hash of the one before would look like a change there.
  if (kept.stale) return COPY.undoWaits(words)
  const backup = await backupOf(now.backup)
  const bytes = new Uint8Array(await backup.copy.arrayBuffer())
  let undoneBy = null
  let result
  try {
    result = await replaceNote(destination, {
      note: kept.where, before: kept.hash, bytes, backUp: async () => { undoneBy = await backUpNote(shown.id) },
    })
  } catch (error) {
    return COPY.editFailure({ reason: error.kind ?? 'notSent' }, words)
  }
  if (result === 'changed') {
    const theirs = await destination.read(kept.where).catch(() => null)
    // shortcut: the other copy is kept with no words for Find; the queue's own copy reads them in the worker.
    if (theirs) await keepBeside(shown.id, { copy: new Blob([theirs.bytes]), hash: await sha256(theirs.bytes), words: [] })
    return COPY.editFailure({ reason: REFUSED.changed }, words)
  }
  // The backup is the note now: the reader opens it, which gives its words, and the library keeps it.
  const opened = await shown.worker.call('open', new File([bytes], shown.name))
  await renewCopy(shown.id, { from: kept.hash, copy: new Blob([bytes]), hash: opened.hash, words: opened.words })
  // A backup of another page size, a page turned back (#341), is laid out again whole once the step ends (`follow`).
  if (samePages(opened.pages, shown.pages)) {
    known = { worker: shown.worker, hash: opened.hash, ahead: null }
    await page.renewed(opened.hash, opened.words)
    page.redraw(null)
  }
  return { now: { key: null, restored: true, target: now.target, effect: null, change: null, base: opened.hash, backup: undoneBy } }
}

/** Undo and Redo show what they would take, and are named for a screen reader; with nothing, they say so. */
async function showControls() {
  const shown = page?.current()
  let look = { undo: null, redo: null }
  let kept = null
  if (shown?.id) {
    kept = await historyOf(shown.id).catch(() => null)
    if (kept) look = await shown.worker.call('history', { state: kept.state, action: 'look' }).catch(() => look)
  }
  if (shown !== page?.current()) return
  for (const [id, key, words] of [['undo', look.undo, COPY.undo], ['redo', look.redo, COPY.redo]]) {
    const entry = key && kept?.entries[key]
    const label = words(entry ? COPY.editName(entry.effect, entry.inserted, entry.turned, entry.backgrounds) : null)
    $(id).setAttribute('aria-disabled', String(!entry))
    $(id).setAttribute('aria-label', label)
    $(id).title = label
  }
}

/** The platform's keys: Control or Command with Z, with Shift for Redo, and Control with Y; never in a field. */
function keys(event) {
  const name = pressedOf(event, ['undo', 'redo'])
  if (!name) return
  if (document.body.dataset.view !== 'reading' || document.querySelector('dialog[open]')) return
  // A field undoes its own typing.
  if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return
  event.preventDefault()
  void step(name === 'redo')
}

// MARK: Refusals

/**
 * Shows the newest refusal of the open note with its sentence, and Try Again when sending the same edit may
 * pass; and takes each refused edit out of the history as the core says: a first send is forgotten, an Undo or a
 * Redo is offered again.
 */
async function showRefused(shown, kept) {
  const refused = (await waitingEdits()).filter(({ note, state }) => note === shown.id && state === STATE.refused)
  await settle(shown, refused)
  // Why a step of this note changed nothing stays until it is read and closed; the refusal shows then.
  if ($('refused').dataset.step === shown.id) return
  const last = refused.findLast(({ reason }) => reason !== REFUSED_BEFORE) ?? refused.at(-1)
  if (!last) {
    if (!$('refused').hidden) hideRefused()
    return
  }
  if ($('refused').dataset.key === last.key && !$('refused').hidden) return
  const retried = !FINAL.has(last.reason) && !FINAL.has(last.why) && last.change?.undoes === undefined
  notify(COPY.editFailure(last, { name: shown.name, route: kept.route }), last.key, retried)
}

/** Takes each refused edit out of the history of `shown`, once: its entry then names another edit. */
async function settle(shown, refused) {
  let kept = await historyOf(shown.id)
  for (const { key } of refused) {
    const found = entryOf(kept, key)
    if (!found) continue
    const [first, entry] = found
    const { state } = await shown.worker.call('history', { state: kept.state, action: 'refused', key: first, first: first === key })
    const now = entry.prev ?? entry.now
    kept = { ...kept, state, entries: { ...kept.entries, [first]: { ...entry, now: { ...now, refused: key }, prev: null } } }
    await keepHistory(kept)
  }
}

/** Shows `sentence` in the notice over the pages, with Try Again for the refused edit `key` when `retried`. */
function notify(sentence, key = '', retried = false) {
  $('refused').dataset.key = key
  $('refused').dataset.step = ''
  $('retry').hidden = !retried
  $('refused').hidden = false
  sayIn($('refused-notice'), sentence)
}

/** Says why Undo or Redo changed nothing, while the note `shown` it was asked for is still open. */
function stopped(shown, sentence) {
  if (page.current()?.id !== shown.id) return
  notify(sentence)
  $('refused').dataset.step = shown.id
}

function hideRefused() {
  $('refused').hidden = true
  $('refused').dataset.key = ''
  $('refused').dataset.step = ''
  sayIn($('refused-notice'), '')
}

/** Try Again: the refused edit waits to be sent again, and Undo takes it back once more. */
async function tryAgain() {
  const shown = page.current()
  const { key } = $('refused').dataset
  if (!shown?.id || !key) return
  const edit = (await waitingEdits()).find((one) => one.key === key)
  hideRefused()
  $('pages').focus()
  if (edit) await record(shown, key, edit)
  if (edit && await retry(key)) void shell.send()
  void follow()
}

/** Closes the notice; a refused edit leaves the queue with it, but for a note kept in two copies (#360). */
async function closeRefused() {
  const { key } = $('refused').dataset
  hideRefused()
  if (key) await discard(key)
  $('pages').focus()
  void follow()
}

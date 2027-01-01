// The library (#971): the notes kept in the extension's own storage, their words for the search, and
// their whole-note backups (#890). The page and the background worker use it alike, over store.js.
import { freeable, LIMITS, LOW_SPACE, toRemove } from './backups.js'
import { REFUSED, SIGNED_OUT } from './connection.js'
import { forgetHistory, heldIn } from './history.js'
import { answer, transaction } from './store.js'
import { Index } from './search.js'
import { downloadedAll } from './sync.js'
import { zip } from './zip.js'

/** Where a note came from, the connection its edits go back through (#360). Only files today. */
export const COMPUTER = 'computer'
/** The states of a waiting edit whose backup stays held. */
const IN_QUEUE = new Set(['waiting', 'sending', 'unknown', 'refused'])
/**
 * Whether an edit still waits to reach its note (#314): a refused one will not, so it counts nowhere as
 * waiting; it stays only for its message and Try Again.
 */
const waits = ({ state }) => state !== 'refused'

const failure = (kind) => Object.assign(new Error(`the library refused: ${kind}`), { kind })
/** The errors of a write that found no space: a full quota, then a full disk (measured in Brave 159). */
const FULL = ['QuotaExceededError', 'DataError']

/**
 * Keeps an opened note: its bytes as `copy`, a Blob, with their SHA-256 and the reader's words, and
 * `where`, its address at the connection of `route`, for a note read through one. The same bytes kept
 * before are the same note, which is only marked opened. Resolves the note's id; rejects `full` when there
 * is no space left for it.
 */
export function keepNote({ name, copy, hash, words, route = COMPUTER, where }, now = Date.now()) {
  return transaction(['notes', 'words'], 'readwrite', async ({ notes, words: pages }) => {
    const same = await answer(notes.index('hash').get(hash))
    if (same) {
      await answer(notes.put({ ...same, opened: now }))
      return same.id
    }
    const id = crypto.randomUUID()
    await answer(notes.add({ id, name, size: copy.size, hash, route, ...(typeof where === 'string' && { where }), kept: now, opened: now, copy }))
    await answer(pages.put({ id, pages: words }))
    return id
  }).catch((error) => {
    throw FULL.includes(error?.name) ? Object.assign(failure('full'), { cause: error }) : error
  })
}

/**
 * Keeps the other side's copy of a note that changed on both sides (#360), whole, as a note of its own
 * beside it, with the same name, route and address: never merged into the edited one, which keeps its
 * copy and its edits. Each names the other in `conflict`: `{ with, side }`, `edited` or `place`.
 * Resolves the other copy's id, or null when the other side has this note's own bytes.
 */
export function keepBeside(id, { copy, hash, words }, now = Date.now()) {
  return transaction(['notes', 'words'], 'readwrite', async ({ notes, words: pages }) => {
    const note = await answer(notes.get(id))
    if (!note) throw failure('gone')
    if (note.conflict) return note.conflict.with
    const same = await answer(notes.index('hash').get(hash))
    if (same?.id === id) return null
    const other = same ?? { id: crypto.randomUUID(), name: note.name, size: copy.size, hash, route: note.route,
      ...(note.where && { where: note.where }), kept: now, opened: now, copy }
    if (!same) await answer(pages.put({ id: other.id, pages: words }))
    await answer(notes.put({ ...other, conflict: { with: id, side: 'place' } }))
    await answer(notes.put({ ...note, conflict: { with: other.id, side: 'edited' } }))
    return other.id
  })
}

/**
 * Makes the connection's copy of a note the kept one after it applied an edit (#992): its bytes, hash
 * and words, and `stale` taken away. Each waiting edit of the note made on the copy before, as its `base`, is
 * then made on the new one: only the applied edit lies between them, and `targets`, by key, is where the applied
 * edit put each one's elements on the new copy (#314); so does each edit of its history that an Undo took off the queue,
 * which Redo makes again. Resolves false and changes nothing
 * when the kept copy is no longer that copy before, as another change made it something else meanwhile, or when
 * an edit of elements was kept after `targets` was worked out: the next round takes it in.
 */
export function renewCopy(id, { from, copy, hash, words, targets = {} }) {
  return transaction(['notes', 'words', 'edits', 'history'], 'readwrite', async ({ notes, words: pages, edits, history }) => {
    const note = await answer(notes.get(id))
    if (!note) throw failure('gone')
    if (note.hash !== from) return false
    const own = (await answer(edits.index('note').getAll(id))).filter(({ base }) => base === from)
    const { stale, applied, ...rest } = note
    if (applied && own.some(({ key, target }) => target && !Object.hasOwn(targets, key))) return false
    // `renewedFrom` is each copy a renewal replaced, newest last: an edit of elements made on one of them is not kept,
    // and one with no target is made on the copy kept then (`keep` of queue.js). A note kept before held one copy
    // there, not a list.
    // shortcut: the newest as many as a note keeps backups; a page holds a copy far older only when it stopped following.
    const renewedFrom = [...[rest.renewedFrom ?? []].flat(), from].slice(-LIMITS.perNote)
    await answer(notes.put({ ...rest, copy, hash, size: copy.size, renewedFrom }))
    await answer(pages.put({ id, pages: words }))
    for (const edit of own) await answer(edits.put({ ...edit, base: hash, ...(targets[edit.key] && { target: targets[edit.key] }) }))
    // An edit that an Undo took off the queue is made again by Redo on the copy then held, so its target moves too.
    const record = await answer(history.get(id))
    const moved = (edit) => edit?.dropped && edit.base === from
    if (record && Object.values(record.entries).some(({ now }) => moved(now))) {
      const entries = Object.fromEntries(Object.entries(record.entries).map(([key, entry]) => [key, !moved(entry.now) ? entry
        : { ...entry, now: { ...entry.now, base: hash, target: targets[entry.now.key] ?? entry.now.target } }]))
      await answer(history.put({ ...record, entries }))
    }
    return true
  })
}

/**
 * Every kept note, the last opened first, with its star, its counts of backups and waiting edits, and
 * `signIn`, true while one of its edits waits for its connection's session (#360), and `notDownloaded`, true
 * for a note only on this computer while an edit is in no downloaded copy (#683); no bytes are read.
 */
export function listNotes() {
  return transaction(['notes', 'backups', 'edits'], 'readonly', async ({ notes, backups, edits }) => {
    const [all, saved, queued] = await Promise.all([notes, backups, edits].map((store) => answer(store.getAll())))
    const waiting = queued.filter(waits)
    const count = (records, id) => records.filter(({ note }) => note === id).length
    return all.map(({ copy, ...note }) => ({
      ...note, starred: note.starred === true, backups: count(saved, note.id), edits: count(waiting, note.id),
      signIn: waiting.some(({ note: of, reason }) => of === note.id && reason === SIGNED_OUT),
      // A note only on this computer has its edits in a file once Download a Copy held them all (#683).
      notDownloaded: note.route === COMPUTER && count(waiting, note.id) > 0
        && !downloadedAll(waiting.filter(({ note: of }) => of === note.id).map(({ key }) => key), note.downloaded),
    }))
      .sort((one, other) => other.opened - one.opened)
  })
}

/**
 * Keeps on a note's record `keys`, the edits that the copy Download a Copy just gave held (#683): a field of its
 * record, so no store changes. The library and the status line then read the note as downloaded until an edit
 * is made or taken back.
 */
export function markDownloaded(id, keys) {
  return transaction(['notes'], 'readwrite', async ({ notes }) => {
    const note = await answer(notes.get(id))
    if (!note) throw failure('gone')
    await answer(notes.put({ ...note, downloaded: [...keys] }))
  })
}

/**
 * Keeps on each note's record what an export as `form` held of it (#914), `notes` as `{ id, content }`: a field of its
 * record, so no store changes. A note removed meanwhile has nothing to keep.
 */
export function markExported(exported, form) {
  return transaction(['notes'], 'readwrite', async ({ notes }) => {
    for (const { id, content } of exported) {
      const note = await answer(notes.get(id))
      if (note) await answer(notes.put({ ...note, exported: { ...note.exported, [form]: content } }))
    }
  })
}

/** Stars a kept note, or takes its star away (#333): a field of its record, so no store changes. */
export function starNote(id, starred) {
  return transaction(['notes'], 'readwrite', async ({ notes }) => {
    const note = await answer(notes.get(id))
    if (!note) throw failure('gone')
    await answer(notes.put({ ...note, starred: starred === true }))
  })
}

/** A kept note's record, its copy a Blob. */
export async function noteOf(id) {
  const note = await transaction(['notes'], 'readonly', ({ notes }) => answer(notes.get(id)))
  if (!note) throw failure('gone')
  return note
}

/**
 * Removes a note, its words, its backups and its history. Refused while it has edits waiting, which would be
 * lost; its refused edits go with it.
 */
export function removeNote(id) {
  return transaction(['notes', 'words', 'backups', 'edits', 'events', 'history'], 'readwrite', async (stores) => {
    if ((await answer(stores.edits.index('note').getAll(id))).some(waits)) throw failure('waiting')
    await removeIn(stores, id)
  })
}

/** Inside a transaction over the stores of `removeNote`: removes the note `id` with its words, edits, backups, events and history. */
async function removeIn(stores, id) {
  const { notes, words, backups, edits, events } = stores
  for (const { seq } of await answer(edits.index('note').getAll(id))) await answer(edits.delete(seq))
  await forgetHistory(stores, id)
  for (const key of await answer(backups.index('note').getAllKeys(id))) await answer(backups.delete(key))
  for (const key of await answer(events.index('note').getAllKeys(id))) await answer(events.delete(key))
  // The other copy of a note changed on both sides (#360) is a note of its own again, with no «Two copies».
  const { conflict } = (await answer(notes.get(id))) ?? {}
  const other = conflict && await answer(notes.get(conflict.with))
  if (other?.conflict?.with === id) {
    delete other.conflict
    await answer(notes.put(other))
  }
  await answer(words.delete(id))
  await answer(notes.delete(id))
}

/**
 * What stops a choice of the comparison of two copies (#1054), from every edit of the library: `sending` for an edit on its
 * way, `doubt` for one the connection did not answer, and `waiting` for an edit of the other side's copy that a choice
 * which drops or replaces that copy would lose; else null. `choice` is `yours`, `theirs`, `page` (Add as New Page) or `both`.
 * Keep Both only moves your copy, so only its edits count; `theirs` keeps your edits as a version.
 */
export function settleBlock(choice, { edited, place }, edits) {
  const states = edits.filter(({ note }) => note === edited || (choice !== 'both' && note === place)).map(({ state }) => state)
  if (states.includes('sending')) return 'sending'
  if (states.includes('unknown')) return 'doubt'
  if ((choice === 'yours' || choice === 'page') && edits.some((edit) => edit.note === place && waits(edit))) return 'waiting'
  return null
}

/** Reads the edits once and rejects with the failure `settleBlock` names, before a choice sends anything. */
export function checkSettle(choice, edited, place) {
  return transaction(['edits'], 'readonly', async ({ edits }) => {
    const blocked = settleBlock(choice, { edited, place }, await answer(edits.getAll()))
    if (blocked) throw failure(blocked)
  })
}

/** The two copies of a note changed on both sides (#909), `{ edited, place }`, from the id of either; rejects `gone` once they are one note again. */
export function copiesOf(id) {
  return transaction(['notes'], 'readonly', async ({ notes }) => {
    const note = await answer(notes.get(id))
    const other = note?.conflict && await answer(notes.get(note.conflict.with))
    if (!other || other.conflict?.with !== id) throw failure('gone')
    return note.conflict.side === 'edited' ? { edited: note, place: other } : { edited: other, place: note }
  })
}

/** The edits of `id` refused because its note changed on the other side wait to be sent again, aimed again when they leave. */
async function sendAgain(edits, id) {
  for (const edit of await answer(edits.index('note').getAll(id))) {
    if (edit.state === 'refused' && edit.reason === REFUSED.changed) await answer(edits.put({ ...edit, state: 'waiting', reason: null, whole: null }))
  }
}

/**
 * Keep This Copy (#909): of the two copies of a note changed on both sides, `keep` stays the note and `drop` leaves
 * the library with its edits, kept as a version of `keep`, so Versions… can bring it back: `version`, `{ copy, hash }`,
 * the bytes it is kept as (its copy with its edits written in), else its own copy. `written`, `{ copy, hash, words, keys }`,
 * is the new copy of `keep` with its edits of `keys` written in, which then leave the queue and its history; the caller
 * made it the note at its connection. Only while both still name each other, else it rejects `gone`; an edit of either on
 * its way rejects `sending`.
 */
export function keepOneCopy(keep, drop, { version = null, written = null } = {}, now = Date.now()) {
  return transaction(['notes', 'words', 'backups', 'edits', 'events', 'history'], 'readwrite', async (stores) => {
    const [kept, dropped] = await Promise.all([keep, drop].map((id) => answer(stores.notes.get(id))))
    if (kept?.conflict?.with !== drop || dropped?.conflict?.with !== keep) throw failure('gone')
    const edits = await answer(stores.edits.getAll())
    const blocked = written ? settleBlock('yours', { edited: keep, place: drop }, edits) : settleBlock('theirs', { edited: drop, place: keep }, edits)
    if (blocked) throw failure(blocked)
    await removeIn(stores, drop)
    // `removeIn` took the mark of two copies off `keep`.
    let note = await answer(stores.notes.get(keep))
    if (written) {
      const held = new Set(written.keys)
      for (const { seq } of edits.filter((one) => one.note === keep && held.has(one.key))) await answer(stores.edits.delete(seq))
      await forgetHistory(stores, keep)
      note = { ...note, copy: written.copy, hash: written.hash, size: written.copy.size }
      await answer(stores.notes.put(note))
      await answer(stores.words.put({ id: keep, pages: written.words }))
    }
    await backUp(stores, { ...note, ...(version ?? { hash: dropped.hash, copy: dropped.copy }) }, new Set(), now)
  })
}

/**
 * Keep Both (#909): the two copies of a note changed on both sides are two notes again. The other side's copy stays
 * the note at its connection; the edited one becomes a note of this computer named `name`, whose edits, those refused
 * as `changed` too, then wait for Download a Copy. Rejects `gone` once they no longer name each other.
 */
export function keepBothCopies(edited, place, name) {
  return transaction(['notes', 'edits'], 'readwrite', async ({ notes, edits }) => {
    const [mine, theirs] = await Promise.all([edited, place].map((id) => answer(notes.get(id))))
    if (mine?.conflict?.with !== place || theirs?.conflict?.with !== edited) throw failure('gone')
    const blocked = settleBlock('both', { edited, place }, await answer(edits.getAll()))
    if (blocked) throw failure(blocked)
    // Only a note of a connection has an address there, a copy to read again, and the copies a renewal replaced.
    for (const part of ['conflict', 'where', 'stale', 'renewedFrom']) delete mine[part]
    delete theirs.conflict
    await answer(notes.put({ ...mine, name, route: COMPUTER }))
    await answer(notes.put(theirs))
    await sendAgain(edits, edited)
  })
}

/**
 * Inside a transaction over `notes`, `backups`, `edits` and `history`: backs up `note`'s copy unless its newest
 * backup has the same bytes, then removes what the limits of #890 choose, never a backup in `held`, one a
 * waiting edit names, or one a history names for an Undo (#314). Resolves the id of the backup that holds the copy.
 */
export async function backUp({ backups, edits, history }, note, held = new Set(), now = Date.now()) {
  const own = await answer(backups.index('note').getAll(note.id))
  const newest = own.sort((one, other) => other.made - one.made)[0]
  let id = newest?.hash === note.hash ? newest.id : null
  if (!id) {
    id = crypto.randomUUID()
    await answer(backups.add({ id, note: note.id, name: note.name, hash: note.hash, size: note.copy.size, made: now, copy: note.copy }))
  }
  const waiting = (await answer(edits.getAll())).filter(({ state }) => IN_QUEUE.has(state)).map(({ backup }) => backup)
  const all = (await answer(backups.getAll())).map(({ id: one, note: of, made, size }) => ({ id: one, note: of, made, size }))
  const undoing = await heldIn({ history })
  for (const leaving of toRemove(all, new Set([...held, ...waiting, ...undoing, id]))) await answer(backups.delete(leaving))
  return id
}

/** Backs up a kept note's copy now; `held` are other backups that must stay. Resolves the backup's id. */
export function backUpNote(id, held = new Set(), now = Date.now()) {
  return transaction(['notes', 'backups', 'edits', 'history'], 'readwrite', async (stores) => {
    const note = await answer(stores.notes.get(id))
    if (!note) throw failure('gone')
    return backUp(stores, note, held, now)
  })
}

/** One backup with its bytes, as `copy`, a Blob; rejects `gone` when it is not kept (#314). */
export function backupOf(id) {
  return transaction(['backups'], 'readonly', async ({ backups }) => {
    const backup = await answer(backups.get(id))
    if (!backup) throw failure('gone')
    return backup
  })
}

/** A note's backups, the newest first, with no bytes read. */
export function backupsOf(id) {
  return transaction(['backups'], 'readonly', async ({ backups }) =>
    (await answer(backups.index('note').getAll(id))).map(({ copy, ...backup }) => backup)
      .sort((one, other) => other.made - one.made))
}

/**
 * Makes a backup's bytes the note's copy again. The copy it replaces is backed up first, and the chosen
 * backup is held while the limits apply, so this revert never removes the version it restores (#890).
 */
export function revert(id, backupId, now = Date.now()) {
  return transaction(['notes', 'backups', 'edits', 'history'], 'readwrite', async (stores) => {
    const [note, chosen] = await Promise.all([answer(stores.notes.get(id)), answer(stores.backups.get(backupId))])
    if (!note || chosen?.note !== id) throw failure('gone')
    if ((await answer(stores.edits.index('note').getAll(id))).some(waits)) throw failure('waiting')
    await backUp(stores, note, new Set([backupId]), now)
    await answer(stores.notes.put({ ...note, copy: chosen.copy, hash: chosen.hash, size: chosen.size }))
  })
}

/**
 * Makes `copy`, a version of the note `id`, its kept copy (#515), only while it still holds the one of hash `from`,
 * which the caller backed up, else it resolves false; its history of edits goes, as Undo would take them back from another copy.
 */
export function revertTo(id, { from, copy, hash, words }) {
  return transaction(['notes', 'words', 'history'], 'readwrite', async (stores) => {
    const note = await answer(stores.notes.get(id))
    if (!note) throw failure('gone')
    if (note.hash !== from) return false
    await answer(stores.notes.put({ ...note, copy, hash, size: copy.size }))
    await answer(stores.words.put({ id, pages: words }))
    await forgetHistory(stores, id)
    return true
  })
}

/** Says on the backup `id` that it was kept as the version of the time `made` was brought back (#515). */
export function broughtBack(id, made) {
  return transaction(['backups'], 'readwrite', async ({ backups }) => {
    const backup = await answer(backups.get(id))
    if (backup) await answer(backups.put({ ...backup, before: made }))
  })
}

/** Keeps the page, from 0, and the zoom a note is read at, for its next opening (#515): a field of its record. */
export function keepPlace(id, place) {
  return transaction(['notes'], 'readwrite', async ({ notes }) => {
    const note = await answer(notes.get(id))
    if (note) await answer(notes.put({ ...note, place }))
  })
}

/** Where the note of these bytes was read last, else the note of this address at its connection, or null (#515). */
export function placeOf({ hash, route, where }) {
  return transaction(['notes'], 'readonly', async ({ notes }) => {
    const same = await answer(notes.index('hash').get(hash))
    if (same?.place || typeof where !== 'string') return same?.place ?? null
    const there = (await answer(notes.getAll())).filter((note) => note.route === route && note.where === where && note.place)
    return there.sort((one, other) => other.opened - one.opened)[0]?.place ?? null
  })
}

/** What the library holds, its notes' and backups' bytes, and what Brave counts for the whole extension, in bytes. */
export async function space() {
  const counts = await transaction(['notes', 'backups', 'edits'], 'readonly', async ({ notes, backups, edits }) => {
    // Each record's `size`: its copy, a Blob, is not read.
    const [kept, saved] = await Promise.all([notes, backups].map((store) => answer(store.getAll())))
    const bytes = (records) => records.reduce((sum, { size }) => sum + size, 0)
    const waiting = (await answer(edits.getAll())).filter(waits).length
    return { notes: kept.length, backups: saved.length, edits: waiting, notesBytes: bytes(kept), backupsBytes: bytes(saved) }
  })
  const { usage = null, quota = null } = await navigator.storage.estimate()
  return { ...counts, usage, quota }
}

/** Inside a transaction over `backups`, `edits` and `history`: the backups no waiting edit and no Undo needs, but each note's newest (#523). */
async function spare({ backups, edits, history }) {
  const waiting = (await answer(edits.getAll())).filter(({ state }) => IN_QUEUE.has(state)).map(({ backup }) => backup)
  return freeable(await answer(backups.getAll()), new Set([...waiting, ...await heldIn({ history })]))
}

/** What Free Space would remove (#523), `{ count, bytes }` of backups; the pictures of first pages go too, and come again. */
export const spareSpace = () => transaction(['backups', 'edits', 'history'], 'readonly', async (stores) => {
  const leaving = await spare(stores)
  return { count: leaving.length, bytes: leaving.reduce((sum, { size }) => sum + size, 0) }
})

/** Removes what `spareSpace` counted, chosen again in this one transaction: an edit made meanwhile keeps its backup. */
export const freeBackups = () => transaction(['backups', 'edits', 'history'], 'readwrite', async (stores) => {
  const leaving = await spare(stores)
  for (const { id } of leaving) await answer(stores.backups.delete(id))
  return { count: leaving.length, bytes: leaving.reduce((sum, { size }) => sum + size, 0) }
})

/** The bytes left for Ink Pages when they are few (#523), so the person hears it before a save fails; null otherwise, or unknown. */
export async function lowSpace() {
  const { usage = null, quota = null } = await navigator.storage.estimate()
  const left = usage === null || quota === null ? null : Math.max(quota - usage, 0)
  return left !== null && left < LOW_SPACE ? left : null
}

/** The most characters of a note's name in a folder name, well under every system's 255 bytes. */
const MOST_NAME = 96
/** A file name with no character a computer's folders refuse. */
const fileName = (name) => name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/gu, '_').replace(/^\.+/u, '_').slice(0, MOST_NAME)
/** `2026-12-23 09-11-05.123`, in UTC: to the millisecond, so two backups of one second keep two names. */
const stamp = (made) => new Date(made).toISOString().replace('T', ' ').replace('Z', '').replaceAll(':', '-')

/** Every backup as one ZIP: a folder for each note, by its name and the start of its id, a file for each time. */
export async function backupsZip() {
  const saved = await transaction(['backups'], 'readonly', ({ backups }) => answer(backups.getAll()))
  const entries = saved.sort((one, other) => one.made - other.made).map(({ note, name, made, copy }) => ({
    name: `${fileName(name.replace(/\.note$/iu, ''))} (${note.slice(0, 8)})/${stamp(made)}.note`,
    file: copy,
    date: new Date(made),
  }))
  return { count: entries.length, file: await zip(entries) }
}

/** The search over every kept note's words, loaded once, the note opened last first; a note with no words kept is unread (#519). */
export function loadIndex() {
  return transaction(['notes', 'words'], 'readonly', async ({ notes, words }) => {
    const [kept, pages] = await Promise.all([answer(notes.getAll()), answer(words.getAll())])
    const read = new Map(pages.map(({ id, pages: lines }) => [id, lines]))
    return new Index(kept.sort((one, other) => other.opened - one.opened)
      .map(({ id, name }) => ({ id, name, pages: read.get(id) ?? null })))
  })
}

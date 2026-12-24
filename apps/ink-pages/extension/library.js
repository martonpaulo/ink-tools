// The library (#971): the notes kept in the extension's own storage, their words for the search, and
// their whole-note backups (#890). The page and the background worker use it alike, over store.js.
import { toRemove } from './backups.js'
import { SIGNED_OUT } from './connection.js'
import { answer, transaction } from './store.js'
import { Index } from './search.js'
import { zip } from './zip.js'

/** Where a note came from, the connection its edits go back through (#360). Only files today. */
export const COMPUTER = 'computer'
/** The states of a waiting edit whose backup stays held. */
const IN_QUEUE = new Set(['waiting', 'sending', 'unknown', 'refused'])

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
 * then made on the new one: only the applied edit lies between them. Resolves false and changes nothing
 * when the kept copy is no longer that copy before, as another change made it something else meanwhile.
 */
export function renewCopy(id, { from, copy, hash, words }) {
  return transaction(['notes', 'words', 'edits'], 'readwrite', async ({ notes, words: pages, edits }) => {
    const note = await answer(notes.get(id))
    if (!note) throw failure('gone')
    if (note.hash !== from) return false
    const { stale, ...rest } = note
    await answer(notes.put({ ...rest, copy, hash, size: copy.size }))
    await answer(pages.put({ id, pages: words }))
    for (const edit of await answer(edits.index('note').getAll(id))) {
      if (edit.base === from) await answer(edits.put({ ...edit, base: hash }))
    }
    return true
  })
}

/**
 * Every kept note, the last opened first, with its star, its counts of backups and waiting edits, and
 * `signIn`, true while one of its edits waits for its connection's session (#360); no bytes are read.
 */
export function listNotes() {
  return transaction(['notes', 'backups', 'edits'], 'readonly', async ({ notes, backups, edits }) => {
    const [all, saved, waiting] = await Promise.all([notes, backups, edits].map((store) => answer(store.getAll())))
    const count = (records, id) => records.filter(({ note }) => note === id).length
    return all.map(({ copy, ...note }) => ({
      ...note, starred: note.starred === true, backups: count(saved, note.id), edits: count(waiting, note.id),
      signIn: waiting.some(({ note: of, reason }) => of === note.id && reason === SIGNED_OUT),
    }))
      .sort((one, other) => other.opened - one.opened)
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

/** Removes a note, its words and its backups. Refused while it has edits waiting, which would be lost. */
export function removeNote(id) {
  return transaction(['notes', 'words', 'backups', 'edits', 'events'], 'readwrite', async ({ notes, words, backups, edits, events }) => {
    if (await answer(edits.index('note').count(id)) > 0) throw failure('waiting')
    for (const key of await answer(backups.index('note').getAllKeys(id))) await answer(backups.delete(key))
    for (const key of await answer(events.index('note').getAllKeys(id))) await answer(events.delete(key))
    await answer(words.delete(id))
    await answer(notes.delete(id))
  })
}

/**
 * Inside a transaction over `notes`, `backups` and `edits`: backs up `note`'s copy unless its newest
 * backup has the same bytes, then removes what the limits of #890 choose, never a backup in `held` or
 * one a waiting edit names. Resolves the id of the backup that holds the copy.
 */
export async function backUp({ backups, edits }, note, held = new Set(), now = Date.now()) {
  const own = await answer(backups.index('note').getAll(note.id))
  const newest = own.sort((one, other) => other.made - one.made)[0]
  let id = newest?.hash === note.hash ? newest.id : null
  if (!id) {
    id = crypto.randomUUID()
    await answer(backups.add({ id, note: note.id, name: note.name, hash: note.hash, size: note.copy.size, made: now, copy: note.copy }))
  }
  const waiting = (await answer(edits.getAll())).filter(({ state }) => IN_QUEUE.has(state)).map(({ backup }) => backup)
  const all = (await answer(backups.getAll())).map(({ id: one, note: of, made, size }) => ({ id: one, note: of, made, size }))
  for (const leaving of toRemove(all, new Set([...held, ...waiting, id]))) await answer(backups.delete(leaving))
  return id
}

/** Backs up a kept note's copy now; `held` are backups an open history still names. */
export function backUpNote(id, held = new Set(), now = Date.now()) {
  return transaction(['notes', 'backups', 'edits'], 'readwrite', async (stores) => {
    const note = await answer(stores.notes.get(id))
    if (!note) throw failure('gone')
    return backUp(stores, note, held, now)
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
  return transaction(['notes', 'backups', 'edits'], 'readwrite', async (stores) => {
    const [note, chosen] = await Promise.all([answer(stores.notes.get(id)), answer(stores.backups.get(backupId))])
    if (!note || chosen?.note !== id) throw failure('gone')
    if (await answer(stores.edits.index('note').count(id)) > 0) throw failure('waiting')
    await backUp(stores, note, new Set([backupId]), now)
    await answer(stores.notes.put({ ...note, copy: chosen.copy, hash: chosen.hash, size: chosen.size }))
  })
}

/** What the library holds, its notes' and backups' bytes, and what Brave counts for the whole extension, in bytes. */
export async function space() {
  const counts = await transaction(['notes', 'backups', 'edits'], 'readonly', async ({ notes, backups, edits }) => {
    // Each record's `size`: its copy, a Blob, is not read.
    const [kept, saved] = await Promise.all([notes, backups].map((store) => answer(store.getAll())))
    const bytes = (records) => records.reduce((sum, { size }) => sum + size, 0)
    const waiting = await answer(edits.count())
    return { notes: kept.length, backups: saved.length, edits: waiting, notesBytes: bytes(kept), backupsBytes: bytes(saved) }
  })
  const { usage = null, quota = null } = await navigator.storage.estimate()
  return { ...counts, usage, quota }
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

/** The search over every kept note's words, loaded once. */
export function loadIndex() {
  return transaction(['notes', 'words'], 'readonly', async ({ notes, words }) => {
    const [kept, pages] = await Promise.all([answer(notes.getAll()), answer(words.getAll())])
    const named = new Map(kept.map(({ id, name, opened }) => [id, { name, opened }]))
    return new Index(pages.filter(({ id }) => named.has(id))
      .sort((one, other) => named.get(other.id).opened - named.get(one.id).opened)
      .map(({ id, pages: lines }) => ({ id, name: named.get(id).name, pages: lines })))
  })
}

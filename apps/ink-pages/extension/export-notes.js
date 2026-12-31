// Export Notes (#914): several kept notes in one ZIP file, as note files, PDFs or text. One worker reads the notes one
// after another and each file is a Blob, which the browser may keep on the disk, so memory holds one note at a time.
// A note that cannot be exported is named and the others go on; what the export holds of a note is kept on its record
// (`exported`), by format, once the file was downloaded and only for a note that is whole in it, so the next export can
// take only what changed. It writes no words and no page: the dialog is in exporting.js.
import { noteText } from './export.js'
import { listNotes, markExported, noteOf } from './library.js'
import { NoteWorker } from './note-worker.js'
import { editsToCopy } from './queue.js'
import { zip } from './zip.js'

/** The forms of an export, each with the end of its files' names. */
export const FORMS = Object.freeze({ note: '.note', pdf: '.pdf', text: '.txt' })

/** The most characters of a file's name, its end apart: well under every system's 255 bytes, as Save Backups' folders are. */
const MOST_NAME = 96
/** The names Windows keeps for its devices, whatever follows the first dot. */
const DEVICE = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?=\.|$)/iu
/** The characters a file system refuses: controls and those of Windows, which holds the strictest list. */
const REFUSED = /[\u0000-\u001f\u007f/\\:*?"<>|]/gu

/**
 * The file name of a note called `name` in the ZIP, its end `end`: with no character, no first dot, no last dot or space
 * and no device name that a file system refuses, and never one of `taken`, the lower-case names already in the ZIP, since
 * some systems do not tell «A» from «a». `taken` gets the name.
 */
export function fileNameOf(name, end, taken) {
  const plain = name.replace(/\.note$/iu, '')
  const cut = [...plain.replace(REFUSED, '_').replace(/^\.+/u, '_')].slice(0, MOST_NAME).join('').replace(/[. ]+$/u, '')
  const base = cut.replace(DEVICE, '$1_') || '_'
  let file = `${base}${end}`
  for (let copy = 2; taken.has(file.toLowerCase()); copy += 1) file = `${base} (${copy})${end}`
  taken.add(file.toLowerCase())
  return { file, renamed: file !== `${plain}${end}` }
}

/** What an export of a note holds: the copy's bytes by their hash, and the edits ahead by their keys. */
const contentOf = ({ hash }, edits) => [hash, ...edits.map(({ key }) => key)].join(' ')

/** The kept notes that changed since each was last exported as `form`, by Ink Pages' own record; one never exported did. */
export async function changedNotes(form) {
  const changed = []
  for (const note of await listNotes()) {
    if (note.exported?.[form] !== contentOf(note, note.edits > 0 ? await editsToCopy(note.id) : [])) changed.push(note)
  }
  return changed
}

/** A stop asked for by `signal`, as a rejection every wait of the export can race. */
const stopOf = (signal) => new Promise((_, reject) => {
  const stop = () => reject(Object.assign(new Error('the export was cancelled'), { kind: 'cancelled' }))
  if (signal.aborted) stop()
  else signal.addEventListener('abort', stop, { once: true })
})

/**
 * Exports the notes `ids` as `form` of FORMS into one ZIP. `module` is the compiled reader, `unreadLine(page)` the line
 * in a text for a page with no words, `progress(done, name)` hears each note begin, and `signal` stops it: it then
 * rejects `cancelled` and keeps nothing.
 *
 * Resolves `{ file, count, notes, failed, changed, left }`: the ZIP of `count` notes, or null when it would hold none; `notes`, what to give
 * `keepRecord` once the file is downloaded; `failed`, `{ name, kind }` of each note that is not in it; `changed`,
 * `{ name, file }` of each whose name is another in it; and `left`, `{ name, pages, edits }` of each that is not whole
 * in it: its pages that cannot be drawn, and the count of its edits that cannot be written.
 */
export async function exportNotes(ids, form, { module, unreadLine, progress = () => {}, signal }) {
  const [entries, notes, failed, changed, left, taken] = [[], [], [], [], [], new Set()]
  const names = new Map((await listNotes()).map(({ id, name }) => [id, name]))
  const stop = stopOf(signal)
  stop.catch(() => {})
  let worker = null
  const call = (...asked) => Promise.race([worker.call(...asked), stop])
  try {
    for (const [at, id] of ids.entries()) {
      progress(at, names.get(id) ?? '')
      // Between two notes the page draws and hears Cancel, also when no worker is asked.
      await Promise.race([new Promise((resolve) => { setTimeout(resolve) }), stop])
      try {
        const [note, edits] = [await noteOf(id), await editsToCopy(id)]
        if (form !== 'note' || edits.length > 0) worker ??= new NoteWorker(await module)
        const { file, pages, unwritten } = await fileOf(note, edits, form, call, unreadLine)
        if (!file) {
          failed.push({ name: note.name, kind: 'noPage' })
          continue
        }
        if (pages.length + unwritten > 0) left.push({ name: note.name, pages, edits: unwritten })
        const named = fileNameOf(note.name, FORMS[form], taken)
        entries.push({ name: named.file, file, date: new Date(note.opened) })
        if (named.renamed) changed.push({ name: note.name, file: named.file })
        if (pages.length + unwritten === 0) notes.push({ id, content: contentOf(note, edits) })
      } catch (error) {
        if (!error.kind || error.kind === 'cancelled') throw error
        failed.push({ name: names.get(id) ?? '', kind: error.kind })
        // A reader that stopped starts again for the next note.
        if (error.kind === 'stopped') {
          worker?.end()
          worker = null
        }
      }
    }
    const file = entries.length > 0 ? await Promise.race([zip(entries), stop]) : null
    return { file, count: entries.length, notes, failed, changed, left }
  } finally {
    worker?.end()
  }
}

/** One note's file as a Blob, null when no page of it can be drawn, with what the file leaves out. */
async function fileOf(note, edits, form, call, unreadLine) {
  let { copy } = note
  let unwritten = 0
  if (edits.length > 0) {
    // The edits ahead are written by the shared writer, as Download a Copy writes them (#887).
    await call('open', copy)
    const { bytes, refused } = await call('copy', edits)
    copy = new Blob([bytes])
    unwritten = refused.length
  }
  if (form === 'note') return { file: copy, pages: [], unwritten }
  const { pages, words } = await call('open', copy)
  if (form === 'text') {
    const { unread } = await call('exportFacts')
    return { file: new Blob([noteText(words, unread, unreadLine)], { type: 'text/plain' }), pages: [], unwritten }
  }
  const { bytes, failed } = await call('pdf', pages.map(({ width, height }, page) => ({ page, width, height })))
  return { file: bytes && new Blob([bytes], { type: 'application/pdf' }), pages: failed, unwritten }
}

/** Keeps that the export `notes`, of `exportNotes`, was downloaded as `form`, for the next one's «only what changed». */
export const keepRecord = (notes, form) => markExported(notes, form)

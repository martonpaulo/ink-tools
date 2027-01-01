// Turn a page between portrait and landscape (#341). The core writes and proves the note with the page turned (the
// reader's `turn`, `NoteWriter.turnPage`): the page keeps its id and every element its place in page pixels. It refuses
// by name what no note measures yet (`PageTurnRefusal`), and ink that would leave the page (`turnHides`), which the
// page then selects and names, so it is never taken off the page.
//
// The note is replaced at its connection through save.js (#891), as one edit: the copy it replaced is kept as a backup
// first, and one Undo puts it back, as for a deletion (`replaced` of undo.js). The reader turns the copy it holds,
// so a note is turned only while it has no edit waiting and that copy is the kept one. Editing must be on (#927).
// Pages with Background (#340, backgrounds.js) replace the note the same way: `wholeBlocked` and `replaceWhole`.
// shortcut: a note of this computer is not turned, as Download a Copy knows only the edits of the queue (#683);
// turn it there once a downloaded copy also names a whole-note change.
import { REFUSED } from './connection.js'
import { COPY } from './copy.js'
import { destinations } from './destinations.js'
import { editingIsOn } from './editing.js'
import { backUpNote, COMPUTER, noteOf, renewCopy } from './library.js'
import { NoteWorker } from './note-worker.js'
import { STATE, waitingEdits } from './queue.js'
import { replaceNote } from './save.js'
import { transaction } from './store.js'
import { announce } from './sync.js'
import { replaced } from './undo.js'

const failure = (kind) => Object.assign(new Error(`the note was not replaced: ${kind}`), { kind })
/** The core's refusal of a turn that would take ink off the page, whose elements the reader names in `hidden`. */
const HIDES = 'hidesContent'
/** The reader's refusal of a note it never writes (#891). */
const READ_ONLY = 'readOnly'

/** Whether page `page` of the open note `shown` turns to landscape: it is a portrait page now. */
export const toLandscape = (shown, page) => shown.pages[page].width <= shown.pages[page].height

/** Why the open note `shown` cannot be replaced whole now, a kind of `FAILURES.turn` and `FAILURES.backgrounds`, or null. */
export async function wholeBlocked(shown) {
  if (shown.route === COMPUTER) return 'computer'
  const destination = destinations[shown.route]
  if (!destination?.stage || destination.readOnly || typeof shown.where !== 'string') return 'cannot'
  if (!shown.id) return 'waiting'
  const kept = await noteOf(shown.id)
  // The reader holds the kept copy, and turns only that one.
  if (kept.stale || kept.hash !== shown.hash) return 'waiting'
  if ((await waitingEdits()).some(({ note, state }) => note === shown.id && state !== STATE.refused)) return 'waiting'
  return null
}

/** What the Edit menu says under the entry for a refusal of the core, or for a note the reader never writes. */
const refusalWhy = (refusal, shown) => (refusal === READ_ONLY ? COPY.readOnly(shown.check) : COPY.turnRefusals[refusal] ?? COPY.turnRefusals.unmeasured)

/** The reader's last answer for the menu: the note's worker, the copy it holds, the page, and the core's answer. */
let last = null

/** What the reader answers for page `page` of `shown` now, asked once for each copy and page, as a long note takes a while. */
async function asked(shown, page) {
  if (last?.worker === shown.worker && last.hash === shown.hash && last.page === page) return last.answer
  const answer = await shown.worker.call('turn', page, false)
  last = { worker: shown.worker, hash: shown.hash, page, answer }
  return answer
}

/**
 * The Edit menu's entry for page `page` of the open note `shown`, an editable one: `{ landscape, can, why }`,
 * `landscape` whether it turns the page to landscape, `can` whether it can be chosen, and `why` what it says under its
 * name. An entry whose turn would take ink off the page can be chosen, and then selects that ink.
 */
export async function turnEntry(shown, page) {
  const landscape = toLandscape(shown, page)
  const kind = await wholeBlocked(shown)
  if (kind) return { landscape, can: false, why: kind === 'waiting' ? COPY.turnWaits : COPY.turnFailure(kind, shown) }
  const { refusal, hidden } = await asked(shown, page)
  if (refusal === HIDES) return { landscape, can: true, why: COPY.turnHidesWhy(hidden.length) }
  return { landscape, can: !refusal, why: refusal ? refusalWhy(refusal, shown) : null }
}

/**
 * Turns page `page` of the open note `shown`. `module` is the compiled reader, which reads the turned note's words
 * in a worker of its own, so the page's reader keeps drawing the copy the page shows; `ask()` shows the one notice
 * before the first edit and resolves whether editing is on. Resolves `{ landscape }` once the connection and the
 * library hold the turned note, `{ landscape, hidden }`, the numbers of the elements that would leave the page,
 * `{ landscape, refusal }` with the core's refusal, or null when editing stays off; nothing changed but in the first.
 * Rejects with a kind of `FAILURES.turn`, with the note as it was, or `unknown` of save.js.
 */
export async function turnPage(shown, page, { module, ask }) {
  const landscape = toLandscape(shown, page)
  const kind = await wholeBlocked(shown)
  if (kind) throw failure(kind)
  if (!await editingOn(ask)) return null
  const { refusal, hidden, bytes } = await shown.worker.call('turn', page, true)
  if (refusal === HIDES) return { landscape, hidden }
  if (refusal) return { landscape, refusal: refusalWhy(refusal, shown) }
  const worker = new NoteWorker(await module)
  try {
    await replaceWhole(shown, bytes, worker, { turned: true })
    return { landscape }
  } finally {
    worker.end()
  }
}

/**
 * Replaces the open note `shown` at its connection with `bytes`, a whole note the reader wrote from the kept copy,
 * through save.js, a backup kept first, and keeps it in the library; `worker`, one that is not the page's own, reads it
 * first, so a note the reader cannot open again replaces nothing. `undone` marks the edit in the history, as
 * `replaced` of undo.js takes it. Rejects with a kind of `wholeBlocked` or `changed`, with the note as it was, or a kind
 * of save.js.
 */
export async function replaceWhole(shown, bytes, worker, undone) {
  // Asked again here: an edit kept while the person answered the notice or the reader wrote the note would be sent
  // against the replaced note and refused as changed on both sides (#341).
  const kind = await wholeBlocked(shown)
  if (kind) throw failure(kind)
  const kept = await noteOf(shown.id)
  const { hash, words } = await worker.call('open', new File([bytes], shown.name))
  let backup = null
  const result = await replaceNote(destinations[kept.route], {
    note: kept.where, before: kept.hash, bytes, backUp: async () => { backup = await backUpNote(shown.id) },
  })
  if (result === REFUSED.changed) throw failure('changed')
  if (!await renewCopy(shown.id, { from: kept.hash, copy: new Blob([bytes]), hash, words })) throw failure('changed')
  await replaced(shown, { backup, base: hash, ...undone })
  announce()
}

/** Whether editing is on, else what `ask()`, the one notice before the first edit, resolves (#927). */
export const editingOn = async (ask) => await transaction(['settings'], 'readonly', ({ settings }) => editingIsOn(settings)) || ask()

// Pages with Background (#340): Insert's entry, then one or more pictures, each the background of one new page. The
// browser decodes each picture and the reader fits it to the page in the Manta's grays (the reader's `fitBackground`,
// `PageBackground.fitted`), one picture after another, in a worker of its own over the kept copy, so a long run of
// pictures never stops the page, and Cancel ends that worker between two pictures or in one. Each fitted PNG is the
// preview the dialog shows; nothing is written before Add, so Cancel leaves the note as it was.
//
// Add writes the new pages with the reader's `addBackgrounds` (`NoteWriter.addPages`, which checks each PNG) and
// replaces the note at its connection through save.js as one edit, as Turn Page does (`replaceWhole` of turning.js): a
// backup first, and one Undo puts it back. Editing must be on (#927).
// shortcut: a picture only; a PDF page waits for a vendored PDF renderer (#965 rule 9), planned with #403.
import { COPY } from './copy.js'
import { $, element } from './dom.js'
import { noteOf } from './library.js'
import { logFailure } from './log.js'
import { NoteWorker } from './note-worker.js'
import { editingOn, replaceWhole, wholeBlocked } from './turning.js'

/** The reader's refusal of a note it never writes (#891). */
const READ_ONLY = 'readOnly'
/** The width of each preview, in pixels: its 7rem in page.css, of 16 pixels each, at twice the screen's pixels. */
const PREVIEW = 224
/** What a call answers once Cancel ended its worker: it never answers otherwise. */
const CANCELED = Symbol('canceled')

/** What Insert says under the entry for a refusal of the reader, or for a note the reader never writes. */
const refusalWhy = (refusal, shown) => (refusal === READ_ONLY ? COPY.readOnly(shown.check) : COPY.backgroundRefusals[refusal] ?? COPY.backgroundRefusals.unmeasured)

/**
 * Insert's entry for new pages like page `like` of the open note `shown`, an editable one: `{ can, why }`, whether it
 * can be chosen and what it says under its name when it cannot.
 */
export async function backgroundsEntry(shown, like) {
  const kind = await wholeBlocked(shown)
  if (kind) return { can: false, why: kind === 'waiting' ? COPY.backgroundsWait : COPY.backgroundsFailure(kind, shown) }
  const refusal = await shown.worker.call('backgroundRefusal', like)
  return { can: !refusal, why: refusal ? refusalWhy(refusal, shown) : null }
}

/**
 * Makes the dialog of Pages with Background work, and resolves `choose(shown, like)`, which opens the system's dialog
 * for pictures for new pages like page `like` of `shown`. `module` is the compiled reader; `ask()` shows the notice
 * before the first edit and resolves whether editing is on; `note()` is the note on screen. Once Add closes the dialog,
 * `adding(shown, count)` runs, then `added(shown, { at, count })`, `added(shown, { refusal })` with the reason nothing was
 * written, or `failed(shown, kind)` with a kind of `FAILURES.backgrounds`.
 */
export function startBackgrounds({ module, ask, note, adding, added, failed }) {
  const [dialog, picker, list, at, go, bar, count] = ['backgrounds', 'backgrounds-file', 'backgrounds-list', 'backgrounds-at', 'backgrounds-go', 'backgrounds-progress', 'backgrounds-count'].map($)
  const words = {
    'backgrounds-title': COPY.backgroundsTitle, 'backgrounds-detail': COPY.backgroundsDetail, 'backgrounds-at-label': COPY.backgroundsAt,
    'backgrounds-cancel': COPY.cancel,
  }
  for (const [id, text] of Object.entries(words)) $(id).textContent = text
  list.setAttribute('aria-label', COPY.backgroundsList)
  /** The run the dialog shows: the note, the page the new ones are like, its worker, the pictures and their previews. */
  let run = null

  const boxes = () => [...list.querySelectorAll('input')]
  const chosen = () => boxes().filter(({ checked }) => checked).map(({ value }) => Number(value))

  function markGo() {
    const some = run?.fitting ? 0 : chosen().length
    go.textContent = COPY.backgroundsGo(some)
    go.disabled = some === 0
  }

  /** Ends `ended`, the run the dialog showed: its worker, unless Add took it, and its previews. */
  function end(ended) {
    ended.stop()
    if (!ended.adding) ended.worker?.end()
    for (const address of ended.previews) URL.revokeObjectURL(address)
  }

  /** Each picture of `files` fitted to a page of `shown` in a worker of its own, one after another, each row shown as it is fitted. */
  async function fit(shown, like, files) {
    const mine = run
    const stopped = new Promise((resolve) => { mine.stop = () => resolve(CANCELED) })
    const call = (...args) => Promise.race([mine.worker.call(...args), stopped])
    const { width, height } = shown.pages[like]
    try {
      // The kept copy, which the page's own reader shows: that reader keeps drawing the pages meanwhile.
      const kept = await noteOf(shown.id)
      mine.worker = new NoteWorker(await module)
      if (run !== mine) return mine.worker.end()
      const opened = await call('open', new File([kept.copy], shown.name))
      if (opened === CANCELED) return
      if (opened.hash !== shown.hash) throw Object.assign(new Error('another copy'), { kind: 'waiting' })
      for (const [index, file] of files.entries()) {
        bar.value = index
        count.textContent = COPY.backgroundsFitting(index, files.length, file.name)
        const picture = await call('fitBackground', file, width, height, PREVIEW)
        if (picture === CANCELED) return
        if (picture.unread) {
          list.append(element('li', { className: 'unread', textContent: COPY.backgroundUnread(file.name) }))
          continue
        }
        const address = URL.createObjectURL(picture.preview)
        mine.previews.push(address)
        mine.pngs[index] = picture.png
        const box = element('input', { type: 'checkbox', id: `backgrounds-pick-${index}`, value: String(index), checked: true })
        const preview = element('img', { src: address, alt: '', width: PREVIEW, height: Math.round(PREVIEW * height / width) })
        // The box sits in the caption row, never over the picture: the screens' measure refuses a control on a picture.
        list.append(element('li', {}, element('label', { htmlFor: box.id }, preview, box, element('span', { textContent: COPY.backgroundPicture(index, file.name) }))))
      }
      const ready = mine.pngs.filter(Boolean).length
      count.textContent = ready === 0 ? COPY.backgroundsNone : COPY.backgroundsReady(ready, files.length)
    } catch (error) {
      if (!error.kind) logFailure(error)
      count.textContent = COPY.backgroundsFailure(error.kind === 'waiting' ? 'waiting' : 'stopped', shown)
    } finally {
      if (run === mine) {
        mine.fitting = false
        bar.hidden = true
        markGo()
      }
    }
  }

  picker.addEventListener('change', () => {
    const files = [...picker.files]
    const shown = note()
    if (files.length === 0 || !shown || shown !== run?.shown) return
    const { like } = run
    run = { ...run, files, fitting: true, worker: null, pngs: [], previews: [], adding: false, stop: () => {} }
    // New pages go after the page they are like, or in any other place of the note.
    at.replaceChildren(element('option', { value: '0', textContent: COPY.backgroundsBefore }),
      ...shown.pages.map((_, page) => element('option', { value: String(page + 1), textContent: COPY.backgroundsAfter(page) })))
    at.value = String(like + 1)
    list.replaceChildren()
    Object.assign(bar, { hidden: false, max: files.length, value: 0 })
    markGo()
    dialog.showModal()
    at.focus()
    void fit(shown, like, files)
  })
  list.addEventListener('change', markGo)
  dialog.addEventListener('close', () => {
    if (run?.files) end(run)
    run = null
    list.replaceChildren()
  })

  go.addEventListener('click', async () => {
    const mine = run
    const picked = chosen()
    if (!mine || mine.fitting || picked.length === 0 || mine.adding) return
    const shown = mine.shown
    if (!await editingOn(ask) || run !== mine) return
    mine.adding = true
    const where = Number(at.value)
    dialog.close()
    adding(shown, picked.length)
    try {
      const kind = await wholeBlocked(shown)
      if (kind) return failed(shown, kind)
      const pngs = picked.map((index) => mine.pngs[index])
      const { refusal, bytes } = await mine.worker.call('addBackgrounds', { at: where, like: mine.like, name: mine.files[picked[0]].name }, pngs)
      if (refusal) return added(shown, { refusal: refusalWhy(refusal, shown) })
      await replaceWhole(shown, bytes, mine.worker, { backgrounds: true })
      added(shown, { at: where, count: picked.length })
    } catch (error) {
      if (!error.kind) logFailure(error)
      failed(shown, error.kind)
    } finally {
      mine.worker.end()
    }
  })

  return function choose(shown, like) {
    run = { shown, like }
    picker.value = ''
    picker.click()
  }
}

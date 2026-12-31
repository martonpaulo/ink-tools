// The dialog of Export Notes (#914): which notes, in which form, the progress with Cancel, and what the file does not
// hold as the note is. The export itself is export-notes.js.
import { COPY } from './copy.js'
import { changedNotes, exportNotes, FORMS, keepRecord } from './export-notes.js'
import { listNotes } from './library.js'
import { logFailure } from './log.js'

/** How long the ZIP's address stays valid, in ms: the download reads it at once. */
const LINK_LIFE = 60_000

const $ = (id) => document.getElementById(id)
const element = (tag, properties = {}, ...children) => {
  const made = Object.assign(document.createElement(tag), properties)
  made.append(...children)
  return made
}

/**
 * Makes Export Notes… open its dialog. `module` is the compiled reader; `wanted()` gives the ids of the notes the
 * library's filter shows, which start selected; `changed()` runs after an export kept its record.
 */
export function startExport({ module, wanted, changed }) {
  const [dialog, list, all, form, onlyChanged] = [$('export'), $('export-list'), $('export-all'), $('export-form'), $('export-changed')]
  /** The export that runs, or null: closing the dialog stops it. */
  let running = null
  /** The last time the list was made: an older answer of the record is dropped. */
  let round = 0

  $('export-notes').textContent = COPY.exportNotes
  $('export-title').textContent = COPY.exportNotesTitle
  $('export-form-label').textContent = COPY.exportForm
  $('export-changed-label').textContent = COPY.exportChanged
  $('export-all-label').textContent = COPY.exportAll
  $('export-go').textContent = COPY.exportGo
  form.append(...Object.keys(FORMS).map((value) => element('option', { value, textContent: COPY.exportForms[value] })))

  const boxes = () => [...list.querySelectorAll('input')]
  const chosen = () => boxes().filter(({ checked }) => checked).map(({ value }) => value)

  function count() {
    const [some, total] = [chosen().length, boxes().length]
    all.checked = total > 0 && some === total
    all.indeterminate = some > 0 && some < total
    all.disabled = total === 0
    $('export-go').disabled = some === 0
    $('export-count').textContent = total === 0 ? COPY.exportNoneChanged : COPY.exportSelected(some, total)
  }

  /** Lists the notes the choices leave, each selected when `selected` says so. */
  async function offer(selected) {
    round += 1
    const mine = round
    const notes = onlyChanged.checked ? await changedNotes(form.value) : await listNotes()
    if (mine !== round) return
    list.replaceChildren(...notes.map(({ id, name }) => {
      const box = element('input', { type: 'checkbox', id: `export-${id}`, value: id, checked: selected(id) })
      return element('li', { className: 'check' }, box, element('label', { htmlFor: box.id, textContent: name }))
    }))
    count()
  }

  /** Shows the part of the dialog that `state` names: the choice, the export while it runs, or its result. */
  function show(state) {
    $('export-choice').hidden = state !== 'choice'
    $('export-progress').hidden = state !== 'running'
    $('export-count').hidden = state === 'result'
    $('export-go').hidden = state !== 'choice'
    $('export-cancel').textContent = state === 'result' ? COPY.done : COPY.cancel
    if (state !== 'result') $('export-result').replaceChildren()
    if (state !== 'choice') $('export-cancel').focus()
  }

  async function run() {
    const [ids, as] = [chosen(), form.value]
    const stop = new AbortController()
    running = stop
    show('running')
    const bar = $('export-progress')
    bar.max = ids.length
    const said = []
    try {
      const { file, count: held, notes, failed, changed: renamed, left } = await exportNotes(ids, as, {
        module, unreadLine: COPY.unreadLine, signal: stop.signal,
        progress: (done, name) => {
          bar.value = done
          $('export-count').textContent = COPY.exportProgress(done, ids.length, name)
        },
      })
      const part = (title, lines) => lines.length > 0 && said.push(element('p', { textContent: title }), element('ul', {}, ...lines.map((textContent) => element('li', { textContent }))))
      if (file) {
        const name = COPY.exportsName(new Date())
        const address = URL.createObjectURL(file)
        element('a', { href: address, download: name }).click()
        // The download has its own copy once it started.
        setTimeout(() => URL.revokeObjectURL(address), LINK_LIFE)
        said.push(element('p', { textContent: COPY.exportedNotes(held, name) }))
        await keepRecord(notes, as).then(changed, (error) => {
          logFailure(error)
          said.push(element('p', { textContent: COPY.exportNotRecorded }))
        })
      } else said.push(element('p', { textContent: COPY.exportedNone }))
      part(COPY.exportFailed(failed.length), failed.map(({ name, kind }) => COPY.notesFailure(kind, name)))
      part(COPY.exportPartly(left.length), left.map(COPY.exportPart))
      part(COPY.exportRenamed(renamed.length), renamed.map(COPY.exportRename))
    } catch (error) {
      if (error.kind === 'cancelled') return
      logFailure(error)
      said.push(element('p', { textContent: COPY.notesFailure(error.kind === 'zipFull' ? 'zipFull' : 'failed') }))
    } finally {
      if (running === stop) running = null
    }
    if (!dialog.open) return
    show('result')
    $('export-result').replaceChildren(...said)
  }

  $('export-notes').addEventListener('click', () => {
    onlyChanged.checked = false
    show('choice')
    const shown = wanted()
    void offer((id) => shown.has(id)).then(() => {
      dialog.showModal()
      form.focus()
    }, logFailure)
  })
  for (const choice of [form, onlyChanged]) {
    choice.addEventListener('change', () => {
      // A new list keeps each note's own choice; a note that the last list left out comes back selected.
      const [listed, picked] = [new Set(boxes().map(({ value }) => value)), new Set(chosen())]
      if (choice === onlyChanged || onlyChanged.checked) void offer((id) => !listed.has(id) || picked.has(id)).catch(logFailure)
    })
  }
  list.addEventListener('change', count)
  all.addEventListener('change', () => {
    for (const box of boxes()) box.checked = all.checked
    count()
  })
  $('export-go').addEventListener('click', () => void run())
  dialog.addEventListener('close', () => running?.abort())
}

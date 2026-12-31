// Settings (#921): one short screen with what a person can change. Each connection of `destinations.js`
// is one row, drawn from its own `state()`, with its switch, or the button that starts its `steps`; the
// space the notes and the backups use, with the way to free it; the rest behind Details. It names no
// connection: one more line in `destinations.js` is one more row, with its words in `copy.js`.
// Pairing the tablet starts here (#493), and signing in to Supernote Cloud (#363). A connection's sites are
// asked for from the press that turns it on, and only then (#974).
// Developer Tools (#767): one switch under Report a Bug, off at first, and while it is on their own section, last;
// while it is off nothing of them is drawn and nothing is read but the switch (`developer.js`).
import { STATES } from './connection.js'
import { COPY } from './copy.js'
import { destinations } from './destinations.js'
import { $, element } from './dom.js'
import { developerTools, exportName, exportText, keptLines, showDeveloperTools, turnDetailedLogs } from './developer.js'
import { logFailure } from './log.js'
import { sayIn } from './helping.js'
import { forgetCovers } from './covers.js'
import { freeBackups, listNotes, lowSpace, noteOf, space, spareSpace } from './library.js'
import { NoteWorker } from './note-worker.js'
import { reportBugUrl, systemFacts } from './report.js'
import { shell } from './shell.js'

/** Says a sentence at the top of Settings, or clears it. */
function say(sentence = '') {
  sayIn($('settings-notice'), sentence)
}

let shown = 0

/** Draws Settings from each connection's state and the library's space. */
export async function showSettings() {
  const showing = shown += 1
  const routes = Object.keys(destinations)
  const [states, notes, used, developer, low] = await Promise.all([
    Promise.all(routes.map((route) => destinations[route].state().catch(() => null))),
    listNotes(),
    space(),
    developerTools().catch((error) => {
      logFailure(error)
      return null
    }),
    lowSpace().catch(() => null),
  ])
  const lines = developer?.show ? await keptLines().catch(() => null) : []
  if (showing !== shown) return
  drawDeveloperTools(developer, lines, notes)
  const waiting = (route) => notes.filter((note) => note.route === route).reduce((sum, { edits }) => sum + edits, 0)
  $('connections').replaceChildren(...routes.map((route, at) => row(route, states[at], waiting(route))))
  $('used').replaceChildren(...COPY.used(used).map((line) => element('li', { textContent: line })))
  $('low-space').textContent = low === null ? '' : COPY.lowSpace(low)
  // The counts alone, as Brave's count has its own line.
  const details = [COPY.space({ ...used, usage: null }), COPY.allowed(used),
    ...routes.flatMap((route, at) => (states[at]?.account ? [COPY.connection(route).details(states[at].account)] : []))]
  $('details-rows').replaceChildren(...details.map((line) => element('li', { textContent: line })))
}

/** One connection: its name, its state in words, its account, what waits for it, and its controls. */
function row(route, state, edits) {
  const words = COPY.connection(route)
  const id = `connection-${route}`
  const name = element('span', { className: 'name', id: `${id}-name`, textContent: words.name })
  const shownState = state?.is ?? null
  const status = element('span', { className: 'status', id: `${id}-status`,
    textContent: shownState === STATES.on ? COPY.on : shownState === STATES.off ? COPY.off
      : shownState === STATES.needs ? (state.ended ? words.signIn : words.needs) : COPY.stateUnknown })
  const lines = [state?.account ? words.account(state.account) : '', COPY.waitingFor(edits, shownState === STATES.on)].filter(Boolean)
  const about = element('span', { className: 'detail', id: `${id}-about`, textContent: lines.join(' · ') })
  const controls = element('div', { className: 'controls' })
  if (shownState === STATES.needs) {
    const setUp = element('button', { type: 'button', textContent: words.setUp })
    setUp.setAttribute('aria-describedby', `${id}-name ${id}-status`)
    setUp.addEventListener('click', () => void setUpConnection(route))
    controls.append(setUp)
  } else if (shownState !== null) {
    const toggle = element('input', { type: 'checkbox', id: `${id}-switch`, checked: shownState === STATES.on })
    toggle.setAttribute('role', 'switch')
    toggle.setAttribute('aria-labelledby', `${id}-name`)
    toggle.setAttribute('aria-describedby', `${id}-status ${id}-about`)
    toggle.addEventListener('change', () => void turn(route, toggle.checked))
    const forget = element('button', { type: 'button', textContent: words.forget })
    forget.setAttribute('aria-describedby', `${id}-name`)
    forget.addEventListener('click', () => askForget(route))
    controls.append(toggle, forget)
  }
  const text = element('div', { className: 'text' }, name, status, about)
  return element('li', {}, text, controls)
}

async function turn(route, on) {
  say()
  try {
    // Turned on, the connection asks for its sites again, from this press, before anything else.
    if (on) await destinations[route].allow?.()
    await destinations[route].turn(on)
  } catch (error) {
    logFailure(error)
    say(error.kind === 'site-refused' ? COPY.connectionFailure(error.kind, route) : COPY.turnFailed)
  }
  await showSettings()
}

// MARK: Setup

const setup = $('setup')

/**
 * Starts a connection's setup from the person's press: it asks for the connection's sites first, before
 * anything else of the press, and a refusal says one sentence and changes nothing.
 */
function setUpConnection(route) {
  const allowed = destinations[route].allow?.() ?? Promise.resolve()
  say()
  allowed.then(() => walkSteps(route), (error) => {
    logFailure(error)
    say(COPY.connectionFailure(error.kind, route))
  })
}

/**
 * Walks a connection's steps in one dialog: one field per step, and a second one for a step that asks for a
 * secret, its answers given to the step's `go`. The secret leaves its field as its request starts.
 */
function walkSteps(route) {
  const words = COPY.connection(route)
  const { steps } = destinations[route]
  let at = 0
  say()
  $('setup-title').textContent = words.setUpTitle
  $('setup-cancel').textContent = COPY.cancel
  const showStep = () => {
    const step = words.steps[steps[at].ask]
    $('setup-label').textContent = step.label
    $('setup-hint').textContent = step.hint
    $('setup-go').textContent = step.action
    $('setup-field').value = ''
    sayIn($('setup-notice'), '')
    $('setup-field').inputMode = steps[at].ask === 'code' ? 'numeric' : steps[at].ask === 'account' ? 'email' : 'decimal'
    $('setup-secret-label').textContent = step.secret ?? ''
    $('setup-secret-label').hidden = $('setup-secret').hidden = !step.secret
    $('setup-secret').value = ''
  }
  showStep()
  setup.returnValue = 'cancel'
  const form = setup.querySelector('form')
  form.onsubmit = async (event) => {
    if (event.submitter?.value !== 'go') return
    // The dialog stays open while the step runs; a refusal is said in it, and the field keeps its text.
    event.preventDefault()
    const go = $('setup-go')
    if (go.getAttribute('aria-disabled') === 'true') return
    go.setAttribute('aria-disabled', 'true')
    const secret = $('setup-secret').value
    $('setup-secret').value = ''
    try {
      const said = await steps[at].go($('setup-field').value, secret)
      at = said?.done ? steps.length : at + 1
      if (at === steps.length) {
        setup.close('done')
        return
      }
      showStep()
    } catch (error) {
      // A step that stopped the setup starts it again, from the first step, but for a kind it asks again.
      if (at > 0 && !(steps[at].again ?? []).includes(error.kind)) {
        at = 0
        showStep()
      }
      sayIn($('setup-notice'), COPY.connectionFailure(error.kind, route))
      $('setup-field').select()
    } finally {
      go.removeAttribute('aria-disabled')
    }
    // A step that asks for a secret, refused, goes back to it, as it is the field that was emptied.
    ;($('setup-secret').hidden ? $('setup-field') : $('setup-secret')).focus()
  }
  // Cancel is no submit button, so Enter in the field goes on with the step. A closed dialog keeps no answer.
  const emptyFields = () => {
    $('setup-field').value = ''
    $('setup-secret').value = ''
  }
  $('setup-cancel').onclick = () => {
    emptyFields()
    setup.close('cancel')
  }
  setup.onclose = () => {
    emptyFields()
    void showSettings()
  }
  setup.showModal()
}

// MARK: Forget

const forgetting = $('forget')

/** Asks before a connection forgets its setup; Cancel is the default and Escape cancels. */
function askForget(route) {
  const words = COPY.connection(route)
  $('forget-title').textContent = words.forgetTitle
  $('forget-detail').textContent = words.forgetDetail
  $('forget-cancel').textContent = COPY.cancel
  $('forget-go').textContent = words.forgetGo ?? COPY.forget
  forgetting.returnValue = 'cancel'
  forgetting.onclose = async () => {
    if (forgetting.returnValue !== 'forget') return
    say()
    // The connection forgets its own setup in any case; a far side that did not answer is said.
    await destinations[route].forget().catch(() => say(words.forgetFailed))
    await showSettings()
  }
  forgetting.showModal()
}

// MARK: Developer Tools

/** How many elements of one page Note Structure lists; the rest are counted. */
const MOST_ELEMENTS_LISTED = 480
/** The compiled reader for Note Structure, made at its first press. */
let compiled = null
/** The address of the last file Export Logs made, freed at the next one. */
let lastExport = null

/** A row of the section: its control, and the sentence under it, which the control names as its description. */
function devRow(control, id, note) {
  control.setAttribute('aria-describedby', id)
  return [element('div', {}, control), element('p', { id, textContent: note })]
}

/** A switch with its name, for the rows of Developer Tools. */
function devSwitch(id, name, on, change) {
  const toggle = element('input', { type: 'checkbox', id, checked: on })
  toggle.setAttribute('role', 'switch')
  toggle.addEventListener('change', () => void change(toggle.checked))
  return [toggle, element('label', { htmlFor: id, textContent: ` ${name}` })]
}

/** Draws the switch and, while it is on, the section; `choice` is null when it could not be read. */
function drawDeveloperTools(choice, lines, notes) {
  const words = COPY.developer
  const show = $('show-developer')
  show.checked = choice?.show === true
  show.disabled = choice === null
  const section = $('developer')
  section.hidden = !choice?.show
  if (!choice?.show) {
    section.replaceChildren()
    return
  }
  const [detailed, detailedName] = devSwitch('developer-detailed', words.detailed, choice.detailed, turnDetailed)
  const detailedLine = element('div', {}, detailed, detailedName)
  detailed.setAttribute('aria-describedby', 'developer-detailed-note')
  const exporting = element('button', { type: 'button', id: 'developer-export', textContent: words.export })
  exporting.addEventListener('click', () => void exportLogs())
  const turnOff = element('button', { type: 'button', id: 'developer-turn-off', textContent: words.turnOff })
  turnOff.addEventListener('click', () => void showDeveloper(false))
  section.replaceChildren(
    element('h2', { id: 'developer-title', textContent: words.section }),
    detailedLine,
    element('p', { id: 'developer-detailed-note', textContent: `${words.detailedNote} ${choice.detailed ? words.detailedUntil(choice.until) : words.detailedOff}` }),
    ...devRow(exporting, 'developer-export-note', lines === null ? words.exportFailed : words.exportNote(lines.length)),
    ...structureRows(notes),
    ...devRow(turnOff, 'developer-turn-off-note', words.turnOffNote),
  )
}

/** Note Structure: the kept notes to choose from and the button that shows one; a sentence when none is kept. */
function structureRows(notes) {
  const words = COPY.developer
  if (notes.length === 0) return [element('p', { textContent: `${words.structure}: ${words.structureNone}` })]
  const pick = element('select', { id: 'developer-note' },
    ...notes.map(({ id, name }) => element('option', { value: id, textContent: name })))
  const go = element('button', { type: 'button', id: 'developer-structure-show', textContent: words.structureShow })
  go.addEventListener('click', () => void showStructure(pick.value, pick.selectedOptions[0]?.textContent ?? ''))
  go.setAttribute('aria-describedby', 'developer-structure-note')
  return [
    element('div', {}, element('label', { htmlFor: 'developer-note', textContent: `${words.structurePick} ` }), pick, ' ', go),
    element('p', { id: 'developer-structure-note', textContent: words.structureNote }),
  ]
}

async function showDeveloper(on) {
  say()
  try {
    await showDeveloperTools(on)
  } catch (error) {
    logFailure(error)
    say(COPY.turnFailed)
  }
  await showSettings()
  // The section went away with the button pressed in it: the switch keeps the keyboard's place.
  if (!on) $('show-developer').focus()
}

async function turnDetailed(on) {
  say()
  try {
    await turnDetailedLogs(on)
  } catch (error) {
    logFailure(error)
    say(COPY.turnFailed)
  }
  const choice = await developerTools().catch(() => null)
  const words = COPY.developer
  if (!choice?.show) return
  $('developer-detailed').checked = choice.detailed
  $('developer-detailed-note').textContent = `${words.detailedNote} ${choice.detailed ? words.detailedUntil(choice.until) : words.detailedOff}`
}

/** Export Logs: the kept lines as a text file, downloaded by the browser; its name is said under the button. */
async function exportLogs() {
  const words = COPY.developer
  const note = $('developer-export-note')
  try {
    const now = Date.now()
    const text = exportText({ version: shell.version, ...systemFacts(globalThis.navigator) }, await keptLines(), now)
    if (lastExport) URL.revokeObjectURL(lastExport)
    lastExport = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const name = exportName(now)
    element('a', { href: lastExport, download: name }).click()
    note.textContent = words.exported(name)
  } catch (error) {
    logFailure(error)
    note.textContent = words.exportFailed
  }
}

/** Note Structure of the kept note `id`: read by a reader of its own, in its own worker, ended after. */
async function showStructure(id, name) {
  const words = COPY.developer
  say()
  let structure
  try {
    compiled ??= WebAssembly.compileStreaming(fetch('page-reader.wasm'))
    const worker = new NoteWorker(await compiled)
    try {
      structure = await worker.call('structure', (await noteOf(id)).copy)
    } finally {
      worker.end()
    }
  } catch (error) {
    if (!error.kind) {
      compiled = null
      logFailure(error)
    }
    say(words.structureFailed(error.kind ?? 'start', name))
    return
  }
  const dialog = structureDialog()
  $('developer-structure-title').textContent = words.structureTitle(name)
  $('developer-structure-about').textContent = words.structureAbout({ ...structure, pages: structure.pages.length })
  $('developer-structure-pages').replaceChildren(...structure.pages.map((page, at) => {
    const shown = page.elements.slice(0, MOST_ELEMENTS_LISTED).map((item) => element('li', { textContent: words.structureElement(item) }))
    const more = page.elements.length - shown.length
    if (more > 0) shown.push(element('li', { textContent: words.structureMore(more) }))
    return element('li', { textContent: words.structurePage(page, at) }, ...(shown.length ? [element('ul', {}, ...shown)] : []))
  }))
  dialog.showModal()
  // Close takes the keyboard, at the foot; the dialog shows its title and its first page first.
  dialog.scrollTop = 0
}

/** The dialog of Note Structure, made at its first showing; Close and Escape close it. */
function structureDialog() {
  const made = $('developer-structure')
  if (made) return made
  const close = element('button', { type: 'submit', value: 'close', textContent: COPY.developer.close, autofocus: true })
  const dialog = element('dialog', { id: 'developer-structure' }, element('form', { method: 'dialog' },
    element('h2', { id: 'developer-structure-title' }),
    element('p', { id: 'developer-structure-about' }),
    element('ul', { id: 'developer-structure-pages' }),
    element('div', { className: 'actions' }, close)))
  dialog.setAttribute('aria-labelledby', 'developer-structure-title')
  dialog.setAttribute('aria-describedby', 'developer-structure-about')
  document.body.append(dialog)
  return dialog
}

/** The switch under Report a Bug and the section's place, last in Settings: made once, as page.html has neither. */
function startDeveloperTools() {
  const words = COPY.developer
  const [show, name] = devSwitch('show-developer', words.show, false, showDeveloper)
  // Gray until the stored choice is read, so a press never saves over it.
  show.disabled = true
  show.setAttribute('aria-describedby', 'show-developer-note')
  $('report-title').closest('section').append(element('div', {}, show, name),
    element('p', { id: 'show-developer-note', textContent: words.showNote }))
  const section = element('section', { id: 'developer', hidden: true })
  section.setAttribute('aria-labelledby', 'developer-title')
  $('settings').append(section)
}

/** Fills the words that never change, once. */
/** Free Space… (#523): says what would leave and what stays, then removes it; Cancel and Escape remove nothing. */
async function askFreeSpace() {
  const asking = $('freeing')
  try {
    $('freeing-title').textContent = COPY.freeSpaceTitle(await spareSpace())
    asking.returnValue = 'cancel'
    asking.showModal()
    await new Promise((resolve) => { asking.addEventListener('close', resolve, { once: true }) })
    if (asking.returnValue !== 'free') return
    const freed = await freeBackups()
    await forgetCovers()
    await showSettings()
    say(COPY.freedSpace(freed))
  } catch (error) {
    logFailure(error)
    say(COPY.freeSpaceFailed)
  }
}

export function startSettings() {
  startDeveloperTools()
  $('settings-title').textContent = COPY.settings
  $('settings-done').textContent = COPY.done
  $('connections-title').textContent = COPY.connectionsTitle
  $('space-title').textContent = COPY.spaceTitle
  const space = {
    'free-space': COPY.freeSpace, 'free-space-go': COPY.freeSpaceGo, 'freeing-detail': COPY.freeSpaceDetail,
    'freeing-cancel': COPY.cancel, 'freeing-go': COPY.freeSpaceDo,
  }
  for (const [id, words] of Object.entries(space)) $(id).textContent = words
  $('free-space-go').addEventListener('click', () => void askFreeSpace())
  $('report-title').textContent = COPY.reportTitle
  $('report-about').textContent = COPY.reportAbout
  $('report-bug').textContent = COPY.reportBug
  $('report-bug').href = reportBugUrl({ version: shell.version, ...systemFacts(globalThis.navigator) })
  $('settings-details').querySelector('summary').textContent = COPY.details
}

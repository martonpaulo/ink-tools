// Settings (#921): one short screen with what a person can change. Each connection of `destinations.js`
// is one row, drawn from its own `state()`, with its switch, or the button that starts its `steps`; the
// space the notes and the backups use, with the way to free it; the rest behind Details. It names no
// connection: one more line in `destinations.js` is one more row, with its words in `copy.js`.
// Pairing the tablet starts here (#493), and signing in to Supernote Cloud (#363). A connection's sites are
// asked for from the press that turns it on, and only then (#974).
import { STATES } from './connection.js'
import { COPY } from './copy.js'
import { destinations } from './destinations.js'
import { logFailure } from './log.js'
import { listNotes, space } from './library.js'
import { reportBugUrl, systemFacts } from './report.js'
import { shell } from './shell.js'

const $ = (id) => document.getElementById(id)

function element(tag, properties = {}, ...children) {
  const made = Object.assign(document.createElement(tag), properties)
  made.append(...children)
  return made
}

/** Says a sentence at the top of Settings, or clears it. */
function say(sentence = '') {
  $('settings-notice').textContent = sentence
}

let shown = 0

/** Draws Settings from each connection's state and the library's space. */
export async function showSettings() {
  const showing = shown += 1
  const routes = Object.keys(destinations)
  const [states, notes, used] = await Promise.all([
    Promise.all(routes.map((route) => destinations[route].state().catch(() => null))),
    listNotes(),
    space(),
  ])
  if (showing !== shown) return
  const waiting = (route) => notes.filter((note) => note.route === route).reduce((sum, { edits }) => sum + edits, 0)
  $('connections').replaceChildren(...routes.map((route, at) => row(route, states[at], waiting(route))))
  $('used').replaceChildren(...COPY.used(used).map((line) => element('li', { textContent: line })))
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
    $('setup-notice').textContent = ''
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
      $('setup-notice').textContent = COPY.connectionFailure(error.kind, route)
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

/** Fills the words that never change, once. */
export function startSettings() {
  $('settings-title').textContent = COPY.settings
  $('settings-done').textContent = COPY.done
  $('connections-title').textContent = COPY.connectionsTitle
  $('space-title').textContent = COPY.spaceTitle
  $('free-space').textContent = COPY.freeSpace
  $('report-title').textContent = COPY.reportTitle
  $('report-about').textContent = COPY.reportAbout
  $('report-bug').textContent = COPY.reportBug
  $('report-bug').href = reportBugUrl({ version: shell.version, ...systemFacts(globalThis.navigator) })
  $('settings-details').querySelector('summary').textContent = COPY.details
}

// Settings (#921): one short screen with what a person can change. Each connection of `destinations.js`
// is one row, drawn from its own `state()`, with its switch, or the button that starts its `steps`; the
// space the notes and the backups use, with the way to free it; the rest behind Details. It names no
// connection: one more line in `destinations.js` is one more row, with its words in `copy.js`.
// Pairing the tablet starts here (#493).
import { STATES } from './connection.js'
import { COPY } from './copy.js'
import { destinations } from './destinations.js'
import { listNotes, space } from './library.js'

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
    textContent: shownState === STATES.on ? COPY.on : shownState === STATES.off ? COPY.off : shownState === STATES.needs ? words.needs : COPY.stateUnknown })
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
    await destinations[route].turn(on)
  } catch (error) {
    console.error(error)
    say(COPY.turnFailed)
  }
  await showSettings()
}

// MARK: Setup

const setup = $('setup')

/** Walks a connection's steps in one dialog: one field per step, its answer given to the step's `go`. */
function setUpConnection(route) {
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
    $('setup-field').inputMode = steps[at].ask === 'code' ? 'numeric' : 'decimal'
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
    try {
      await steps[at].go($('setup-field').value)
      at += 1
      if (at === steps.length) {
        setup.close('done')
        return
      }
      showStep()
    } catch (error) {
      $('setup-notice').textContent = COPY.connectionFailure(error.kind, route)
      // A step that stopped the pairing starts it again, from the first step.
      if (at > 0 && !['bad-code'].includes(error.kind)) at = 0
      $('setup-field').select()
    } finally {
      go.removeAttribute('aria-disabled')
    }
    $('setup-field').focus()
  }
  // Cancel is no submit button, so Enter in the field goes on with the step.
  $('setup-cancel').onclick = () => setup.close('cancel')
  setup.onclose = () => void showSettings()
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
  $('forget-go').textContent = COPY.forget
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
  $('settings-details').querySelector('summary').textContent = COPY.details
}

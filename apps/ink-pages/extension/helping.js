// The Help dialog (#910): the parts of help.js with their keys, over whatever the page shows, so the open note stays as
// it is; and Learn More beside a failure that has a longer answer there. Everything is in the extension: no request.
import { COPY, helpPart } from './copy.js'
import { HELP, KEY_GROUPS, keyName } from './help.js'
import { keysShown, pressed } from './keys.js'

const $ = (id) => document.getElementById(id)
const element = (tag, properties = {}, ...children) => {
  const made = Object.assign(document.createElement(tag), properties)
  made.append(...children)
  return made
}
const IS_MAC = /mac/i.test(navigator.userAgentData?.platform || navigator.platform)

const row = (term, ...meaning) => element('div', { className: 'help-row' }, element('dt', { textContent: term }), element('dd', {}, ...meaning))

/** The keys of one group: what each does, and each way to press it. */
const keysOf = ({ title, names }) => [element('h4', { textContent: title }), element('dl', {}, ...names.map((name) =>
  row(keyName(name), ...keysShown(name, IS_MAC).flatMap((way, at) => [...(at > 0 ? [` ${COPY.helpOr} `] : []), element('span', { className: 'key', textContent: way })]))))]

function blockOf(block) {
  if (block.p) return [element('p', { textContent: block.p })]
  if (block.steps) return [element('ol', {}, ...block.steps.map((textContent) => element('li', { textContent })))]
  if (block.terms) return [element('dl', {}, ...block.terms.map(([term, meaning]) => row(term, meaning)))]
  return KEY_GROUPS.flatMap(keysOf)
}

/** The section of a part, whose title takes the focus when Help opens there. */
const sectionId = (id) => `help-${id}`

/** Opens Help, at the part `id` when one is given. */
export function openHelp(id = null) {
  const dialog = $('help')
  if (!dialog.open) dialog.showModal()
  if (id) show(id)
  else {
    $('help-body').scrollTop = 0
    $('help-done').focus()
  }
}

function show(id) {
  const title = $(sectionId(id)).querySelector('h3')
  title.scrollIntoView({ block: 'start' })
  title.focus({ preventScroll: true })
}

/** Makes the dialog, its buttons and its keys; `offered` are the buttons of the page that open it. */
export function startHelp(offered) {
  $('help-title').textContent = COPY.help
  $('help-done').textContent = COPY.done
  $('help-parts').setAttribute('aria-label', COPY.helpParts)
  $('help-list').append(...HELP.map(({ id, title }) => {
    const go = element('button', { type: 'button', className: 'link', textContent: title })
    go.addEventListener('click', () => show(id))
    return element('li', {}, go)
  }))
  $('help-body').append(...HELP.map(({ id, title, body }) => {
    const heading = element('h3', { textContent: title, tabIndex: -1, id: `${sectionId(id)}-title` })
    const section = element('section', { id: sectionId(id) }, heading, ...body.flatMap(blockOf))
    section.setAttribute('aria-labelledby', heading.id)
    return section
  }))
  $('help-done').addEventListener('click', () => $('help').close())
  for (const button of offered) {
    button.textContent = COPY.help
    button.setAttribute('aria-keyshortcuts', 'F1')
    button.addEventListener('click', () => openHelp())
  }
  addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || !pressed(event, 'help')) return
    // A field takes the sign as text; F1 is no text. Another dialog keeps the page as it is.
    if (event.key !== 'F1' && event.target.closest?.('input, select, textarea, [contenteditable]')) return
    if (document.querySelector('dialog[open]')) return
    event.preventDefault()
    openHelp()
  })
}

/** Puts `sentence` in `notice`, with Learn More after it when Help has its longer answer. */
export function sayIn(notice, sentence) {
  notice.textContent = sentence
  const old = notice.nextElementSibling
  if (old?.classList.contains('learn')) old.remove()
  const part = helpPart(sentence)
  if (!part) return
  const more = element('button', { type: 'button', className: 'learn', textContent: COPY.learnMore })
  more.addEventListener('click', () => openHelp(part))
  notice.after(more)
}

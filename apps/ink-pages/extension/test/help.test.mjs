// Help (#910). In Node: the one table of keys, which every handler reads; the parts of Help, the words they share with
// the page, the part of each failure with a longer answer, and the site's page made from them. Then in a real, headless
// Brave: Help over a note with the network off, its keys, and Learn More beside a failure.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/help.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { fragment } from '../../scripts/site-help.mjs'
import { CONNECTIONS, COPY, FAILURES, helpPart, LONGER } from '../copy.js'
import { HELP, KEY_GROUPS, keyName } from '../help.js'
import { KEYS, keysShown, pressed, pressedOf } from '../keys.js'
import { drive } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

const EXTENSION = path.join(import.meta.dirname, '..')
const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const press = (key, ...held) => ({ key, ctrlKey: held.includes('ctrl'), metaKey: held.includes('meta'), shiftKey: held.includes('shift'), altKey: held.includes('alt') })

test('a key counts with exactly its modifiers, whatever the case of its letter', () => {
  assert.equal(pressed(press('x', 'ctrl'), 'cut'), true)
  assert.equal(pressed(press('X', 'meta'), 'cut'), true, 'with Caps Lock')
  assert.equal(pressed(press('x', 'ctrl', 'shift'), 'cut'), false)
  assert.equal(pressed(press('x'), 'cut'), false)
  assert.equal(pressedOf(press('Z', 'ctrl', 'shift'), ['undo', 'redo']), 'redo')
  assert.equal(pressedOf(press('y', 'meta'), ['undo', 'redo']), null)
  assert.equal(pressed(press(' ', 'shift'), 'previousPage'), true)
  assert.equal(pressed(press('?', 'shift'), 'help') && pressed(press('?'), 'help'), true, 'Shift may be how a keyboard writes a sign')
  assert.equal(pressedOf(press('ArrowUp', 'shift', 'alt'), ['moveUp', 'larger']), 'larger')
})

test('the keys read as the computer names them, and a way it has no key for is left out', () => {
  assert.deepEqual([keysShown('cut', true), keysShown('cut', false)], [['⌘X'], ['Ctrl+X']])
  assert.deepEqual([keysShown('delete', true), keysShown('delete', false)], [['⌫'], ['Del']])
  assert.deepEqual([keysShown('larger', true)[0], keysShown('larger', false)[0]], ['⌥⇧↑', 'Shift+Alt+↑'])
  assert.deepEqual([keysShown('redo', true), keysShown('redo', false)], [['⇧⌘Z'], ['Ctrl+Shift+Z', 'Ctrl+Y']])
})

test('Help lists each key once, by a name, and no handler reads a key of its own', () => {
  const listed = KEY_GROUPS.flatMap(({ names }) => names)
  assert.deepEqual([...listed].sort(), Object.keys(KEYS).sort())
  for (const name of listed) assert.equal(typeof keyName(name), 'string', name)
  // Escape closes or empties what is open, Tab leaves a menu, and Shift and Alt change a drag: none is a command.
  const own = new Set(['Escape', 'Tab', 'Shift', 'Alt', 'F1'])
  for (const file of fs.readdirSync(EXTENSION).filter((name) => name.endsWith('.js') && name !== 'keys.js')) {
    const code = fs.readFileSync(path.join(EXTENSION, file), 'utf8')
    const read = [...code.matchAll(/event\.key [!=]== '([^']+)'/g)].map(([, key]) => key).filter((key) => !own.has(key))
    assert.deepEqual([file, read, /\}\[event\.key\]|\bevent\.code\b|event\.key\.toLowerCase/.test(code)], [file, [], false])
  }
  // The attributes that page.html writes by hand say the same keys.
  const html = fs.readFileSync(path.join(EXTENSION, 'page.html'), 'utf8')
  for (const name of ['undo', 'redo', 'print']) assert.equal(new RegExp(`id="${name}"[^>]*aria-keyshortcuts="([^"]+)"`).exec(html)[1], KEYS[name])
})

test('each part of Help has an id and a title of its own, and names states as the page does', () => {
  assert.equal(new Set(HELP.map(({ id }) => id)).size, HELP.length)
  const states = HELP.find(({ id }) => id === 'states').body.flatMap(({ terms = [] }) => terms.map(([term]) => term))
  const said = [COPY.sync({ is: 'synced', count: 0 }), COPY.sync({ is: 'sending', count: 2 }), COPY.sync({ is: 'waiting', count: 2 }), COPY.sync({ is: 'cannot', count: 0 }),
    COPY.sync({ is: 'waiting', download: true }), COPY.place(0, 1, 'computer').find(({ part }) => part === 'state').words]
  assert.equal(states.length, said.length)
  states.forEach((state, at) => assert.ok(said[at].includes(state), `${state}: ${said[at]}`))
  const text = JSON.stringify(HELP)
  for (const words of [CONNECTIONS.tablet.setUp, CONNECTIONS.cloud.setUp, CONNECTIONS.tablet.name, CONNECTIONS.cloud.name, COPY.exportNotes, COPY.downloads && 'Download a Copy']) {
    assert.ok(text.includes(words), words)
  }
})

test('each failure with a longer answer names a part of Help, and its sentence finds it', () => {
  const ids = new Set(HELP.map(({ id }) => id))
  for (const [group, kinds] of Object.entries(LONGER)) {
    const rows = CONNECTIONS[group]?.failures ?? FAILURES[group]
    for (const [kind, part] of Object.entries(kinds)) assert.deepEqual([kind, Object.hasOwn(rows, kind), ids.has(part)], [kind, true, true])
  }
  assert.equal(helpPart(COPY.connectionFailure('unreachable', 'tablet')), 'tablet')
  assert.equal(helpPart(COPY.connectionFailure('blocked', 'cloud')), 'cloud')
  assert.equal(helpPart(COPY.editFailure({ reason: 'changed' }, { name: 'Sample.note', route: 'tablet' })), 'both')
  assert.equal(helpPart(COPY.libraryFailure('full', 'Sample.note')), 'space')
  assert.equal(helpPart(COPY.connectionFailure('bad-code', 'tablet')), null, 'a sentence that says it all has no longer answer')
})

test('the site\'s help is the extension\'s, made from the same source', () => {
  const file = path.join(EXTENSION, '../../../site-source/fragments/help-ink-pages.html')
  assert.equal(fs.readFileSync(file, 'utf8'), fragment(), 'run node apps/ink-pages/scripts/site-help.mjs and build the site')
})

let page
before(async () => {
  if (inBrave.skip) return
  page = await drive(extension)
})
after(() => page?.brave.finish())

const isOpen = "document.getElementById('help').open"

test('Help opens over a note with no network, goes to a part, and Escape leaves the note as it was', inBrave, async () => {
  await page.choose(sample(WITH_WORDS).file)
  await page.until("document.querySelector('.sheet canvas')?.width > 0")
  await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  const asked = page.requests.length
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('?', 'shift')
  await page.until(isOpen)
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#help h3')].map(({ textContent }) => textContent)"), HELP.map(({ title }) => title))
  assert.equal(await page.evaluate("document.querySelectorAll('#help .key').length > 30"), true)
  await page.evaluate("[...document.querySelectorAll('#help-list button')].find(({ textContent }) => textContent === 'Keys').click()")
  assert.equal(await page.evaluate('document.activeElement.textContent'), 'Keys')
  // The part's title is at the top of what is seen, or the last parts are all in view.
  assert.equal(await page.evaluate(`(() => {
    const [body, title] = [document.getElementById('help-body'), document.activeElement].map((one) => one.getBoundingClientRect())
    return title.top >= body.top && title.bottom <= body.bottom
  })()`), true)
  assert.equal(page.requests.length, asked, 'Help asks for nothing')
  await page.press('Escape')
  await page.until(`!${isOpen}`)
  assert.equal(await page.evaluate("document.body.dataset.view"), 'reading')
  await page.evaluate("document.getElementById('reading-help').click()")
  await page.until(isOpen)
  assert.equal(await page.evaluate('document.activeElement.id'), 'help-done')
  await page.press('Escape')
  await page.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  // «?» typed in a field is text.
  await page.evaluate("document.getElementById('query').focus()")
  await page.press('?', 'shift')
  assert.equal(await page.evaluate(isOpen), false)
})

test('a failure with a longer answer has Learn More, which opens its part; the next sentence takes it away', inBrave, async () => {
  await page.reload("document.body.dataset.view === 'start'")
  await page.evaluate("document.getElementById('open-settings').click()")
  await page.until("document.querySelector('#connections button') !== null")
  await page.evaluate("[...document.querySelectorAll('#connections button')].find(({ textContent }) => textContent === 'Pair…').click()")
  await page.until("document.getElementById('setup').open")
  await page.evaluate("document.getElementById('setup-notice').nextElementSibling?.className !== 'learn' || (() => { throw new Error('no failure yet') })()")
  // Nothing answers at this address of a home network, so the tablet does not answer.
  await page.evaluate("Object.assign(document.getElementById('setup-field'), { value: '192.168.1.20' })")
  await page.evaluate("globalThis.fetch = async () => { throw new TypeError('no network in this test') }")
  await page.evaluate("document.getElementById('setup-go').click()")
  await page.until("document.getElementById('setup-notice').nextElementSibling?.className === 'learn'")
  assert.equal(await page.evaluate("document.getElementById('setup-notice').textContent"), CONNECTIONS.tablet.failures.unreachable)
  // A real key press: Brave closes with one Escape every dialog that no act of the person opened.
  await page.evaluate("document.querySelector('#setup .learn').focus()")
  await page.press('Enter')
  await page.until(isOpen)
  assert.equal(await page.evaluate('document.activeElement.textContent'), HELP.find(({ id }) => id === 'tablet').title)
  await page.press('Escape')
  await page.until(`!${isOpen}`)
  assert.equal(await page.evaluate("document.getElementById('setup').open"), true, 'the question under it stays')
  await page.evaluate("Object.assign(document.getElementById('setup-field'), { value: 'nothing' })")
  await page.evaluate("document.getElementById('setup-go').click()")
  await page.until(`document.getElementById('setup-notice').textContent === ${JSON.stringify(CONNECTIONS.tablet.failures['bad-address'])}`)
  assert.equal(await page.evaluate("document.querySelector('#setup .learn')"), null)
})

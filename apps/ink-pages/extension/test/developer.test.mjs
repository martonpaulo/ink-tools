// Developer Tools in Settings (#767). In Node: Detailed Logs end by themselves a day after the press, a detailed
// line keeps only codes and numbers, and the text of Export Logs, made of failures and steps that carry a marked
// note name, text and key, holds none of them (#908). In a headless Brave: while the switch is off no section is
// drawn and no line is kept; on, the section shows, Export Logs downloads the kept lines with no mark, Note
// Structure shows a kept note's pages and elements with none of its words; off again, the lines are gone.
//   INK_PAGES_EXTENSION=<build> node --test extension/test/developer.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { choiceOf, DETAILED_FOR, exportName, exportText, LOG_MAX_LINES } from '../developer.js'
import { failureLines, stepLine } from '../log.js'
import { SaveError } from '../save.js'
import { drive } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

/** A note name, a text of a note and a key that the test marks, so a line that holds one is found. */
const MARK = 'Marked Name 7Q4'
const KEY = '5f0c2a9e-1b7d-4c3e-9a8f-2d6b1e7c4a90'
const MARKED = [`${MARK}.note`, `/Note/Tests/${MARK}.note`, `the words «${MARK}»`, KEY]
const FACTS = { version: '0.1.0', browser: 'Brave', system: 'Linux' }
const NOW = Date.UTC(2026, 11, 30, 8)
const SECOND = 1000

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer', timeout: 120_000 }

test('Detailed Logs end by themselves one day after the press, and never while the switch is off', () => {
  assert.deepEqual(choiceOf(null, NOW), { show: false, detailed: false, until: null })
  const on = { show: true, detailedUntil: NOW + DETAILED_FOR }
  assert.deepEqual(choiceOf(on, NOW), { show: true, detailed: true, until: NOW + DETAILED_FOR })
  assert.equal(choiceOf(on, NOW + DETAILED_FOR - SECOND).detailed, true)
  assert.equal(choiceOf(on, NOW + DETAILED_FOR).detailed, false)
  assert.equal(choiceOf({ ...on, show: false }, NOW).detailed, false)
  assert.equal(choiceOf({ show: true, detailedUntil: 'tomorrow' }, NOW).detailed, false)
})

test('a detailed line keeps codes, numbers and booleans, and no name, text, path or key', () => {
  const facts = { kind: 'refused', route: 'tablet', reason: 'refused-before', send: 120, whole: true }
  assert.equal(stepLine('send', facts), 'step: send kind=refused route=tablet reason=refused-before send=120 whole=true')
  for (const marked of MARKED) {
    const line = stepLine(marked, { reason: marked, [marked]: 1, note: KEY, size: Number.NaN })
    assert.ok(!line.includes(MARK) && !line.includes(KEY) && !line.includes('Tests'), line)
    assert.equal(line, 'step: unnamed')
  }
})

test('the exported text holds no note name, text or key, of a failure or of a step', () => {
  const kept = MARKED.flatMap((marked, at) => [
    { at: NOW + at, line: failureLines(new SaveError('notSent', new Error(`could not send ${marked}`))).join('\n') },
    { at: NOW + at, line: stepLine('send', { kind: 'sent', reason: marked, why: marked }) },
  ])
  const text = exportText(FACTS, kept, NOW)
  for (const marked of [MARK, KEY]) assert.ok(!text.includes(marked), `the export holds ${marked}`)
  const lines = text.split('\n')
  assert.deepEqual(lines.slice(0, 4), ['Ink Pages 0.1.0', 'Brave on Linux', 'Exported 2026-12-30T08:00:00.000Z', `${kept.length} lines`])
  assert.ok(lines.some((line) => line.endsWith('ink-pages: SaveError notSent')))
  assert.match(exportName(NOW), /^ink-pages-logs-\d{8}-\d{6}\.txt$/)
})

// MARK: In Brave

let page

/** Runs `body` in the page with the extension's modules at hand, and gives back its value. */
const inPage = (body) => page.evaluate(`(async () => {
  const [developer, log, store] = await Promise.all(['developer', 'log', 'store'].map((name) => import(\`./\${name}.js\`)))
  const kept = () => store.transaction(['logs'], 'readonly', ({ logs }) => store.answer(logs.getAll()))
  ${body}
})()`)
/** Writes a failure and a step that carry the marks, as the page would, and waits until they could be kept. */
const writeMarked = () => inPage(`
  log.logFailure(new Error(${JSON.stringify(MARKED.join(' '))}))
  log.logStep('send', { kind: 'sent', reason: ${JSON.stringify(MARK)}, note: ${JSON.stringify(KEY)}, send: 12 })
  await log.keptAll()
  return (await kept()).map(({ line }) => line)`)

before(async () => {
  if (inBrave.skip) return
  page = await drive(extension)
  await page.choose(sample(WITH_WORDS).file)
  await page.until(`document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await page.evaluate("document.getElementById('open-settings').click()")
  await page.until("document.body.dataset.view === 'settings' && !document.getElementById('show-developer').disabled")
})
after(async () => {
  await page?.brave.finish()
})

test('in Brave: off at first, nothing of it shows and nothing is kept', inBrave, async () => {
  assert.equal(await page.evaluate("document.getElementById('show-developer').checked"), false)
  assert.equal(await page.evaluate("document.querySelector('label[for=show-developer]').textContent.trim()"), COPY.developer.show)
  assert.equal(await page.evaluate("document.getElementById('developer').hidden && document.getElementById('developer').childElementCount"), 0)
  assert.deepEqual(await writeMarked(), [])
})

test('in Brave: on, the section shows; Detailed Logs keep steps until a day passed; the export holds no mark', inBrave, async () => {
  await page.evaluate("document.getElementById('show-developer').click()")
  await page.until("!document.getElementById('developer').hidden && document.getElementById('developer-export')")
  assert.equal(await page.evaluate("document.getElementById('developer-title').textContent"), COPY.developer.section)
  // On, but Detailed Logs off: the failure is kept, the step is not.
  let lines = await writeMarked()
  assert.equal(lines.length, 1)
  assert.match(lines[0], /^ink-pages: Error$/m)
  await page.evaluate("document.getElementById('developer-detailed').click()")
  await page.until(`document.getElementById('developer-detailed-note').textContent.includes('On until')`)
  lines = await writeMarked()
  assert.ok(lines.includes('step: send kind=sent send=12'), lines.join('\n'))
  // Pressed long ago, at the clock's start, Detailed Logs are off now, with nothing run to stop them.
  assert.equal(await inPage(`await developer.turnDetailedLogs(true, 0)
    return (await developer.developerTools()).detailed`), false)
  const before = (await writeMarked()).filter((line) => line.startsWith('step:')).length
  assert.equal(before, 1)

  const text = await page.evaluate(`new Promise((done) => {
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      HTMLAnchorElement.prototype.click = click
      fetch(this.href).then((answer) => answer.text()).then((text) => done({ name: this.download, text }))
    }
    document.getElementById('developer-export').click()
  })`)
  assert.match(text.name, /^ink-pages-logs-\d{8}-\d{6}\.txt$/)
  for (const marked of [MARK, KEY, WITH_WORDS]) assert.ok(!text.text.includes(marked), `the export holds ${marked}`)
  assert.ok(text.text.includes('ink-pages: Error') && text.text.includes('step: send kind=sent send=12'))
  await page.until(`document.getElementById('developer-export-note').textContent === ${JSON.stringify(COPY.developer.exported(''))} + ${JSON.stringify(text.name)}`)
  assert.ok(LOG_MAX_LINES > lines.length)
})

test('in Brave: Note Structure shows the pages and elements of a kept note, and none of its words', inBrave, async () => {
  await page.evaluate("document.getElementById('developer-structure-show').click()")
  await page.until("document.getElementById('developer-structure')?.open")
  const shown = await page.evaluate(`({
    title: document.getElementById('developer-structure-title').textContent,
    pages: [...document.querySelectorAll('#developer-structure-pages > li')].map((item) => item.firstChild.textContent),
    elements: document.querySelectorAll('#developer-structure-pages li li').length,
  })`)
  assert.equal(shown.title, COPY.developer.structureTitle(`${WITH_WORDS}.note`))
  assert.ok(shown.pages.length > 0 && shown.pages.every((line) => /^Page \d+: [\d,]+ × [\d,]+ pixels, /.test(line)), shown.pages.join('\n'))
  assert.ok(shown.elements > 0)
  // Every recognized line the note's words hold: none of them is in the dialog.
  const words = await inPage(`const all = await store.transaction(['words'], 'readonly', ({ words }) => store.answer(words.getAll()))
    const strings = (value) => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.entries(value).flatMap(([name, inner]) => name === 'id' ? [] : strings(inner)) : []
    return strings(all).filter((line) => line.trim().length > 3)`)
  assert.ok(words.length > 0, 'the sample has recognized words')
  const dialogText = await page.evaluate("document.getElementById('developer-structure').textContent")
  for (const word of words) assert.ok(!dialogText.includes(word), `the structure shows the word ${word}`)
  await page.press('Escape')
  await page.until("!document.getElementById('developer-structure').open")
})

test('in Brave: Turn Off hides the section, turns Detailed Logs off and removes the kept lines', inBrave, async () => {
  await page.evaluate("document.getElementById('developer-turn-off').click()")
  await page.until("document.getElementById('developer').hidden && !document.getElementById('show-developer').checked")
  assert.equal(await page.evaluate("document.activeElement.id"), 'show-developer')
  assert.deepEqual(await inPage('return kept()'), [])
  assert.deepEqual(await inPage('return developer.developerTools()'), { show: false, detailed: false, until: null })
  assert.deepEqual(await writeMarked(), [])
})

test('in Brave: turning the tools off while lines are being kept leaves no line kept (#767)', inBrave, async () => {
  assert.deepEqual(await inPage(`await developer.showDeveloperTools(true)
    // The keep starts first; the switch is turned off before it ends.
    const keeping = developer.keepLines(['ink-pages: Error'])
    await developer.showDeveloperTools(false)
    await keeping
    return kept()`), [])
})

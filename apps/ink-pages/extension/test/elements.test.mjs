// Choosing any element with the keyboard (#916). In Node, over the built reader: a page's stops hold each element once,
// in reading order, with the words of their line. In a real, headless Brave: Enter, Tab, Shift+Tab and Shift+Enter go
// over them, each is said with its kind, its words or strokes and its place, the focus stays seen and at its place after
// a command, and the page still passes the names check of a screen reader.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/elements.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { drive } from './driver.mjs'
import { sample, samples, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const needsBuild = { skip: !extension && 'no build: make extension' }
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** A sample of one page with ink the shared writer can delete (download.test.mjs). */
const INK = 'erase-n5-20260016-all-mechanisms'

test('the stops of every sample page hold each of its elements once', needsBuild, () => {
  let pages = 0
  for (const { name, bytes } of samples) {
    for (const page of reader.open(bytes).pages.keys()) {
      if (reader.unselectable(page)) continue
      const stops = reader.stops(page)
      const numbers = reader.elements(page).map(({ number }) => number)
      assert.deepEqual(stops.flatMap(({ ids }) => ids).sort((one, other) => one - other), numbers.sort((one, other) => one - other), `${name} page ${page + 1}`)
      pages += 1
    }
  }
  assert.ok(pages > 10, `${pages} pages read`)
})

test('a written line is one stop with its words, in the order of the lines', needsBuild, () => {
  const { words } = reader.open(sample(WITH_WORDS).bytes)
  const read = reader.stops(0).filter(({ words: line }) => line !== null)
  assert.ok(read.length > 1)
  assert.deepEqual(read.map(({ words: line }) => line), words[0].filter((line) => read.some((stop) => stop.words === line)))
  assert.ok(read.some(({ ids }) => ids.length > 1), 'many strokes are one stop')
})

test('the place of an element is said by thirds of its page', () => {
  assert.deepEqual([COPY.elementPlace(0, 0), COPY.elementPlace(2, 1), COPY.elementPlace(1, 1), COPY.elementPlace(1, 2)], ['top left', 'middle right', 'center', 'bottom center'])
  assert.equal(COPY.element({ kind: 'handwriting', words: 'to do', count: 7 }, 'top left', 0, 0, 3), 'Handwriting “to do”, 7 strokes, top left of page 1. 1 of 3.')
  assert.equal(COPY.element({ kind: 'handwriting', words: null, count: 1 }, 'center', 1, 1, 3), 'Handwriting with no recognized words, 1 stroke, center of page 2. 2 of 3.')
  assert.equal(COPY.element({ kind: 'picture', words: null, count: 1 }, 'center', 0, 2, 3), 'Picture, center of page 1. 3 of 3.')
})

let page
before(async () => {
  if (inBrave.skip) return
  page = await drive(extension)
})
after(() => page?.brave.finish())

async function openNote(name) {
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(sample(name).file)
  await page.until(`document.getElementById('name').textContent === '${name}.note' && document.querySelector('.sheet canvas').width > 0`)
  await page.evaluate("document.getElementById('pages').focus()")
}
const says = (start) => page.until(`document.getElementById('selection-said').textContent.startsWith(${JSON.stringify(start)})`)
const boxes = () => page.evaluate("document.querySelectorAll('.chosen .box').length")
/** What is said of stop `at` of `stops` on page `on`, up to its place. */
const saying = ({ kind, words, ids }) => COPY.element({ kind, words, count: ids.length }, '|', 0, 0, 1).split(', |')[0]
const focused = () => page.evaluate(`(() => {
  const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(document.activeElement)
  return { id: document.activeElement.id, seen: (outlineStyle !== 'none' && parseFloat(outlineWidth) > 0) || boxShadow !== 'none' }
})()`)

test('Enter selects the first element, Tab and Shift+Tab go over them in reading order, and each is said', inBrave, async () => {
  reader.open(sample(WITH_WORDS).bytes)
  const stops = reader.stops(0)
  await openNote(WITH_WORDS)
  await page.press('Enter')
  await says(saying(stops[0]))
  await page.until(`document.querySelectorAll('.chosen .box').length === ${stops[0].ids.length}`)
  for (const [at, stop] of stops.slice(1, 6).entries()) {
    await page.press('Tab')
    await says(saying(stop))
    assert.match(await page.evaluate("document.getElementById('selection-said').textContent"), new RegExp(` of page 1\\. ${at + 2} of ${stops.length}\\.$`))
    assert.deepEqual(await focused(), { id: 'pages', seen: true })
  }
  await page.press('Tab', 'shift')
  await says(saying(stops[Math.min(5, stops.length - 1) - 1]))
  await page.press('Enter', 'shift')
  await page.until(`document.getElementById('selection-said').textContent.endsWith(' selected.')`)
  assert.ok(await boxes() > stops[Math.min(5, stops.length - 1) - 1].ids.length)
})

test('Escape clears the selection, Tab then leaves the pages, and Shift+Tab before the first element stays', inBrave, async () => {
  await openNote(WITH_WORDS)
  await page.press('Enter')
  await says('')
  await page.until("document.querySelectorAll('.chosen .box').length > 0")
  await page.press('Tab', 'shift')
  await says(COPY.firstElement)
  await page.press('Escape')
  await page.until("document.querySelectorAll('.chosen .box').length === 0")
  await page.press('Tab')
  await page.until("document.activeElement.id !== 'pages'")
})

test('Tab goes on over the pages, and after a deletion Enter selects what is at the same place', inBrave, async () => {
  const { bytes } = sample(INK)
  const { pages } = reader.open(bytes)
  const each = [...pages.keys()].map((at) => reader.stops(at))
  await openNote(INK)
  await page.evaluate("import('./editing.js').then(({ turnOnEditing }) => turnOnEditing())")
  await page.until("(await (await import('./library.js')).listNotes()).length > 0")
  // The first stop of ink alone whose strokes the writer deletes.
  const at = each[0].findIndex(({ kind, ids }) => kind === 'handwriting' && reader.open(bytes) && reader.copy([{ target: reader.target(0, ids), effect: 'removed' }]).refused.length === 0)
  assert.ok(at >= 0, 'a line of this sample can be deleted')
  await page.press('Enter')
  await says(saying(each[0][0]))
  for (let step = 1; step <= at; step += 1) {
    await page.press('Tab')
    await says(saying(each[0][step]))
  }
  await page.press('Delete')
  await says(COPY.removed(each[0][at].ids.length, 0).split('.')[0])
  assert.deepEqual(await focused(), { id: 'pages', seen: true })
  await page.press('Enter')
  const next = Math.min(at, each[0].length - 2)
  await page.until(`document.getElementById('selection-said').textContent.endsWith('${next + 1} of ${each[0].length - 1}.')`)
  // From the last element of a page to the first of the next page that has one.
  const later = each.findIndex((stops, on) => on > 0 && stops.length > 0)
  if (later < 0) return
  for (let step = next; step < each[0].length - 1; step += 1) await page.press('Tab')
  await page.until(`document.getElementById('selection-said').textContent.includes('of page ${later + 1}.')`)
})

test('the page passes the names check of a screen reader while an element is selected', inBrave, async () => {
  await openNote(WITH_WORDS)
  await page.press('Enter')
  await page.until("document.querySelectorAll('.chosen .box').length > 0")
  const { nodes } = await page.send('Accessibility.getFullAXTree')
  const shown = nodes.filter(({ ignored }) => !ignored)
  for (const { role, name } of shown) {
    if (['button', 'combobox', 'searchbox', 'menuitem', 'checkbox', 'image', 'img', 'region', 'navigation'].includes(role?.value)) assert.ok(name?.value, `a ${role.value} with no name`)
  }
  assert.ok(shown.some(({ role, name }) => role?.value === 'status' && name !== undefined) || shown.some(({ role }) => role?.value === 'status'), 'what is selected is said')
})

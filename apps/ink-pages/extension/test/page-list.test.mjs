// Several pages selected in the page list (#920). In Node, the reader's `pagePick`, the core's `PageListSelection`;
// then the page in a real, headless Brave with a throwaway profile: a click, Shift and the platform's key, the keys,
// the count said, and the PDF of the selected pages. Nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/page-list.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { catchDownloads, downloadsOf, driveFakeCopy, leave, openCopied } from './driver.mjs'
import { sample } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** A note of four pages. */
const FOUR = 'content'
/** The platform's key, as the driver's `press` names it: Command on a Mac, Control elsewhere. */
const KEY = process.platform === 'darwin' ? 'meta' : 'control'

// MARK: The reader, in Node

test('the reader selects one page, a range from the anchor, one page more or less, and every page (#920)', needsBuild, () => {
  const none = { pageCount: 5, pages: [], anchor: null }
  const one = reader.pagePick(none, 'only', 1)
  assert.deepEqual(one, { pageCount: 5, pages: [1], anchor: 1 })
  assert.deepEqual(reader.pagePick(one, 'range', 3).pages, [1, 2, 3])
  const toggled = reader.pagePick(reader.pagePick(one, 'range', 3), 'toggle', 2)
  assert.deepEqual(toggled, { pageCount: 5, pages: [1, 3], anchor: 2 })
  assert.deepEqual(reader.pagePick(toggled, 'all', null), { pageCount: 5, pages: [0, 1, 2, 3, 4], anchor: 2 })
  assert.deepEqual(reader.pagePick(one, 'only', 9), one, 'a page outside the note changes nothing')
  assert.throws(() => reader.pagePick(one, 'every', 1), { kind: 'damaged' })
})

// MARK: The page, in Brave

let page, folder

before(async () => {
  if (inBrave.skip) return
  ({ page, folder } = await driveFakeCopy(extension, 'ink-pages-page-list-', [sample(FOUR)]))
})
after(() => leave(page, folder))

/** A click on page `index` of the list, from 0, with the keys `held`, as the pointer gives it. */
const clickPage = (index, held = {}) => page.evaluate(`document.querySelectorAll('#list button')[${index}]
  .dispatchEvent(new MouseEvent('click', { bubbles: true, ...${JSON.stringify(held)} }))`)
const picked = () => page.evaluate("[...document.querySelectorAll('#list button')].flatMap((button, at) => (button.hasAttribute('data-picked') ? [at] : []))")
const said = () => page.evaluate("document.getElementById('pages-said').textContent")
const platformKey = process.platform === 'darwin' ? { metaKey: true } : { ctrlKey: true }

test('a click selects and shows one page; Shift adds the pages between and the platform key one more or less, and the view stays', inBrave, async () => {
  await openCopied(page, folder, FOUR)
  await page.until("document.querySelectorAll('#list button').length === 4")
  await clickPage(1)
  await page.until("/^Page 2 of 4/.test(document.getElementById('place').textContent)")
  assert.deepEqual(await picked(), [], 'one page selected shows as the current page alone')
  await clickPage(3, { shiftKey: true })
  await page.until("document.querySelectorAll('#list button[data-picked]').length === 3")
  assert.deepEqual(await picked(), [1, 2, 3])
  assert.equal(await said(), COPY.pagesSelected(3))
  assert.match(await page.evaluate("document.getElementById('place').textContent"), /^Page 2 of 4/, 'a Shift click leaves the view')
  const label = await page.evaluate("document.querySelectorAll('#list button')[2].getAttribute('aria-label')")
  assert.ok(label.startsWith(`${COPY.page(2)}, ${COPY.pageSelected}`), label)
  await clickPage(2, platformKey)
  await page.until("document.querySelectorAll('#list button[data-picked]').length === 2")
  assert.deepEqual(await picked(), [1, 3])
  assert.equal(await said(), COPY.pagesSelected(2))
  await clickPage(0)
  await page.until("document.querySelectorAll('#list button[data-picked]').length === 0")
  assert.equal(await said(), '')
})

test('the keys do the same: Shift with an arrow, Select All in the list, and Escape', inBrave, async () => {
  await openCopied(page, folder, FOUR)
  await page.until("document.querySelectorAll('#list button').length === 4")
  await page.evaluate("document.querySelectorAll('#list button')[0].focus()")
  await page.press('ArrowDown', 'shift')
  await page.press('ArrowDown', 'shift')
  await page.until("document.querySelectorAll('#list button[data-picked]').length === 3")
  assert.deepEqual(await picked(), [0, 1, 2])
  await page.press('Escape')
  await page.until("document.querySelectorAll('#list button[data-picked]').length === 0")
  await page.press('a', KEY)
  await page.until("document.querySelectorAll('#list button[data-picked]').length === 4")
  assert.equal(await said(), COPY.pagesSelected(4))
  assert.equal(await page.evaluate("document.querySelectorAll('#pages .chosen:not(:empty)').length"), 0, 'Select All in the list selects no ink')
})

test('Download a Copy offers the selected pages as a PDF only while several are selected, and it holds those pages', inBrave, async () => {
  await openCopied(page, folder, FOUR)
  await page.until("document.querySelectorAll('#list button').length === 4")
  const offered = () => page.evaluate("!document.querySelector('[data-download=selectedPdf]').hidden")
  assert.equal(await offered(), false)
  await clickPage(0)
  await clickPage(2, platformKey)
  await page.until("document.querySelectorAll('#list button[data-picked]').length === 2")
  assert.equal(await offered(), true)
  await catchDownloads(page)
  await page.evaluate("document.querySelector('[data-download=selectedPdf]').click()")
  await page.until('globalThis.downloads.length === 1', 60_000)
  const [{ download, bytes }] = await downloadsOf(page)
  assert.equal(download, COPY.exportName(FOUR, 'pdf'))
  const text = Buffer.from(bytes).toString('latin1')
  assert.match(text, /\/Type \/Pages \/Kids \[[^\]]*\] \/Count 2 >>/, 'two pages, the selected ones')
})

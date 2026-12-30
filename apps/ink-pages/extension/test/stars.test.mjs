// The Stars view of the side list (#349). In Node, the reader's five-star marks of the sample notes; then the page in
// a real, headless Brave with a throwaway profile: each mark with its page and picture, a click and the keys, a note
// with none, and one whose marks cannot be read. Nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/stars.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { driveFakeCopy, openCopied, leave } from './driver.mjs'
import { sample, samples, withRecord } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** The tablet's note with one five-star mark, drawn beside its shapes, and a note of shapes with none. */
const [STARRED, NONE] = ['blank-a6x-3.15.27-shapes-rtr', 'shapes-tablet']
/** The star's ink on the first page of `STARRED`, in page pixels, as NoteFormat's CorpusTests reads it. */
const STAR = { left: 380, top: 666, right: 473, bottom: 755 }
const WHITE = 255
/** The shapes note with its second element broken, so that no element of its first page can be read. */
const BROKEN = 'broken-shapes'

// MARK: The reader, in Node

test('the reader gives each five-star mark its page, the box of its ink, the band it marks and that band\'s picture', needsBuild, () => {
  const { pages } = reader.open(sample(STARRED).bytes)
  const [star, ...more] = reader.stars()
  assert.deepEqual(more, [], 'the note holds one mark')
  assert.equal(star.page, 0)
  assert.deepEqual(star.box, STAR)
  const half = (STAR.bottom - STAR.top) / 2
  assert.deepEqual(star.line, { left: 0, right: pages[0].width, top: Math.floor(STAR.top - half), bottom: Math.ceil(STAR.bottom + half) })
  assert.equal(star.words, null, 'the tablet recognized no word there')
  const pixels = reader.starPicture(0)
  assert.equal(pixels.length, (star.line.right - star.line.left) * (star.line.bottom - star.line.top))
  assert.ok(pixels.some((gray) => gray < WHITE), 'the band shows the star\'s ink')
  assert.throws(() => reader.starPicture(1), { kind: 'damaged' })
  reader.open(sample(NONE).bytes)
  assert.deepEqual(reader.stars(), [])
  reader.open(withRecord(NONE, 1, 'broken'))
  assert.throws(() => reader.stars(), { kind: 'damaged' }, 'a page whose elements cannot be read fails, never a mark left out')
})

test('every sample gives marks by page, then from the top, each band inside its page and around its mark', needsBuild, () => {
  let seen = 0
  for (const { name, bytes } of samples) {
    const { pages } = reader.open(bytes)
    const stars = reader.stars()
    for (const [index, { page, box, line }] of stars.entries()) {
      const { width, height } = pages[page]
      assert.ok(line.left === 0 && line.right === width && line.top >= 0 && line.bottom <= height, name)
      assert.ok(line.top <= box.top && line.bottom >= box.bottom, name)
      const before = stars[index - 1]
      assert.ok(!before || before.page < page || (before.page === page && before.box.top <= box.top), name)
      seen += 1
    }
  }
  assert.equal(seen, 1, 'one sample holds one mark')
})

// MARK: The page, in Brave

let page, folder

before(async () => {
  if (inBrave.skip) return
  ({ page, folder } = await driveFakeCopy(extension, 'ink-pages-stars-', [sample(STARRED), sample(NONE)]))
  fs.writeFileSync(path.join(folder, 'extension', `${BROKEN}.note`), withRecord(NONE, 1, 'broken'))
})
after(() => leave(page, folder))

const open = (name) => openCopied(page, folder, name)

/** Shows the Stars view, as a pick in the list's menu does. */
const showStars = () => page.evaluate(`(() => {
  const menu = document.getElementById('side-view')
  menu.value = 'stars'
  menu.dispatchEvent(new Event('change'))
})()`)

const listed = () => page.evaluate(`[...document.querySelectorAll('#stars button')].map((button) => ({
  label: button.getAttribute('aria-label'), current: button.getAttribute('aria-current'), tab: button.tabIndex,
  on: button.querySelector('.on').textContent,
  inked: (() => {
    const canvas = button.querySelector('canvas')
    if (!canvas || canvas.width === 0) return false
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    for (let at = 0; at < data.length; at += 4) if (data[at] < ${WHITE}) return true
    return false
  })(),
}))`)

test('the Stars view lists each mark with its page and the picture of the line it marks; a click and the keys go to it', inBrave, async () => {
  await open(STARRED)
  await showStars()
  await page.until("document.querySelectorAll('#stars canvas').length === 1 && document.querySelector('#stars canvas').width > 0")
  assert.ok(await page.evaluate("document.getElementById('list').hidden && !document.getElementById('stars').hidden"), 'the pages give their place to the Stars')
  assert.equal(await page.evaluate("document.getElementById('side-title').textContent"), COPY.starsTitle)
  assert.equal(await page.evaluate("document.getElementById('toggle').title"), COPY.starList)
  assert.equal(await page.evaluate("document.getElementById('side-note').hidden"), true)
  const [star] = await listed()
  assert.deepEqual(star, { label: COPY.starMark(null, 0), current: null, tab: 0, on: COPY.page(0), inked: true })
  assert.ok(await page.evaluate("document.querySelector('#stars canvas').width <= document.querySelector('#stars canvas').clientWidth * 2 + 1"),
    'the picture is made no larger than the list shows it')

  await page.evaluate("document.querySelector('#stars button').click()")
  await page.until("document.querySelector('#stars button').getAttribute('aria-current') === 'true'")
  assert.match(await page.evaluate("document.getElementById('place').textContent"), /^Page 1 of /)
  // The keys: from the page view, Tab reaches the list's one mark; Home and End stay on it and show it.
  await page.evaluate("document.querySelector('#stars button').focus()")
  for (const key of ['End', 'Home', 'ArrowDown', 'ArrowUp']) {
    await page.press(key)
    assert.equal(await page.evaluate("document.activeElement === document.querySelector('#stars button')"), true, key)
  }
})

test('a note with no star says so, and one whose marks cannot be read says so and still shows its pages', inBrave, async () => {
  await open(NONE)
  await showStars()
  await page.until(`document.getElementById('side-note').textContent === ${JSON.stringify(COPY.noStars)}`)
  assert.equal(await page.evaluate("document.querySelectorAll('#stars li').length"), 0)
  await open(BROKEN)
  await showStars()
  await page.until(`document.getElementById('side-note').textContent === ${JSON.stringify(COPY.starsFailed)}`)
  assert.equal(await page.evaluate("document.querySelectorAll('#pages .page').length"), 1)
  // Find's results take the list's place, and the view comes back when Find is cleared.
  await page.evaluate(`(() => { const box = document.getElementById('query'); box.value = 'a'; box.dispatchEvent(new Event('input')) })()`)
  await page.until("!document.getElementById('results').hidden && document.getElementById('side-view').hidden")
  await page.evaluate(`(() => { const box = document.getElementById('query'); box.value = ''; box.dispatchEvent(new Event('input')) })()`)
  await page.until("document.getElementById('results').hidden && !document.getElementById('stars').hidden")
})

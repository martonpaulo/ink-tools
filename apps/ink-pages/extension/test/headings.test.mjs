// The Headings view of the side list (#331). In Node, the reader's Headings of the sample notes; then the page in a
// real, headless Brave with a throwaway profile: the levels, the picture of a Heading with no recognized words, a click
// and the keys, a note with none, and a changed note. Nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/headings.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { driveFakeCopy, leave } from './driver.mjs'
import { sample, samples } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** The tablet's own note of four Headings on one page, and a note of three pages whose second holds four. */
const [TABLET, LATER] = ['headings-tablet', 'heading-n5-20260016-backgrounds-marker']
/** A note of three pages with no Heading, and one whose Headings cannot be read. */
const [NONE, DAMAGED] = ['templates', 'test-a5x-20220011-old-pen-ids']
const WHITE = 255

// MARK: The reader, in Node

test('the reader gives each Heading its page, its level and its box, by page and from the top, and the picture of its handwriting', needsBuild, () => {
  reader.open(sample(TABLET).bytes)
  const headings = reader.headings()
  assert.deepEqual(headings.map(({ page }) => page), [0, 0, 0, 0])
  assert.deepEqual(headings.map(({ level }) => level), [1, 3, 4, 2])
  assert.deepEqual(headings.map(({ box }) => box.top), [293, 593, 893, 1193])
  for (const [index, { box, words }] of headings.entries()) {
    assert.equal(words, null, 'the tablet recognized no word in these Headings')
    const pixels = reader.headingPicture(index)
    assert.equal(pixels.length, (box.right - box.left) * (box.bottom - box.top))
    assert.ok(pixels.some((grey) => grey < WHITE), `Heading ${index + 1} has ink`)
  }
  reader.open(sample(NONE).bytes)
  assert.deepEqual(reader.headings(), [])
  reader.open(sample(DAMAGED).bytes)
  assert.throws(() => reader.headings(), { kind: 'damaged' })
})

test('every sample gives Headings whose levels are 1 to 4 and whose boxes are on their page', needsBuild, () => {
  let seen = 0
  for (const { name, bytes } of samples) {
    let pages, headings
    try {
      ({ pages } = reader.open(bytes))
      headings = reader.headings()
    } catch {
      continue
    }
    for (const { page, level, box } of headings) {
      assert.ok(level >= 1 && level <= 4, `${name}: level ${level}`)
      assert.ok(box.left >= 0 && box.top >= 0 && box.right <= pages[page].width && box.bottom <= pages[page].height, name)
      seen += 1
    }
  }
  assert.ok(seen >= 12, `${seen} Headings`)
})

// MARK: The page, in Brave

let page, folder

before(async () => {
  if (inBrave.skip) return
  ({ page, folder } = await driveFakeCopy(extension, 'ink-pages-headings-', [sample(TABLET), sample(LATER), sample(NONE), sample(DAMAGED)]))
})
after(() => leave(page, folder))

async function open(name) {
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(path.join(folder, 'extension', `${name}.note`))
  await page.until(`document.getElementById('name').textContent === '${name}.note'`)
}

/** Shows the Headings view, as a pick in the list's menu does. */
const showHeadings = () => page.evaluate(`(() => {
  const menu = document.getElementById('side-view')
  menu.value = 'headings'
  menu.dispatchEvent(new Event('change'))
})()`)

const listed = () => page.evaluate(`[...document.querySelectorAll('#headings button')].map((button) => ({
  label: button.getAttribute('aria-label'), current: button.getAttribute('aria-current'), tab: button.tabIndex,
  indent: parseFloat(getComputedStyle(button).paddingInlineStart),
  inked: (() => {
    const canvas = button.querySelector('canvas')
    if (!canvas || canvas.width === 0) return false
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    for (let at = 0; at < data.length; at += 4) if (data[at] < ${WHITE}) return true
    return false
  })(),
}))`)

test('the Headings view lists each Heading indented by its level, with the picture of its handwriting when it has no words', inBrave, async () => {
  await open(TABLET)
  await showHeadings()
  await page.until("document.querySelectorAll('#headings button').length === 4 && !document.getElementById('headings').hidden")
  assert.ok(await page.evaluate("document.getElementById('list').hidden"), 'the pages give their place to the Headings')
  await page.until("[...document.querySelectorAll('#headings canvas')].every((canvas) => canvas.width > 0)")
  const headings = await listed()
  assert.deepEqual(headings.map(({ label }) => label), [1, 3, 4, 2].map((level) => COPY.heading(level, null, 0)))
  assert.ok(headings.every(({ inked }) => inked), 'each picture shows ink')
  const [one, three, four, two] = headings.map(({ indent }) => indent)
  assert.ok(one < two && two < three && three < four, `indents ${[one, two, three, four]}`)
  assert.equal(await page.evaluate("document.getElementById('side-title').textContent"), COPY.headingsTitle)
})

test('a click on a Heading shows its place and marks it as the current section; the keys move in the list', inBrave, async () => {
  await open(LATER)
  await showHeadings()
  await page.until("document.querySelectorAll('#headings button').length === 4")
  const before = await listed()
  assert.ok(before.every(({ current }) => current === null), 'the first page holds no Heading')
  assert.equal(before[0].tab, 0, 'Tab still reaches the list before the first section')
  await page.evaluate("document.querySelectorAll('#headings button')[2].click()")
  await page.until("document.querySelectorAll('#headings button')[2].getAttribute('aria-current') === 'true'")
  assert.match(await page.evaluate("document.getElementById('place').textContent"), /^Page 2 of 3/)
  const shown = await page.evaluate(`(() => {
    const view = document.getElementById('pages')
    const sheet = document.querySelectorAll('#pages .sheet')[1]
    const width = Number(sheet.parentElement.style.getPropertyValue('--width'))
    return { top: view.scrollTop, height: view.clientHeight, heading: sheet.offsetTop + 1016 * sheet.clientWidth / width }
  })()`)
  assert.ok(shown.heading >= shown.top && shown.heading <= shown.top + shown.height / 3, 'the Heading is near the top of the view')

  // The keys: Arrow Down goes to the next Heading and shows it, Home to the first.
  await page.evaluate("document.querySelectorAll('#headings button')[2].focus()")
  await page.press('ArrowDown')
  await page.until("document.querySelectorAll('#headings button')[3].getAttribute('aria-current') === 'true'")
  assert.equal(await page.evaluate("document.activeElement === document.querySelectorAll('#headings button')[3]"), true)
  await page.press('Home')
  await page.until("document.querySelectorAll('#headings button')[0].getAttribute('aria-current') === 'true'")
  assert.equal(await page.evaluate("document.activeElement === document.querySelectorAll('#headings button')[0]"), true)
})

test('a note with no Heading says so, and one whose Headings cannot be read says so and still shows its pages', inBrave, async () => {
  await open(NONE)
  await showHeadings()
  await page.until(`document.getElementById('side-note').textContent === ${JSON.stringify(COPY.noHeadings)}`)
  assert.equal(await page.evaluate("document.querySelectorAll('#headings li').length"), 0)
  await open(DAMAGED)
  await showHeadings()
  await page.until(`document.getElementById('side-note').textContent === ${JSON.stringify(COPY.headingsFailed)}`)
  assert.equal(await page.evaluate("document.querySelectorAll('#pages .page').length"), 2)
  // Find's results take the list's place, and the view comes back when Find is cleared.
  await page.evaluate(`(() => { const box = document.getElementById('query'); box.value = 'a'; box.dispatchEvent(new Event('input')) })()`)
  await page.until("!document.getElementById('results').hidden && document.getElementById('side-view').hidden")
  await page.evaluate(`(() => { const box = document.getElementById('query'); box.value = ''; box.dispatchEvent(new Event('input')) })()`)
  await page.until("document.getElementById('results').hidden && !document.getElementById('headings').hidden")
})

test('a changed note updates the list, and the current section and the place in the pages stay', inBrave, async () => {
  await open(LATER)
  await showHeadings()
  await page.until("document.querySelectorAll('#headings button').length === 4")
  await page.evaluate("document.querySelectorAll('#headings button')[2].click()")
  await page.until("document.querySelectorAll('#headings button')[2].getAttribute('aria-current') === 'true'")
  await page.until('Boolean(localStorage.lastNote)')
  const top = await page.evaluate("document.getElementById('pages').scrollTop")
  /** Gives the open note another copy, as the queue does after a send, and waits until the page shows it. */
  const renew = async (name) => {
    const { bytes } = sample(name)
    const hash = createHash('sha256').update(bytes).digest('hex')
    await page.evaluate(`(async () => {
      const library = await import('./library.js')
      const { id } = JSON.parse(localStorage.lastNote)
      const kept = await library.noteOf(id)
      await library.renewCopy(id, { from: kept.hash, copy: new Blob([new Uint8Array(${JSON.stringify([...bytes])})]), hash: ${JSON.stringify(hash)}, words: [[], [], []] })
      await (await import('./undo.js')).follow()
    })()`)
    await page.until(`document.getElementById('pages').dataset.copy === '${hash}'`)
  }
  await renew(NONE)
  await page.until(`document.getElementById('side-note').textContent === ${JSON.stringify(COPY.noHeadings)}`)
  assert.equal(await page.evaluate("document.querySelectorAll('#headings li').length"), 0)
  await renew(LATER)
  await page.until("document.querySelectorAll('#headings button').length === 4")
  await page.until("document.querySelectorAll('#headings button')[2].getAttribute('aria-current') === 'true'")
  assert.equal(await page.evaluate("document.getElementById('side-note').hidden"), true)
  assert.ok(Math.abs(await page.evaluate("document.getElementById('pages').scrollTop") - top) <= 1, 'the place in the pages stays')
})

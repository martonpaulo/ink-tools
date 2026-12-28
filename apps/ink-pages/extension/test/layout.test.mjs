// The view of the pages (#937): Continuous, Single Page and Two Pages, in a real, headless Brave with a throwaway
// profile. The keys and the page number in each, the page kept when the view changes, one page in a narrow window
// with the choice kept, the choice remembered, and Find in each view. Nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/layout.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { driveFakeCopy, leave } from './driver.mjs'
import { sample } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
/** A note of 54 pages, and one of three pages whose first holds the recognized words «decoration». */
const [LONG, WORDS] = ['pages54-tablet', 'heading-n5-20260016-backgrounds-marker']
const [WIDE, NARROW] = [{ width: 1200, height: 800 }, { width: 900, height: 800 }]

let page, folder

before(async () => {
  if (inBrave.skip) return
  ({ page, folder } = await driveFakeCopy(extension, 'ink-pages-layout-', [sample(LONG), sample(WORDS)]))
})
after(() => leave(page, folder))

async function open(name) {
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(path.join(folder, 'extension', `${name}.note`))
  await page.until(`document.getElementById('name').textContent === '${name}.note'`)
}

/** Picks a view in the bar, as a person does. */
const pick = (layout) => page.evaluate(`(() => {
  const menu = document.getElementById('layout')
  menu.value = '${layout}'
  menu.dispatchEvent(new Event('change'))
})()`)

/** The pages shown, from 1, and the page number of the line under the name. */
const state = () => page.evaluate(`(() => {
  const sections = [...document.querySelectorAll('#pages .page')]
  const shown = sections.flatMap((section, at) => section.hidden ? [] : [at + 1])
  return { shown: shown.length === sections.length ? 'all' : shown, number: Number(/^Page (\\d+)/.exec(document.getElementById('place').textContent)[1]) }
})()`)

/** Waits until the pages stop scrolling: Page Down scrolls smoothly, and a loaded computer can still be scrolling. */
const settled = () => page.evaluate(`new Promise((resolve) => {
  const view = document.getElementById('pages')
  let last = -1
  const look = () => view.scrollTop === last ? resolve() : (last = view.scrollTop, setTimeout(look, 150))
  look()
})`)

async function press(key) {
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press(key)
}

test('Single Page shows one page, and the arrows, Page Down at its end, Home and End turn it, with its number', inBrave, async () => {
  await open(LONG)
  assert.deepEqual(await state(), { shown: 'all', number: 1 }, 'Continuous is the first view')
  await pick('single')
  assert.deepEqual(await state(), { shown: [1], number: 1 })
  await press('ArrowRight')
  assert.deepEqual(await state(), { shown: [2], number: 2 })
  await press('ArrowLeft')
  assert.deepEqual(await state(), { shown: [1], number: 1 })
  await press('End')
  assert.deepEqual(await state(), { shown: [54], number: 54 })
  await press('Home')
  assert.deepEqual(await state(), { shown: [1], number: 1 })
  // Page Down scrolls the page first, and turns only at its end; the next page starts at its top.
  await page.evaluate("document.getElementById('pages').scrollTop = 0")
  await press('PageDown')
  await page.until("document.getElementById('pages').scrollTop > 0")
  await settled()
  assert.deepEqual(await state(), { shown: [1], number: 1 }, 'no turn before the end of the page')
  await page.evaluate("(() => { const view = document.getElementById('pages'); view.scrollTop = view.scrollHeight })()")
  await press('PageDown')
  assert.deepEqual(await state(), { shown: [2], number: 2 })
  await settled()
  assert.ok(await page.evaluate("document.getElementById('pages').scrollTop <= document.querySelectorAll('#pages .page')[1].offsetTop + 2"))
})

/** One turn of the wheel over the pages, as a mouse sends it. */
const wheel = (deltaY) => page.evaluate(`document.getElementById('pages').dispatchEvent(new WheelEvent('wheel', { deltaY: ${deltaY}, bubbles: true }))`)

test('in Single Page the wheel turns past the end and the top, once a flick, and a turn is read out', inBrave, async () => {
  await open(LONG)
  await pick('single')
  await page.evaluate("document.getElementById('pages').scrollTop = 0")
  await wheel(100)
  assert.deepEqual(await state(), { shown: [1], number: 1 }, 'no turn before the end of the page')
  await page.evaluate("(() => { const view = document.getElementById('pages'); view.scrollTop = view.scrollHeight })()")
  await wheel(100)
  assert.deepEqual(await state(), { shown: [2], number: 2 })
  assert.match(await page.evaluate("document.getElementById('place-said').textContent"), /^Page 2 /)
  await page.evaluate("document.getElementById('pages').scrollTop = 0")
  await wheel(-100)
  assert.deepEqual(await state(), { shown: [2], number: 2 }, 'the same flick does not turn twice')
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 700))')
  await page.evaluate("document.getElementById('pages').scrollTop = 0")
  await wheel(-100)
  assert.deepEqual(await state(), { shown: [1], number: 1 })
  // A page freed while it was hidden is see-through, so shown again it is never a black sheet before it is drawn.
  assert.ok(await page.evaluate(`[...document.querySelectorAll('#pages .sheet canvas')].every((one) => one.width > 0 || getComputedStyle(one).opacity === '0')`))
})

test('Two Pages shows two pages side by side and turns by two; changing the view keeps the page', inBrave, async () => {
  await open(LONG)
  await pick('two')
  assert.deepEqual(await state(), { shown: [1, 2], number: 1 })
  const [left, right] = await page.evaluate("[...document.querySelectorAll('#pages .sheet')].slice(0, 2).map((sheet) => sheet.getBoundingClientRect().toJSON())")
  assert.ok(Math.abs(left.top - right.top) < 1 && right.left >= left.right, 'side by side')
  await press('ArrowRight')
  assert.deepEqual(await state(), { shown: [3, 4], number: 3 })
  await press('End')
  assert.deepEqual(await state(), { shown: [53, 54], number: 53 })
  await press('ArrowLeft')
  await press('ArrowLeft')
  assert.deepEqual(await state(), { shown: [49, 50], number: 49 })
  await pick('single')
  assert.deepEqual(await state(), { shown: [49], number: 49 })
  await pick('continuous')
  assert.deepEqual(await state(), { shown: 'all', number: 49 })
  assert.ok(await page.evaluate(`(() => {
    const view = document.getElementById('pages')
    return Math.abs(view.scrollTop - document.querySelectorAll('#pages .page')[48].offsetTop) <= 2
  })()`), 'Continuous shows the same page')
  // A page chosen in the list is shown in its spread.
  await pick('two')
  await page.evaluate("document.querySelectorAll('#list button')[9].click()")
  assert.deepEqual(await state(), { shown: [9, 10], number: 10 })
})

test('in Two Pages a narrow window shows one page and keeps the choice, which stays after the page opens again', inBrave, async () => {
  await open(LONG)
  await pick('two')
  await press('ArrowRight')
  await page.resize(NARROW)
  try {
    assert.deepEqual(await state(), { shown: [3], number: 3 })
    assert.equal(await page.evaluate("document.getElementById('layout').value"), 'two')
    await press('ArrowRight')
    assert.deepEqual(await state(), { shown: [4], number: 4 })
  } finally {
    await page.resize(WIDE)
  }
  assert.deepEqual(await state(), { shown: [3, 4], number: 4 })
  await open(LONG)
  await page.until("document.getElementById('layout').value === 'two'")
  assert.deepEqual(await state(), { shown: [1, 2], number: 1 }, 'the view is remembered')
})

test('Find goes to the page of its result in each view', inBrave, async () => {
  for (const layout of ['continuous', 'single', 'two']) {
    await open(WORDS)
    await pick(layout)
    await page.evaluate("document.querySelectorAll('#list button')[2].click()")
    assert.equal((await state()).number, 3, layout)
    await page.evaluate(`(() => { const box = document.getElementById('query'); box.value = 'decoration'; box.dispatchEvent(new Event('input')) })()`)
    await page.until("document.querySelectorAll('#pages .found.current').length === 1")
    const { shown, number } = await state()
    assert.equal(number, 1, layout)
    assert.ok(shown === 'all' || shown.includes(1), `${layout}: ${shown}`)
    assert.ok(await page.evaluate(`(() => {
      const box = document.querySelector('#pages .found.current').getBoundingClientRect()
      const view = document.getElementById('pages').getBoundingClientRect()
      return box.top >= view.top && box.bottom <= view.bottom
    })()`), `${layout}: the result is in view`)
  }
})

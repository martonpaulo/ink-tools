// The view of the pages (#937): Continuous, Single Page and Two Pages, in a real, headless Brave with a throwaway
// profile. The keys and the page number in each, the page kept when the view changes, one page in a narrow window
// with the choice kept, the choice remembered, and Find in each view. Nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/layout.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { driveFakeCopy, openCopied, leave } from './driver.mjs'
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

const open = (name) => openCopied(page, folder, name)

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

test('in a text field Home, End and the arrows move in the text, and turn no page (#899)', inBrave, async () => {
  await open(LONG)
  await pick('single')
  await press('ArrowRight')
  assert.deepEqual(await state(), { shown: [2], number: 2 })
  await page.evaluate("document.getElementById('query').focus()")
  await page.type('word')
  const caret = () => page.evaluate("[document.activeElement.id, document.activeElement.selectionStart].join(' ')")
  for (const [key, at] of [['Home', 0], ['ArrowRight', 1], ['End', 4], ['ArrowLeft', 3]]) {
    await page.press(key)
    assert.equal(await caret(), `query ${at}`, key)
    assert.deepEqual(await state(), { shown: [2], number: 2 }, `${key} turned the page`)
  }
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

/** A wheel over `x`, `y` of the window, `wheel` its values; resolves to whether the page took it from the browser. */
const wheelAt = (x, y, wheel) => page.evaluate(`!document.getElementById('pages').dispatchEvent(new WheelEvent('wheel',
  { clientX: ${x}, clientY: ${y}, bubbles: true, cancelable: true, ...${JSON.stringify(wheel)} }))`)
const frame = () => page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
/** The share of the page under `x`, `y` of the window, with the page's number. */
const under = (x, y) => page.evaluate(`(() => {
  const sheet = document.elementsFromPoint(${x}, ${y}).map((one) => one.closest('.page')?.querySelector('.sheet')).find(Boolean)
  const { left, top, width, height } = sheet.getBoundingClientRect()
  return { page: [...document.querySelectorAll('.sheet')].indexOf(sheet), across: (${x} - left) / width, down: (${y} - top) / height }
})()`)
const zoomShown = () => page.evaluate("Number(document.getElementById('zoom').value)")
const moreMotion = () => page.send('Emulation.setEmulatedMedia', { features: [] })

test('a pinch zooms around the fingers, between the first and the last step, with no movement of its own (#518)', inBrave, async () => {
  await open(LONG)
  await pick('continuous')
  // With reduced motion asked for, and the same without: the new size is there in the next frame.
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await page.evaluate("Object.assign(document.getElementById('zoom'), { value: '1' }).dispatchEvent(new Event('change'))")
  await page.evaluate("(() => { const view = document.getElementById('pages'); view.scrollTo(300, 900) })()")
  await frame()
  const [x, y] = [700, 420]
  const start = await under(x, y)
  for (const deltaY of [-5, -8, -12, -4]) {
    assert.equal(await wheelAt(x, y, { ctrlKey: true, deltaY }), true, 'the browser does not zoom the whole page')
    await frame()
    const now = await under(x, y)
    assert.equal(now.page, start.page)
    const { width, height } = await page.evaluate("document.querySelector('.sheet').getBoundingClientRect().toJSON()")
    assert.ok(Math.abs(now.across - start.across) * width < 1.5 && Math.abs(now.down - start.down) * height < 1.5, `the point stays: ${JSON.stringify([start, now])}`)
  }
  assert.ok(Math.abs(await zoomShown() - Math.exp(0.29)) < 0.001, 'the size follows the fingers')
  assert.equal(await page.evaluate("document.getElementById('zoom').selectedOptions[0].textContent"), '134%')
  // One size between two steps is listed at a time, and a step takes it away.
  assert.equal(await page.evaluate("document.querySelectorAll('#zoom [data-pinched]').length"), 1)
  await page.evaluate("document.getElementById('larger').click()")
  await page.until("document.getElementById('zoom').value === '1.5'")
  assert.equal(await page.evaluate("document.querySelectorAll('#zoom [data-pinched]').length"), 0)
  await moreMotion()
  for (const [deltaY, end] of [[-25, 4], [25, 0.25]]) {
    for (let at = 0; at < 14; at += 1) { await wheelAt(x, y, { ctrlKey: true, deltaY }); await frame() }
    assert.equal(await zoomShown(), end)
  }
})

test('two fingers on a touch screen zoom as a pinch does (#518)', inBrave, async () => {
  await open(LONG)
  await pick('continuous')
  await page.evaluate("Object.assign(document.getElementById('zoom'), { value: '1' }).dispatchEvent(new Event('change'))")
  await page.evaluate(`(() => {
    const view = document.getElementById('pages')
    const touches = (apart) => [-1, 1].map((side, identifier) => new Touch({ identifier, target: view, clientX: 700 + side * apart / 2, clientY: 400 }))
    for (const [kind, apart] of [['touchstart', 200], ['touchmove', 300]]) view.dispatchEvent(new TouchEvent(kind, { touches: touches(apart), bubbles: true }))
    view.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true }))
  })()`)
  await frame()
  assert.equal(await zoomShown(), 1.5)
})

test('a sideways swipe turns the page in Single Page, once a swipe, and never goes Back from the note (#518)', inBrave, async () => {
  await open(LONG)
  await pick('single')
  const rest = () => page.evaluate('new Promise((resolve) => setTimeout(resolve, 700))')
  await rest()
  assert.equal(await wheelAt(700, 400, { deltaX: 15 }), true)
  assert.deepEqual(await state(), { shown: [1], number: 1 }, 'a hand\'s shake turns nothing')
  await rest()
  for (let at = 0; at < 6; at += 1) assert.equal(await wheelAt(700, 400, { deltaX: 30, deltaY: 4 }), true, 'the browser gets no swipe')
  assert.deepEqual(await state(), { shown: [2], number: 2 }, 'one swipe, one page')
  await rest()
  for (let at = 0; at < 3; at += 1) await wheelAt(700, 400, { deltaX: -30 })
  assert.deepEqual(await state(), { shown: [1], number: 1 })
  // Continuous turns nothing, and a swipe there does not leave the note either.
  await pick('continuous')
  await rest()
  for (let at = 0; at < 3; at += 1) assert.equal(await wheelAt(700, 400, { deltaX: -30 }), true)
  assert.deepEqual(await state(), { shown: 'all', number: 1 })
  assert.deepEqual(await page.evaluate("[document.documentElement, document.getElementById('pages')].map((one) => getComputedStyle(one).overscrollBehaviorX)"), ['none', 'none'])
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

// Nothing moves the page or the list (#826): each panel, tool and status that comes or goes leaves the first line seen,
// and the chosen row of the list, where they were on the screen, within one pixel, at each width.
const SMALL = { width: 320, height: 800 }
const STILL = 1

/** The first line seen: the page at the top of the pages, how far down its sheet, and where on the screen. */
const eye = () => page.evaluate(`(() => {
  const y = document.getElementById('pages').getBoundingClientRect().top + 1
  const sheets = [...document.querySelectorAll('#pages .sheet')]
  // Over a page's caption, the line is the paper's top edge under it, in pixels, which do not scale.
  const at = sheets.findIndex((sheet) => sheet.getBoundingClientRect().bottom > y)
  const { top, height } = sheets[at].getBoundingClientRect()
  return { at, part: Math.max(y - top, 0) / height, over: Math.min(y - top, 0), y }
})()`)

/** Where the line `seen` is on the screen now. */
const eyeNow = ({ at, part, over }) => page.evaluate(`(() => {
  const { top, height } = document.querySelectorAll('#pages .sheet')[${at}].getBoundingClientRect()
  return top + ${part} * height + ${over}
})()`)

/** The list shown and where its chosen row is on the screen, or null when no list shows. */
const row = () => page.evaluate(`(() => {
  const chosen = document.querySelector('#side:not([hidden]) ol:not([hidden]) [aria-current]')
  return chosen && chosen.offsetParent ? { list: chosen.closest('ol').id, top: chosen.getBoundingClientRect().top } : null
})()`)

// Every small page in the list's view is drawn.
const listed = `(() => {
  const side = document.getElementById('side').getBoundingClientRect()
  return [...document.querySelectorAll('#list canvas')].every((one) => {
    const { top, bottom, height } = one.getBoundingClientRect()
    return one.width > 0 || height === 0 || bottom <= side.top || top >= side.bottom
  })
})()`

/**
 * The long note in Continuous, its list shown. Not the view an earlier test left: a spread that fits the window, also
 * once the list is wider, has no place to keep.
 */
async function openList() {
  await open(LONG)
  await pick('continuous')
  await page.until("document.querySelectorAll('#list button')[39]")
  if (await page.evaluate("document.getElementById('side').hidden")) await page.evaluate("document.getElementById('toggle').click()")
}

/** The middle of the list's edge, where a person takes it. */
const edgeMiddle = () => page.evaluate(`(() => {
  const { left, width, top, height } = document.getElementById('side-edge').getBoundingClientRect()
  return { x: Math.round(left + width / 2), y: Math.round(top + height / 2) }
})()`)

const frames = () => page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))')

/** Runs `change`, then fails when the line under the eye or the chosen row moved by more than a pixel. */
async function stays(what, change) {
  const [line, chosen] = [await eye(), await row()]
  await change()
  await frames()
  const moved = Math.abs((await eyeNow(line)) - line.y)
  assert.ok(moved <= STILL, `${what}: the page moved ${moved.toFixed(2)} px`)
  // Find shows its results in the list's place, which has a chosen row of its own.
  const now = await row()
  if (chosen === null || now === null || now.list !== chosen.list) return
  assert.ok(Math.abs(now.top - chosen.top) <= STILL, `${what}: the chosen row moved from ${chosen.top} to ${now.top}`)
}

/** Keeps an edit of the open note, as the queue does, and tells the page, so its status line shows Not Downloaded. */
const keepEdit = () => page.evaluate(`(async () => {
  const [library, { answer, transaction }, { CHANNEL }] = await Promise.all([import('./library.js'), import('./store.js'), import('./sync.js')])
  const [note] = await library.listNotes()
  await transaction(['edits'], 'readwrite', async ({ edits }) => {
    await answer(edits.add({ key: crypto.randomUUID(), note: note.id, base: note.hash, target: null, effect: null, change: {},
      made: Date.now(), state: 'waiting', backup: null, reason: null }))
  })
  new BroadcastChannel(CHANNEL).postMessage('changed')
})()`)

test('a message, Find, the list and the status line never move the page or the chosen row, at each width', inBrave, async () => {
  for (const size of [WIDE, NARROW, SMALL]) {
    await page.resize(size)
    try {
      // No edit is kept yet, so the status line comes when one is.
      await page.evaluate(`(async () => {
        const { answer, transaction } = await import('./store.js')
        await transaction(['edits'], 'readwrite', async ({ edits }) => { await answer(edits.clear()) })
      })()`)
      await openList()
      // The list's own choice, then a place partway down a page, as a person reading.
      await page.evaluate("document.querySelectorAll('#list button')[39].click()")
      if (await page.evaluate("document.getElementById('side').hidden")) await page.evaluate("document.getElementById('toggle').click()")
      await page.evaluate("(() => { const view = document.getElementById('pages'); view.scrollTop += view.clientHeight / 3 })()")
      await frames()
      const label = `${size.width} px`
      // Under 40 rem the open list takes the whole width, so the page is measured with it closed.
      if (size === SMALL) {
        await page.evaluate("document.getElementById('toggle').click()")
        await frames()
      }
      await stays(`${label}, the small pages drawn`, () => page.until(listed))
      await stays(`${label}, Check Note's message`, async () => {
        await page.evaluate("document.getElementById('check').click()")
        await page.until("!document.getElementById('bar').hidden")
      })
      await stays(`${label}, the message closed`, () => page.evaluate("document.getElementById('dismiss').click()"))
      await stays(`${label}, Find with no result`, async () => {
        await page.evaluate("(() => { const box = document.getElementById('query'); box.value = 'qqqzzz'; box.dispatchEvent(new Event('input')) })()")
        await page.until("document.getElementById('count').textContent")
      })
      await stays(`${label}, Find cleared`, () => page.evaluate("(() => { const box = document.getElementById('query'); box.value = ''; box.dispatchEvent(new Event('input')) })()"))
      if (size !== SMALL) {
        await stays(`${label}, the list closed`, () => page.evaluate("document.getElementById('toggle').click()"))
        await stays(`${label}, the list opened`, () => page.evaluate("document.getElementById('toggle').click()"))
      }
      await stays(`${label}, the status line`, async () => {
        await keepEdit()
        await page.until("document.getElementById('sync-word').textContent")
      })
      assert.ok(await page.evaluate("document.getElementById('sync-state').getBoundingClientRect().height > 0"), `${label}: the status line shows`)
    } finally {
      await page.resize(WIDE)
    }
  }
})

// The list's edge (#826, owner's choice of 2026-12-29): a drag and the keys change the list's width, the page in view
// stays, and the width dragged last is the list's width after the page opens again.
const sideWidth = () => page.evaluate("document.getElementById('side').getBoundingClientRect().width")

/** The first small page: its width, the width its row leaves it, and the pixels its picture has. */
const smallPage = () => page.evaluate(`(() => {
  const canvas = document.querySelector('#list canvas')
  const button = canvas.closest('button')
  const style = getComputedStyle(button)
  const room = button.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  return { width: canvas.getBoundingClientRect().width, room, pixels: canvas.width }
})()`)

// The small pages grow with the list (#1045, INKT-37 A): they fill its width, and are drawn again once a drag ends.
test('the small pages fill the list\'s width, and a drag keeps the chosen row and draws them again only at its end', inBrave, async () => {
  await openList()
  await page.evaluate("document.querySelectorAll('#list button')[19].click()")
  await frames()
  const key = async (name) => {
    await page.evaluate("document.getElementById('side-edge').focus()")
    await page.press(name)
    await frames()
  }
  // Drawn at twice its width on the screen.
  const sharp = () => page.until(`(() => {
    const canvas = document.querySelector('#list [aria-current] canvas')
    return canvas.width === Math.round(canvas.clientWidth * 2)
  })()`)
  const widths = []
  try {
    for (const name of ['Home', 'End']) {
      await key(name)
      const { width, room } = await smallPage()
      assert.ok(Math.abs(width - room) <= 1, `${name}: the small page is ${width} px wide in ${room} px`)
      widths.push(width)
    }
    assert.ok(widths[1] > 2 * widths[0], `the small pages grow with the list: ${widths}`)
    // A window with no edge to drag keeps the small page's own width.
    await page.resize(SMALL)
    try {
      await frames()
      if (await page.evaluate("document.getElementById('side').hidden")) await page.evaluate("document.getElementById('toggle').click()")
      assert.equal((await smallPage()).width, 112, 'in a small window the small page keeps 7 rem')
    } finally {
      await page.resize(WIDE)
    }
    await key('Home')
    await page.evaluate("document.querySelector('#list [aria-current]').scrollIntoView({ block: 'center' })")
    await page.until(listed)
    await sharp()
    const chosenPixels = () => page.evaluate("document.querySelector('#list [aria-current] canvas').width")
    const drawnAt = await chosenPixels()
    const edge = await edgeMiddle()
    let release
    try {
      // Wider and then narrower again, one step at a time.
      for (const by of [60, 120, 200, 120, 40]) {
        const to = { x: edge.x + by, y: edge.y }
        await stays(`a drag ${by} px wider`, async () => {
          if (!release) release = await page.mouse(edge, { through: [to], hold: true })
          else await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...to, button: 'left', buttons: 1 })
          await frames()
        })
        assert.equal(await chosenPixels(), drawnAt, `${by} px: not drawn again during the drag`)
      }
    } finally {
      await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: edge.x + 40, y: edge.y, button: 'left', buttons: 0, clickCount: 1 })
    }
    await sharp()
    assert.ok(await chosenPixels() > drawnAt, 'drawn again at the new size once the drag ended')
    // A small page out of the list's view is freed, and drawn again on the way back.
    const first = "document.querySelector('#list canvas')"
    await page.evaluate("document.querySelector('#list li:last-child').scrollIntoView()")
    await page.until(`${first}.width === 0`)
    await page.evaluate("document.getElementById('side').scrollTop = 0")
    await page.until(`${first}.width > 0`)
  } finally {
    await page.evaluate(`(async () => {
      const { transaction } = await import('./store.js')
      await transaction(['settings'], 'readwrite', ({ settings }) => { settings.delete('sideWidth') })
    })()`)
    await page.reload("document.body.dataset.view === 'start'")
  }
})

test('a drag on the list\'s edge and its keys change its width, which stays after the page opens again', inBrave, async () => {
  await openList()
  await page.evaluate("(() => { const view = document.getElementById('pages'); view.scrollTop += view.clientHeight / 3 })()")
  await frames()
  const before = await sideWidth()
  const edge = await edgeMiddle()
  // The edge takes 24 pixels of presses, all beside the page: none on the paper.
  assert.ok(await page.evaluate(`document.getElementById('side-edge').getBoundingClientRect().right
    <= document.querySelector('#pages .sheet').getBoundingClientRect().left`), 'the edge leaves the paper alone')
  try {
    await stays('a drag on the list\'s edge', () => page.mouse(edge, { through: [{ x: edge.x + 60, y: edge.y }, { x: edge.x + 120, y: edge.y }] }))
    const dragged = await sideWidth()
    assert.ok(Math.abs(dragged - (before + 120)) <= 1, `the list followed the drag: ${before} to ${dragged}`)
    assert.equal(await page.evaluate("document.getElementById('side-edge').getAttribute('aria-valuenow')"), String(Math.round(dragged)))
    // The window splitter's keys: one step of 1 rem, and End to the widest, which leaves the page the larger part.
    await page.evaluate("document.getElementById('side-edge').focus()")
    await page.press('ArrowLeft')
    assert.ok(Math.abs((await sideWidth()) - (dragged - 16)) <= 1, 'an arrow key moves the edge by one step')
    await page.press('End')
    const widest = await sideWidth()
    assert.ok(widest <= await page.evaluate("document.querySelector('.panes').clientWidth / 2"), `at most half the panes: ${widest}`)
    // A narrower window makes the list narrower, and the edge says the width shown, not the one kept.
    await page.resize({ width: 720, height: WIDE.height })
    try {
      const narrower = await sideWidth()
      assert.ok(narrower < widest, `the list is narrower in a narrower window: ${widest} to ${narrower}`)
      await page.until(`document.getElementById('side-edge').getAttribute('aria-valuenow') === '${Math.round(narrower)}'`)
      assert.match(await page.evaluate("document.getElementById('side-edge').getAttribute('aria-valuetext')"), /^\d+%$/)
    } finally {
      await page.resize(WIDE)
    }
    // A wider window again: the edge says the larger limit.
    await page.until(`document.getElementById('side-edge').getAttribute('aria-valuemax')
      === String(Math.round(Math.min(480, document.querySelector('.panes').clientWidth / 2)))`)
    // A drag far past either end stops at the limit.
    const now = { x: Math.round(widest), y: edge.y }
    await page.mouse(now, { through: [{ x: 2, y: edge.y }] })
    assert.equal(await sideWidth(), 160, 'the narrowest list is 10 rem')
    await page.mouse({ x: 159, y: edge.y }, { through: [{ x: 159 + 100, y: edge.y }] })
    const kept = await sideWidth()
    // Kept in the store once the drag ends; a reload in the same instant could stop the write.
    await page.until(`(await (await import('./store.js')).transaction(['settings'], 'readonly',
      ({ settings }) => new Promise((done) => { settings.get('sideWidth').onsuccess = ({ target }) => done(target.result) })))?.value === ${kept}`)
    await open(LONG)
    await page.until(`document.getElementById('side').getBoundingClientRect().width === ${kept}`)
  } finally {
    await page.evaluate(`(async () => {
      const { answer, transaction } = await import('./store.js')
      await transaction(['settings'], 'readwrite', async ({ settings }) => { await answer(settings.delete('sideWidth')) })
    })()`)
  }
})

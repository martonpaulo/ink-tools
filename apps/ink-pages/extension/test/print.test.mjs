// Print… (#939), in a real, headless Brave with a throwaway profile: every page drawn before the print window, with
// its progress and Cancel; a page that cannot be drawn named first; and the paper, a PDF that Brave makes of the page
// as it prints it (Page.printToPDF), with one picture on each sheet, upright or landscape, and no text at all, so no
// bar, list or message. The print window itself never opens: the test keeps each call of `print()`.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/print.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { drive, holdPrinting, leave } from './driver.mjs'
import { damagedPage, sample } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const greys = async (png) => ({ ...pngSize(Buffer.from(png)), pixels: greyPixels(Buffer.from(png)) })
/** Four upright pages, two landscape pages, and a note of 54 pages. */
const [UPRIGHT, LANDSCAPE, LONG] = ['content', 'landscape', 'pages54-tablet']
/** The pages drawn before the test holds the rest back. */
const HELD_AFTER = 2
/** The public Manta sample with a stroke whose move the writer does not make yet (export.test.mjs), and that stroke. */
const [INK, MOVED] = ['erase-n5-20260016-all-mechanisms', 9]
/** How far, as a part, the proportions of a picture on the paper may be from the page's: less than a printer's dot. */
const ROUNDING = 0.002

let page, folder

before(async () => {
  if (inBrave.skip) return
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-print-'))
  page = await drive(extension)
})
after(() => leave(page, folder))

/** Opens `file` and keeps each call of `print()`: the pictures `#paper` holds at that moment, by name and kind. */
async function open(file) {
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(file)
  await page.until(`document.getElementById('name').textContent === ${JSON.stringify(path.basename(file))}`)
  await page.evaluate(`globalThis.printed = []; globalThis.print = () => globalThis.printed.push(
    [...document.querySelectorAll('#paper img')].map(({ alt, className, complete, naturalWidth }) => ({ alt, className, drawn: complete && naturalWidth > 0 })))`)
}

const printed = () => page.evaluate('globalThis.printed')
const click = (id) => page.evaluate(`document.getElementById('${id}').click()`)
const idle = () => page.until("document.getElementById('print').getAttribute('aria-disabled') === null && !document.getElementById('printing').open")

/**
 * The sheets of the PDF Brave makes of the page now, background graphics too, each with its width and height and what
 * is painted on it: its pictures, each with its place and its file's proportions, and how many areas of color. `fonts`
 * says whether the PDF holds one, so any text.
 */
async function paper() {
  const { data } = await page.send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })
  const bytes = Buffer.from(data, 'base64')
  const pdf = bytes.toString('latin1')
  const objects = new Map([...pdf.matchAll(/(?:^|\n)(\d+) 0 obj\s([\s\S]*?)(?:stream\r?\n|endobj)/g)]
    .map(({ 0: whole, 1: number, 2: head, index }) => [number, { head, at: index + whole.length }]))
  const sheets = [...objects.values()].filter(({ head }) => /\/Type\s*\/Page(?![s\w])/.test(head)).map(({ head }) => {
    const [left, bottom, right, top] = /\/MediaBox\s*\[\s*([^\]]+)\]/.exec(head)[1].trim().split(/\s+/).map(Number)
    const { head: about, at } = objects.get(/\/Contents (\d+) 0 R/.exec(head)[1])
    const content = zlib.inflateSync(bytes.subarray(at, at + Number(/\/Length (\d+)/.exec(about)[1]))).toString('latin1')
    const named = Object.fromEntries([...head.matchAll(/\/(X\d+) (\d+) 0 R/g)].map(([, name, number]) => [name, objects.get(number).head]))
    return { width: right - left, height: top - bottom, ...painted(content, named) }
  })
  return { sheets, fonts: /\/Type\s*\/Font\b/.test(pdf) }
}

/** What the operators of `content` paint: the pictures of `named`, where the matrix puts each, and the areas filled. */
function painted(content, named) {
  let matrix = [1, 0, 0, 1, 0, 0]
  const [kept, pictures] = [[], []]
  let areas = 0
  for (const line of content.split('\n')) {
    const words = line.trim().split(/\s+/)
    const operator = words.at(-1)
    if (operator === 'q') kept.push(matrix)
    else if (operator === 'Q') matrix = kept.pop()
    else if (operator === 'cm') {
      const [a, b, c, d, e, f] = words.map(Number)
      const [A, B, C, D, E, F] = matrix
      matrix = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F]
    } else if (operator === 'f' || operator === 'f*') areas += 1
    else if (operator === 'Do') {
      const [wide, , , high, x, y] = matrix
      const head = named[words[0].slice(1)]
      const [width, height] = ['Width', 'Height'].map((side) => Number(new RegExp(`/${side} (\\d+)`).exec(head)[1]))
      pictures.push({ left: Math.min(x, x + wide), bottom: Math.min(y, y + high), width: Math.abs(wide), height: Math.abs(high), proportion: width / height })
    }
  }
  return { pictures, areas }
}

test('Print gives the print window only the pages, one on each sheet, upright or landscape, and no bar, list or message', inBrave, async () => {
  for (const [name, count, landscape] of [[UPRIGHT, 4, false], [LANDSCAPE, 2, true]]) {
    await open(sample(name).file)
    // A message in the bar and the list open, which the paper never shows.
    await click('check')
    await page.until("document.getElementById('bar-notice').textContent !== ''")
    await page.evaluate("document.getElementById('side').hidden && document.getElementById('toggle').click()")
    if (landscape) await page.press('p', 'control')
    else await click('print')
    await page.until('globalThis.printed.length === 1')
    const [pictures] = await printed()
    assert.deepEqual(pictures, Array.from({ length: count }, (_, at) => ({ alt: `Page ${at + 1}`, className: landscape ? 'landscape' : '', drawn: true })))
    const { sheets, fonts } = await paper()
    assert.equal(sheets.length, count, name)
    for (const { width, height, pictures: [picture, ...more], areas } of sheets) {
      assert.equal(width > height, landscape, `${name}: ${width} × ${height}`)
      assert.deepEqual([more.length, areas], [0, 0], `${name}: one picture on each sheet, and nothing else painted`)
      // Fitted: whole on the sheet, with the page's proportions, and turned as the page is.
      assert.ok(picture.left >= 0 && picture.bottom >= 0 && picture.left + picture.width <= width && picture.bottom + picture.height <= height, JSON.stringify(picture))
      assert.ok(Math.abs(picture.width / picture.height / picture.proportion - 1) < ROUNDING, JSON.stringify(picture))
      assert.equal(picture.width > picture.height, landscape)
    }
    assert.equal(fonts, false, `${name}: the paper holds text`)
    await idle()
  }
})

test('every page is drawn before the print window, with its progress, and Cancel prints nothing', inBrave, async () => {
  await open(sample(LONG).file)
  // The worker draws two pages for the paper, then the rest wait until the test lets them go.
  await holdPrinting(page, HELD_AFTER)
  await click('print')
  await page.until(`document.getElementById('printing').open && document.getElementById('printing-progress').value === ${HELD_AFTER}`)
  assert.equal(await page.evaluate("document.getElementById('printing-count').textContent"), `Page ${HELD_AFTER + 1} of 54`)
  assert.equal(await page.evaluate("document.getElementById('printing-title').textContent"), `Preparing “${LONG}.note” to print`)
  assert.equal(await page.evaluate("document.getElementById('printing-progress').max"), 54)
  // The keys of Print again: the browser's own print, which would be an empty sheet, stays closed.
  assert.equal(await page.evaluate("dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, cancelable: true }))"), false)
  await click('printing-cancel')
  // At once, while the page asked for last is still being drawn.
  await idle()
  await page.evaluate('globalThis.letGo()')
  assert.deepEqual(await printed(), [])
  assert.equal(await page.evaluate("document.getElementById('paper').childElementCount"), 0)
  // Print works again after a cancel.
  await click('print')
  await page.until('globalThis.printed.length === 1')
  assert.equal((await printed())[0].length, 54)
})

test('a page that cannot be drawn is named before printing; Cancel prints nothing, Print Anyway the other pages', inBrave, async () => {
  const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
  const { note, at } = await damagedPage(reader, greys)
  const pages = reader.open(note).pages.length
  const file = path.join(folder, 'one bad page.note')
  fs.writeFileSync(file, note)
  await open(file)
  for (const choice of ['cancel', 'anyway']) {
    await click('print')
    await page.until("document.getElementById('unwritten').open")
    assert.equal(await page.evaluate("document.getElementById('unwritten-title').textContent"), 'Print “one bad page.note” with one page not drawn whole?')
    assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#unwritten-list li')].map(({ textContent }) => textContent)"),
      [`Page ${at + 1}: This page is damaged and cannot be shown. The file was not changed. Look at it on the tablet.`])
    assert.equal(await page.evaluate("document.getElementById('unwritten-go').textContent"), 'Print Anyway')
    assert.deepEqual(await printed(), [], 'nothing printed before the choice')
    await page.evaluate(`document.getElementById('unwritten').close('${choice}')`)
    await idle()
  }
  const [pictures] = await printed()
  assert.deepEqual(pictures.map(({ alt }) => alt), Array.from({ length: pages }, (_, one) => `Page ${one + 1}`).filter((_, one) => one !== at))
  assert.equal((await paper()).sheets.length, pages - 1)
})

test('another note opened while the pages are drawn ends that print, and Print works on the new note', inBrave, async () => {
  await open(sample(LONG).file)
  await holdPrinting(page, HELD_AFTER)
  await click('print')
  await page.until(`document.getElementById('printing-progress').value === ${HELD_AFTER}`)
  await page.choose(sample(LANDSCAPE).file)
  await page.until(`document.getElementById('name').textContent === '${LANDSCAPE}.note'`)
  await idle()
  assert.deepEqual(await printed(), [])
  await page.evaluate('globalThis.letGo()')
  await click('print')
  await page.until('globalThis.printed.length === 1')
  assert.equal((await printed())[0].length, 2)
})

test('a reader that stops prints nothing and says so, and blames no page', inBrave, async () => {
  await open(sample(UPRIGHT).file)
  await page.evaluate(`(() => {
    const real = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (message, ...rest) {
      if (message?.call !== 'printPage') return real.call(this, message, ...rest)
      this.dispatchEvent(new MessageEvent('message', { data: { id: message.id, failure: 'stopped', check: null } }))
    }
  })()`)
  await click('print')
  await page.until("document.getElementById('bar-notice').textContent !== ''")
  assert.equal(await page.evaluate("document.getElementById('bar-notice').textContent"), COPY.printFailure('stopped', `${UPRIGHT}.note`))
  await idle()
  assert.deepEqual(await printed(), [])
})

test('an edit the pages do not draw yet is named before printing, as the paper does not hold it', inBrave, async () => {
  const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
  const { file, bytes } = sample(INK)
  const { pages } = reader.open(bytes)
  const target = reader.target(0, [MOVED])
  await open(file)
  await page.until(`(await (await import('./library.js')).listNotes()).some(({ name }) => name === '${INK}.note')`)
  await page.evaluate(`(async () => {
    const [library, queue] = await Promise.all([import('./library.js'), import('./queue.js')])
    await (await import('./editing.js')).turnOnEditing()
    const { id, hash } = (await library.listNotes()).find(({ name }) => name === '${INK}.note')
    await queue.saveEdit({ note: id, base: hash, target: ${JSON.stringify(target)}, effect: [1, 0, 0, 1, 30, 40], change: { kind: 'move' } })
  })()`)
  await page.until(`document.querySelector('.page h2').textContent.includes(${JSON.stringify(COPY.notShownYet)})`)
  await click('print')
  await page.until("document.getElementById('unwritten').open")
  assert.equal(await page.evaluate("document.getElementById('unwritten-title').textContent"), COPY.unprintedTitle(`${INK}.note`, 1))
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#unwritten-list li')].map(({ textContent }) => textContent)"),
    [COPY.unwritten({ kind: 'move', page: 0 })])
  await click('unwritten-go')
  await page.until('globalThis.printed.length === 1')
  assert.equal((await printed())[0].length, pages.length)
})

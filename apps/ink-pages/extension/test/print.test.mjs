// Print… (#939), in a real, headless Brave with a throwaway profile: every page drawn before the print window, with
// its progress and Cancel; a page that cannot be drawn named first; and the paper, a PDF that Brave makes of the page
// as it prints it (Page.printToPDF), with one picture on each sheet, upright or landscape, and no text at all, so no
// bar, list or message. The print window itself never opens: the test keeps each call of `print()`.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/print.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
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

/** The sheets of the PDF Brave makes of the page now, each with its width and height, and whether it holds a font. */
async function paper() {
  const { data } = await page.send('Page.printToPDF', { preferCSSPageSize: true })
  const pdf = Buffer.from(data, 'base64').toString('latin1')
  const sheets = [...pdf.matchAll(/\/Type\s*\/Page(?![s\w])[\s\S]*?\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)]
    .map(([, left, bottom, right, top]) => ({ width: right - left, height: top - bottom }))
  return { sheets, fonts: /\/Type\s*\/Font\b/.test(pdf), images: pdf.match(/\/Subtype\s*\/Image\b/g)?.length ?? 0 }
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
    const { sheets, fonts, images } = await paper()
    assert.equal(sheets.length, count, name)
    for (const { width, height } of sheets) assert.equal(width > height, landscape, `${name}: ${width} × ${height}`)
    assert.equal(images, count, name)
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
  await click('printing-cancel')
  await page.evaluate('globalThis.letGo()')
  await idle()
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

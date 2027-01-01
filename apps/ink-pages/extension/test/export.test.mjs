// An export of what the page shows (#901), and the pages whose words were not read (#941). First the text and the
// PDF in Node, from the reader's pixels and words on the sample notes; then the page in a real, headless Brave:
// Download a Copy's list gives a PNG equal to the page shown, a PDF and the text, names what it leaves out before,
// and the pages not read after, in Find's own words.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/export.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
import { COPY } from '../copy.js'
import { noteText, pdfOf, pdfPage } from '../export.js'
import { Reader } from '../reader.js'
import { catchDownloads, downloadsOf, drive } from './driver.mjs'
import { damagedPage, sample, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
const greys = async (png) => ({ ...pngSize(Buffer.from(png)), pixels: greyPixels(Buffer.from(png)) })
/** A sample whose first and last pages are empty and whose middle page holds ink with no recognized word. */
const EMPTY_AND_UNREAD = 'templates'
/** A sample with a landscape page. */
const LANDSCAPE = 'landscape-tablet'
const latin1 = (bytes) => Buffer.from(bytes).toString('latin1')
/** The media boxes of a PDF, in the order of its pages. */
const boxesOf = (pdf) => [...latin1(pdf).matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(([, width, height]) => [Number(width), Number(height)])

test('the pages not read are those with ink and no word, or words that cannot be read; an empty page is not (#941)', needsBuild, () => {
  reader.open(sample(EMPTY_AND_UNREAD).bytes)
  assert.deepEqual(reader.exportFacts().unread, [1])
  reader.open(sample(WITH_WORDS).bytes)
  const { unread, words, dotsPerInch } = reader.exportFacts()
  assert.deepEqual(unread, [1, 2])
  assert.equal(dotsPerInch, 300)
  assert.deepEqual(words[0].map(({ text }) => text).slice(0, 2), ['Baseline', 'with'])
  for (const { box: { left, top, right, bottom } } of words[0]) assert.ok(right > left && bottom > top)
  reader.open(sample('blank').bytes)
  assert.deepEqual(reader.exportFacts().unread, [], 'a blank page is empty')
})

test('the text holds a line in the place of each page not read, and nothing for an empty page (#941)', () => {
  const words = [['first line', 'second line'], [], null, [], ['last']]
  assert.equal(noteText(words, [1, 2], COPY.unreadLine),
    `first line\nsecond line\n\n${COPY.unreadLine(1)}\n\n${COPY.unreadLine(2)}\n\nlast\n`)
  assert.equal(COPY.unreadLine(1), '[Page 2: no recognized words]')
  assert.equal(noteText([[], []], [], COPY.unreadLine), '\n', 'a note of empty pages gives an empty text')
})

test('a PDF keeps each page\'s size and orientation, and holds the recognized words as text (#901)', needsBuild, async () => {
  for (const name of [WITH_WORDS, LANDSCAPE]) {
    const { pages } = reader.open(sample(name).bytes)
    const { words, dotsPerInch } = reader.exportFacts()
    const drawn = []
    for (const [page, { width, height }] of pages.entries()) drawn.push(await pdfPage({ width, height, greys: (await reader.draw(page, greys)).pixels, words: words[page] }))
    const pdf = pdfOf(drawn, dotsPerInch)
    assert.ok(latin1(pdf.subarray(0, 8)).startsWith('%PDF-1.'), name)
    assert.ok(latin1(pdf).trimEnd().endsWith('%%EOF'))
    assert.deepEqual(boxesOf(pdf), pages.map(({ width, height }) => [width * 72 / 300, height * 72 / 300].map((side) => Math.round(side * 100) / 100)), name)
    for (const { text } of words.flat()) assert.ok(latin1(pdf).includes(`(${text}) Tj`), text)
  }
  // A letter outside WinAnsi is a question mark, and a bracket is escaped: the file stays whole.
  const pdf = latin1(pdfOf([await pdfPage({ width: 2, height: 2, greys: new Uint8Array(4), words: [{ text: 'a(b)ż', box: { left: 0, top: 0, right: 2, bottom: 1 } }] })], 300))
  assert.ok(pdf.includes('(a\\(b\\)?) Tj'))
})

test('each page of a PDF is compressed on its own, and the PDF keeps no raw page to its end (#901)', async () => {
  const [width, height] = [3, 2]
  const greys = Uint8Array.from({ length: width * height }, (_, at) => at * 40)
  const words = [{ text: 'one', box: { left: 0, top: 0, right: 2, bottom: 1 } }]
  const ready = await pdfPage({ width, height, greys, words })
  assert.deepEqual(Object.keys(ready).sort(), ['height', 'picture', 'width', 'words'], 'no raw pixels kept')
  assert.ok(!Object.values(ready).includes(greys))
  assert.deepEqual(new Uint8Array(zlib.inflateSync(ready.picture)), greys)
  assert.throws(() => pdfOf([{ width, height, greys, words }], 300), TypeError, 'a page of raw pixels is refused')
  // The compressed picture is the one stream of the page's picture.
  assert.ok(Buffer.from(pdfOf([ready], 300)).includes(Buffer.from(ready.picture)))
})

// MARK: The page, in Brave

let folder, page

before(async () => {
  if (inBrave.skip) return
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-export-'))
  // Its pictures are compared pixel by pixel, and the graphics card smooths a picture in its own way.
  page = await drive(extension, { software: true })
})
after(async () => {
  await page?.brave.finish()
  if (folder) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
})

/** Opens `bytes` as `as` and waits until its first page is drawn, or says it cannot be. */
async function openNote(bytes, as) {
  const file = path.join(folder, as)
  fs.writeFileSync(file, bytes)
  await page.choose(file)
  await page.until(`document.getElementById('name').textContent === ${JSON.stringify(as)}`)
  await page.until(`document.querySelector('.sheet canvas').width > 0 || document.querySelector('.page').textContent.includes(${JSON.stringify(COPY.pageFailure('damaged'))})`)
  await catchDownloads(page)
}

/** Chooses entry `name` of Download a Copy's list, and waits until Download a Copy takes a click again. */
async function choose(name) {
  await page.until("!document.getElementById('download').hasAttribute('aria-disabled')")
  await page.evaluate(`document.getElementById('download').click(); document.querySelector('[data-download=${name}]').click()`)
}

const barSays = (sentence) => page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(sentence)}`)

test('Download a Copy lists the note file, Joined with Another Note (#338), the page as PNG, the PDF, the text and Copy Text, and the arrows move in it', inBrave, async () => {
  await openNote(sample(WITH_WORDS).bytes, 'Menu.note')
  await page.evaluate("document.getElementById('download').click()")
  await page.until("document.getElementById('download-menu').matches(':popover-open')")
  assert.equal(await page.evaluate("document.getElementById('download').getAttribute('aria-expanded')"), 'true')
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#download-menu [role=menuitem]')].map(({ textContent }) => textContent)"),
    Object.values(COPY.downloads))
  assert.equal(await page.evaluate('document.activeElement.dataset.download'), 'note')
  await page.press('ArrowDown')
  assert.equal(await page.evaluate('document.activeElement.dataset.download'), 'joined')
  await page.press('ArrowDown')
  assert.equal(await page.evaluate('document.activeElement.dataset.download'), 'png')
  await page.press('Escape')
  await page.until("!document.getElementById('download-menu').matches(':popover-open')")
  assert.equal(await page.evaluate('document.activeElement.id'), 'download', 'the focus goes back to the button')
})

test('the PNG of a page equals the page shown, pixel by pixel (#901)', inBrave, async () => {
  await openNote(sample(WITH_WORDS).bytes, 'Pixels.note')
  await choose('png')
  await page.until('globalThis.downloads.length === 1')
  const [{ download, bytes }] = await downloadsOf(page)
  assert.equal(download, 'Pixels page 1.png')
  const differ = await page.evaluate(`(async () => {
    const shown = document.querySelector('.sheet canvas')
    const picture = await createImageBitmap(new Blob([new Uint8Array(${JSON.stringify(bytes)})], { type: 'image/png' }), { colorSpaceConversion: 'none' })
    if (picture.width !== shown.width || picture.height !== shown.height) return 'size'
    const canvas = new OffscreenCanvas(picture.width, picture.height)
    canvas.getContext('2d').drawImage(picture, 0, 0)
    const [one, other] = [canvas.getContext('2d').getImageData(0, 0, picture.width, picture.height).data,
      shown.getContext('2d').getImageData(0, 0, shown.width, shown.height).data]
    let count = 0
    for (let at = 0; at < one.length; at += 1) if (one[at] !== other[at]) count += 1
    return count
  })()`)
  assert.equal(differ, 0)
})

test('the PDF and the text name the pages not read in Find\'s words, and an empty page is not one (#901, #941)', inBrave, async () => {
  await openNote(sample(WITH_WORDS).bytes, 'Words.note')
  await choose('pdf')
  await page.until('globalThis.downloads.length === 1')
  await barSays(COPY.without([1, 2]))
  const [{ download, bytes }] = await downloadsOf(page)
  assert.equal(download, 'Words.pdf')
  assert.equal(boxesOf(bytes).length, 3)
  assert.ok(latin1(bytes).includes('(Baseline) Tj'))

  await openNote(sample(EMPTY_AND_UNREAD).bytes, 'Empty.note')
  await choose('text')
  await page.until('globalThis.downloads.length === 1')
  const [{ download: name, bytes: text }] = await downloadsOf(page)
  assert.equal(name, 'Empty.txt')
  assert.equal(Buffer.from(text).toString('utf8'), `${COPY.unreadLine(1)}\n`)
  await barSays(COPY.without([1]))

  // Copy Text puts the same text on the clipboard, and says so with the pages not read.
  await page.evaluate("navigator.clipboard.write = async ([item]) => { globalThis.copied = await (await item.getType('text/plain')).text() }")
  await choose('copyText')
  await barSays(`${COPY.textCopied('Empty.note')} ${COPY.without([1])}`)
  assert.equal(await page.evaluate('globalThis.copied'), `${COPY.unreadLine(1)}\n`)
})

test('a page that cannot be drawn is named before the PDF, Cancel downloads nothing, Download Anyway leaves it out (#901)', inBrave, async () => {
  const { note, at } = await damagedPage(reader, greys)
  const { pages } = reader.open(note)
  await openNote(note, 'Damaged.note')
  await choose('pdf')
  await page.until("document.getElementById('unwritten').open")
  assert.equal(await page.evaluate("document.getElementById('unwritten-title').textContent"), COPY.exportWithoutTitle('Damaged.note', 1))
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#unwritten-list li')].map(({ textContent }) => textContent)"),
    [COPY.pageLeftOut({ page: at, kind: 'damaged' })])
  await page.evaluate("document.querySelector('#unwritten button[value=cancel]').click()")
  await page.until("!document.getElementById('unwritten').open")
  assert.deepEqual(await downloadsOf(page), [])
  await choose('pdf')
  await page.until("document.getElementById('unwritten').open")
  await page.evaluate("document.getElementById('unwritten-go').click()")
  await page.until('globalThis.downloads.length === 1')
  const [{ bytes }] = await downloadsOf(page)
  assert.equal(boxesOf(bytes).length, pages.length - 1)
})

/** The public Manta sample whose strokes the writer can delete (download.test.mjs), and two of its strokes. */
const INK = 'erase-n5-20260016-all-mechanisms'
const [DELETED, MOVED] = [12, 9]

test('a waiting edit is in the PNG, and one the page does not draw yet is named before it (#901)', inBrave, async () => {
  const { bytes } = sample(INK)
  reader.open(bytes)
  const [deleted, moved] = [reader.target(0, [DELETED]), reader.target(0, [MOVED])]
  await openNote(bytes, 'Waiting.note')
  await page.until("(await (await import('./library.js')).listNotes()).some(({ name }) => name === 'Waiting.note')")
  await page.evaluate(`(async () => {
    const [library, queue] = await Promise.all([import('./library.js'), import('./queue.js')])
    await (await import('./editing.js')).turnOnEditing()
    const { id } = (await library.listNotes()).find(({ name }) => name === 'Waiting.note')
    await queue.saveEdit({ note: id, base: 'base', target: ${JSON.stringify(deleted)}, effect: 'removed', change: { kind: 'delete' } })
    await queue.saveEdit({ note: id, base: 'base', target: ${JSON.stringify(moved)}, effect: [1, 0, 0, 1, 30, 40], change: { kind: 'move' } })
  })()`)
  await page.until(`document.querySelector('.page h2').textContent.includes(${JSON.stringify(COPY.notShownYet)})`)
  await choose('png')
  await page.until("document.getElementById('unwritten').open")
  assert.equal(await page.evaluate("document.getElementById('unwritten-title').textContent"), COPY.exportWithoutTitle('Waiting.note', 1))
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#unwritten-list li')].map(({ textContent }) => textContent)"),
    [COPY.unwritten({ kind: 'move', page: 0 })])
  await page.evaluate("document.getElementById('unwritten-go').click()")
  await page.until('globalThis.downloads.length === 1')
  const [{ bytes: png }] = await downloadsOf(page)
  // The PNG is the page with the deletion written in by the shared writer, and the move left out.
  reader.open(bytes)
  const { bytes: copied } = reader.copy([{ target: deleted, effect: 'removed' }])
  reader.open(copied)
  const { pixels } = await reader.draw(0, greys)
  assert.deepEqual(greyPixels(Buffer.from(png)), pixels)
})

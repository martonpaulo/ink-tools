// One note's reader, away from the page's thread (#970). A message is one call; the answer has its number.
import { Reader, greysOf } from './reader.js'
import { logFailure } from './log.js'
import { pdfOf, pdfPage } from './export.js'

const RGBA = 4
const ALPHA = 3
const OPAQUE = 255
const HEX = 16
let reader

/** The bytes of a note's file; a file that cannot be read fails `unreadable`. */
const bytesOf = (file) => file.arrayBuffer().catch(() => {
  throw Object.assign(new Error('the file could not be read'), { kind: 'unreadable' })
})

const calls = {
  start: (module) => {
    reader = new Reader(module)
  },
  open: async (file) => {
    const bytes = await bytesOf(file)
    const opened = reader.open(new Uint8Array(bytes))
    // The library knows a copy by its bytes (#971); they are read here once.
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
      .map((byte) => byte.toString(HEX).padStart(2, '0')).join('')
    return { ...opened, hash, check: reader.check(), copyOnly: reader.copyOnly() }
  },
  draw: async (page, part) => {
    const { pixels, templateMissing } = await reader.draw(page, greysOfPicture, part)
    return { rgba: rgbaOf(pixels), templateMissing }
  },
  // A whole page for the view, `width` by `height`, as a picture made here (#852), and its small picture `small`
  // pixels wide when `small` is more than 0: the page's thread only shows them, so no frame of a scroll or a zoom
  // waits for pixels to be copied or made smaller.
  drawPage: async (page, width, height, small) => {
    const { pixels, templateMissing } = await reader.draw(page, greysOfPicture)
    const bitmap = await createImageBitmap(new ImageData(rgbaOf(pixels), width, height))
    const thumbnail = small > 0 ? await createImageBitmap(bitmap, {
      resizeWidth: small, resizeHeight: Math.round(small * height / width), resizeQuality: 'high',
    }) : null
    return { bitmap, thumbnail, templateMissing }
  },
  // The picture of a note's first page for the library (#333), `width` pixels wide, as a PNG. The worker
  // that makes them opens one note after another; the note open in a page has a worker of its own.
  cover: (file, width) => pagePicture(file, 0, width),
  // Two copies of a note changed on both sides (#909): the pages that differ, a picture of one of them as `cover`
  // makes it, and a page of one copy added to the other as a new page. None of them changes the open note.
  compare: async (first, second) => reader.compare(new Uint8Array(await bytesOf(first)), new Uint8Array(await bytesOf(second))),
  pagePicture: (file, page, width) => pagePicture(file, page, width),
  takePage: async (into, source, page, at) => reader.takePage(new Uint8Array(await bytesOf(into)), new Uint8Array(await bytesOf(source)), page, at),
  // A kept note's structure for Developer Tools (#767): its size, the reader's check, and each page's size, its
  // elements' numbers, kinds and boxes, and the record that cannot be read; never a word or a pixel of the note.
  structure: async (file) => {
    const bytes = await bytesOf(file)
    const { pages } = reader.open(new Uint8Array(bytes))
    return {
      bytes: bytes.byteLength, check: reader.check(), copyOnly: reader.copyOnly(),
      pages: pages.map(({ width, height }, page) => {
        const unselectable = reader.unselectable(page)
        const elements = unselectable ? [] : reader.elements(page).map(({ number, kind, frame }) => ({ number, kind, frame }))
        return { width, height, elements, unselectable }
      }),
    }
  },
  find: (text) => reader.find(text),
  // The note's Headings for the side list, and the picture of one whose words were not recognized (#331).
  headings: () => reader.headings(),
  headingPicture: (index) => ({ rgba: rgbaOf(reader.headingPicture(index)) }),
  // The note's five-star marks, and the picture of the band each marks, `width` pixels wide at most, made smaller
  // here so the list keeps no page-wide picture of each (#349).
  stars: () => reader.stars(),
  starPicture: async (index, { left, top, right, bottom }, width) => {
    const [wide, high] = [right - left, bottom - top]
    const whole = await createImageBitmap(new ImageData(rgbaOf(reader.starPicture(index)), wide, high))
    if (width >= wide) return { bitmap: whole }
    const bitmap = await createImageBitmap(whole, { resizeWidth: width, resizeHeight: Math.max(1, Math.round(width * high / wide)), resizeQuality: 'high' })
    whole.close()
    return { bitmap }
  },
  // An export of what the page shows (#901): one page as a PNG of the pixels `drawPage` shows, with the edits ahead,
  // and the note as a PDF, one page each, with its recognized words as text; a page that cannot be drawn is left out
  // and named in `failed` as `{ page, kind }`, so the page asks before it downloads.
  exportFacts: () => reader.exportFacts(),
  png: async (page, width, height) => (await pageFile(page, width, height)).png,
  pdf: async (pages) => {
    const { dotsPerInch, words } = reader.exportFacts()
    const [drawn, failed] = [[], []]
    for (const { page, width, height } of pages) {
      try {
        // Each page is compressed as soon as it is drawn, so its raw gray bytes are never kept to the last page.
        drawn.push(await pdfPage({ width, height, greys: (await reader.draw(page, greysOfPicture)).pixels, words: words[page] ?? [] }))
      } catch (error) {
        if (!error.kind) throw error
        failed.push({ page, kind: error.kind })
      }
    }
    return { bytes: drawn.length > 0 ? pdfOf(drawn, dotsPerInch) : null, failed }
  },
  // A whole page for the paper (#939), as a PNG file: a long note printed holds files, never one canvas for each page.
  printPage: (page, width, height) => pageFile(page, width, height),
  // A copy of the open note with its edits waiting (#887); the open note stays as it is.
  copy: (edits) => reader.copy(edits),
  // Join with Another Note (#338): that copy with every page of the note of `file` after its own, or the core's
  // refusal; the open note stays as it is.
  join: async (edits, file) => {
    const { bytes, refused } = reader.copy(edits)
    return { ...reader.join(bytes, new Uint8Array(await bytesOf(file))), refused }
  },
  // A page of the open note turned between portrait and landscape, or the core's refusal (#341), the turned note's bytes
  // only when `whole` asks for them; the open note stays.
  turn: (page, whole) => {
    const { bytes, ...answer } = reader.turn(page)
    return whole && bytes ? { ...answer, bytes } : answer
  },
  // Pages with Background (#340): why new pages like a page cannot take a picture, a picture the browser decodes here,
  // fitted to the page as its preview, and the note with the new pages; the open note stays.
  backgroundRefusal: (page) => reader.backgroundRefusal(page),
  fitBackground: (file, width, height, small) => fitted(file, width, height, small),
  addBackgrounds: (asked, pngs) => reader.addBackgrounds(asked, pngs),
  // Selecting and moving the elements of a page (#898), and what an edit of them is aimed at (#892, #893).
  elements: (page) => reader.elements(page),
  // What Tab goes to on a page (#916).
  stops: (page) => reader.stops(page),
  // Why nothing on a page can be selected (#459).
  unselectable: (page) => reader.unselectable(page),
  unselectablePages: () => reader.unselectablePages(),
  click: (asked) => reader.click(asked),
  rectangle: (asked) => reader.rectangle(asked),
  selectAll: (page) => reader.selectAll(page),
  outlines: (page, numbers) => reader.outlines(page, numbers),
  move: (asked) => reader.move(asked),
  arrange: (asked) => reader.arrange(asked),
  resize: (asked) => reader.resize(asked),
  step: (asked) => reader.step(asked),
  target: (page, numbers) => reader.target(page, numbers),
  aim: (target) => reader.aim(target),
  placed: (target, edits) => reader.placed(target, edits),
  // Where an inserted picture lands, and the picture in the Manta's greys (#264, #881).
  place: (asked) => reader.place(asked),
  toned: (rgba, width, height) => reader.toned(rgba, width, height),
  // What Cut and Copy keep for a paste, and where a paste lands (#327).
  clipping: (page, numbers) => reader.clipping(page, numbers),
  paste: (asked) => reader.paste(asked),
  // The text box of Convert to Text (#342).
  convert: (asked) => reader.convert(asked),
  // Where a duplicate of the selection lands (#335).
  duplicate: (asked) => reader.duplicate(asked),
  // The shapes and the table of Insert (#351).
  shapes: () => reader.shapes(),
  shape: (asked) => reader.shape(asked),
  // The edits ahead that each page is drawn with, and Undo's rules (#314).
  ahead: (edits) => reader.ahead(edits),
  history: (step) => reader.history(step),
  undoChoice: (target, effect) => reader.undoChoice(target, effect),
  zoom: (shown, larger) => reader.zoom(shown, larger),
  // The page list's selection (#920).
  pagePick: (selection, pick, page) => reader.pagePick(selection, pick, page),
}

self.addEventListener('message', async ({ data: { id, call, args } }) => {
  try {
    const value = await calls[call](...args)
    self.postMessage({ id, value }, value?.rgba ? [value.rgba.buffer] : value?.bitmap ? [value.bitmap, value.thumbnail].filter(Boolean) : [])
  } catch (error) {
    if (!error.kind) logFailure(error)
    self.postMessage({ id, failure: error.kind ?? 'stopped', check: error.check ?? null })
  }
})

/** Page `index` (from 0) of the note of `file`, `width` pixels wide, as a PNG; a page the note does not have fails `damaged`. */
async function pagePicture(file, index, width) {
  const bytes = await bytesOf(file)
  const shown = reader.open(new Uint8Array(bytes)).pages[index]
  if (!shown) throw Object.assign(new Error('the note has no such page'), { kind: 'damaged' })
  const { pixels } = await reader.draw(index, greysOfPicture)
  const page = new OffscreenCanvas(shown.width, shown.height)
  page.getContext('2d', { alpha: false }).putImageData(new ImageData(rgbaOf(pixels), shown.width, shown.height), 0, 0)
  const picture = new OffscreenCanvas(width, Math.round(width * shown.height / shown.width))
  const context = picture.getContext('2d', { alpha: false })
  context.imageSmoothingQuality = 'high'
  context.drawImage(page, 0, 0, picture.width, picture.height)
  return picture.convertToBlob({ type: 'image/png' })
}

/**
 * The picture of `file`, decoded by the browser, as the background of a page `width` by `height` (#340): `{ png, preview }`,
 * the reader's fitted gray PNG of the whole page and a PNG of it `small` pixels wide, or `{ unread }` for a file the
 * browser cannot decode as a picture. A picture larger than the page is made smaller first, as the core fits it anyway.
 */
async function fitted(file, width, height, small) {
  let picture
  try {
    picture = await createImageBitmap(file)
  } catch {
    return { unread: true }
  }
  try {
    const scale = Math.min(1, width / picture.width, height / picture.height)
    const [wide, high] = [Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale))]
    const canvas = new OffscreenCanvas(wide, high)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture, 0, 0, wide, high)
    const png = reader.fitBackground(context.getImageData(0, 0, wide, high).data, wide, high)
    const shown = await createImageBitmap(new Blob([png], { type: 'image/png' }), {
      resizeWidth: small, resizeHeight: Math.round(small * height / width), resizeQuality: 'high',
    })
    const preview = new OffscreenCanvas(shown.width, shown.height)
    preview.getContext('2d', { alpha: false }).drawImage(shown, 0, 0)
    shown.close()
    return { png, preview: await preview.convertToBlob({ type: 'image/png' }) }
  } finally {
    picture.close()
  }
}

/** A page as a PNG file of the pixels the view shows, with the edits ahead, and whether its template is missing. */
async function pageFile(page, width, height) {
  const { pixels, templateMissing } = await reader.draw(page, greysOfPicture)
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext('2d', { alpha: false }).putImageData(new ImageData(rgbaOf(pixels), width, height), 0, 0)
  return { png: await canvas.convertToBlob({ type: 'image/png' }), templateMissing }
}

/** The browser reads a template's PNG, its numbers as they are, on white paper. */
async function greysOfPicture(png) {
  const picture = await createImageBitmap(new Blob([png], { type: 'image/png' }), { colorSpaceConversion: 'none' })
  const { width, height } = picture
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  context.fillStyle = 'white'
  context.fillRect(0, 0, width, height)
  context.drawImage(picture, 0, 0)
  picture.close()
  return { width, height, pixels: greysOf(context.getImageData(0, 0, width, height).data) }
}

/** Each grey as an opaque RGBA pixel, written one 32-bit word at a time: a page in a few ms, so an edit shows at once (#314). */
function rgbaOf(greys) {
  const rgba = new Uint8ClampedArray(greys.length * RGBA)
  const words = new Uint32Array(rgba.buffer)
  // The word of each grey a byte holds, 0 to 255, by its value: the same bytes red, green, blue and alpha, in the
  // machine's order.
  const word = new Uint32Array(new Uint8ClampedArray((OPAQUE + 1) * RGBA).map((_, at) => (at % RGBA === ALPHA ? OPAQUE : Math.floor(at / RGBA))).buffer)
  for (let at = 0; at < greys.length; at += 1) words[at] = word[greys[at]]
  return rgba
}

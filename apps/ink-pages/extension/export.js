// What an export of the open note holds (#901, #941): its text, and a PDF of its pages. Both take what the reader
// gave, the drawn pixels and the recognized words, and parse no byte of a note. It runs in the note's worker, in the
// page and in Node, so it uses nothing of the page.

/** A PDF's unit, the point, is this part of an inch. */
const POINTS_PER_INCH = 72
/** The part of a word's box under its baseline, as Helvetica's descender gives it. */
const DESCENT = 0.2
/** Helvetica's mean width of a letter, as a part of its size: a word is stretched from it to fill its box. */
const LETTER = 0.5
/** PDF's text render mode that paints nothing, so the words are found but never seen. */
const INVISIBLE = 3
/** The last character of WinAnsiEncoding that is the same in Latin-1, and the first after the control characters. */
const [LAST_LATIN, FIRST_PRINTED, LAST_ASCII, FIRST_UPPER] = [0xff, 0x20, 0x7e, 0xa0]
/** The decimals of a number written in the file. */
const DECIMALS = 2

/**
 * The text of a note: each page's lines, pages apart by a blank line; an empty page adds nothing, and each page of
 * `unread` gives one line, `missing(page)`, in its place (#941). `words` is the reader's lines of each page, null where
 * they could not be read.
 */
export function noteText(words, unread, missing) {
  const left = new Set(unread)
  const pages = words.map((lines, page) => (left.has(page) ? missing(page) : (lines ?? []).join('\n')))
  return `${pages.filter(Boolean).join('\n\n')}\n`
}

/**
 * One page of a PDF, `{ width, height, greys, words }`: its gray pixels, one byte each, row by row, and its words
 * `{ text, box }`, made ready for `pdfOf` with the pixels compressed. The result keeps no raw pixel, so the caller
 * keeps only this between pages, never a whole page of gray bytes (#901).
 */
export async function pdfPage({ width, height, greys, words }) {
  return { width, height, picture: await deflated(greys), words }
}

/**
 * A PDF of `pages`, each made by `pdfPage`: its pixels as one picture filling a page of the same size at `dotsPerInch`,
 * and its words as text in their boxes, in the render mode that paints nothing, so they can be found and selected
 * (#901). A page of raw pixels is refused, as it would be kept whole until the last page.
 */
export function pdfOf(pages, dotsPerInch) {
  const scale = POINTS_PER_INCH / dotsPerInch
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']
  const kids = []
  for (const { width, height, picture, words } of pages) {
    if (!(picture instanceof Uint8Array)) throw new TypeError('pdfOf takes the pages of pdfPage')
    const pageAt = objects.length + 1
    const [pictureAt, contentAt] = [pageAt + 1, pageAt + 2]
    kids.push(`${pageAt} 0 R`)
    const content = [`${round(scale)} 0 0 ${round(scale)} 0 0 cm`, `q ${width} 0 0 ${height} 0 0 cm /P Do Q`, ...words.map((word) => wordAt(word, height))].join('\n')
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${round(width * scale)} ${round(height * scale)}] /Resources << /Font << /F 3 0 R >> /XObject << /P ${pictureAt} 0 R >> >> /Contents ${contentAt} 0 R >>`,
      [`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${picture.length} >>\nstream\n`, picture, '\nendstream'],
      [`<< /Length ${content.length} >>\nstream\n`, content, '\nendstream'],
    )
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`
  return written(objects)
}

/** One word as text in its box, its height the font's size, stretched to the box's width; `height` is the page's. */
function wordAt({ text, box: { left, top, right, bottom } }, height) {
  const size = Math.max(1, bottom - top)
  const letters = Math.max(1, [...text].length)
  const stretch = round((right - left) / (LETTER * size * letters))
  return `BT ${INVISIBLE} Tr /F ${size} Tf ${stretch} 0 0 1 ${left} ${round(height - bottom + DESCENT * size)} Tm (${winAnsi(text)}) Tj ET`
}

/**
 * `text` in WinAnsiEncoding, escaped for a PDF string. shortcut: a letter outside Latin-1 becomes `?`, so such a word
 * is found only by its other letters; a Type 0 font with a Unicode map would keep it, when a note needs one.
 */
function winAnsi(text) {
  return [...text].map((letter) => {
    const code = letter.codePointAt(0)
    const kept = (code >= FIRST_PRINTED && code <= LAST_ASCII) || (code >= FIRST_UPPER && code <= LAST_LATIN) ? letter : '?'
    return '\\()'.includes(kept) ? `\\${kept}` : kept
  }).join('')
}

const round = (value) => Number(value.toFixed(DECIMALS))

/** `bytes` as zlib's deflate, the PDF's FlateDecode. */
async function deflated(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** The file of `objects`, numbered from 1, each a string or a list of strings and bytes, with its table of places. */
function written(objects) {
  const parts = []
  let length = 0
  const add = (part) => {
    // Every string here is Latin-1, one byte for each character.
    const bytes = typeof part === 'string' ? Uint8Array.from(part, (letter) => letter.charCodeAt(0)) : part
    parts.push(bytes)
    length += bytes.length
  }
  add('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  const places = objects.map((object, at) => {
    const place = length
    add(`${at + 1} 0 obj\n`)
    for (const part of [object].flat()) add(part)
    add('\nendobj\n')
    return place
  })
  const table = length
  add(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, '0')} 00000 n \n`).join('')}`)
  add(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`)
  const file = new Uint8Array(length)
  let at = 0
  for (const part of parts) {
    file.set(part, at)
    at += part.length
  }
  return file
}

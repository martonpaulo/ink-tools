// The repository's sample notes, for the tests of the extension.
import fs from 'node:fs'
import path from 'node:path'

const FIXTURES = path.join(import.meta.dirname, '../../NoteFormat/Tests/NoteFormatTests/Fixtures')
/** FNV-1a of 64 bits in two halves of 32: its start, and its prime, which is 2 to the 40th plus `prime`. */
export const FNV = { high: 0xcbf29ce4, low: 0x84222325, prime: 0x1b3, shift: 8, half: 2 ** 32, hex: 16, digits: 8 }
const TRIES = 200
const DAMAGE = { value: 0xff, length: 64 }

export const samples = [FIXTURES, path.join(FIXTURES, 'corpus')].flatMap((folder) =>
  fs.readdirSync(folder).filter((name) => name.endsWith('.note')).sort().map((name) => ({
    name: path.basename(name, '.note'), file: path.join(folder, name),
    get bytes() { return new Uint8Array(fs.readFileSync(path.join(folder, name))) },
  })))

export function sample(name) {
  const found = samples.find((note) => note.name === name)
  if (!found) throw new Error(`no sample note ${name}`)
  return found
}

/** The checksum Sources/note-facts prints of a page's pixels. */
export function checksum(bytes) {
  let { high, low } = FNV
  for (const byte of bytes) {
    const mixed = (low ^ byte) >>> 0
    const product = mixed * FNV.prime
    high = (high * FNV.prime + Math.floor(product / FNV.half) + ((mixed << FNV.shift) >>> 0)) % FNV.half
    low = product % FNV.half
  }
  return `${high.toString(FNV.hex)}${low.toString(FNV.hex).padStart(FNV.digits, '0')}`
}

/** The sample whose handwriting the tablet recognized. */
export const WITH_WORDS = 'heading-n5-20260016-backgrounds-marker'

/** A sample with one word overwritten so that one page cannot be drawn and another still can. */
export async function damagedPage(reader, greys) {
  const { bytes } = sample(WITH_WORDS)
  const step = Math.floor(bytes.length / TRIES)
  for (let start = step; start < bytes.length; start += step) {
    const note = bytes.slice()
    note.fill(DAMAGE.value, start, start + DAMAGE.length)
    const drawn = []
    try {
      for (const page of reader.open(note).pages.keys()) {
        drawn.push(await reader.draw(page, greys).then(() => true, ({ kind }) => { if (kind !== 'damaged') throw kind }))
      }
    } catch {
      continue
    }
    if (drawn.includes(true) && drawn.includes(undefined)) return { note, at: drawn.indexOf(undefined), other: drawn.indexOf(true) }
  }
  throw new Error('no damage of the sample stops one page alone')
}

/** Notes with no real words in them: `count` notes of ten pages of six lines of ten made-up words. */
export const SYNTHETIC = { notes: 5000, pages: 10, lines: 6, words: 10, rare: 'quorvex', rareIn: [17, 2500, 4999] }

/**
 * The words of `SYNTHETIC` notes, `[{ id, name, pages }]`, the same on every run. Self-contained, so a
 * test can send its source to a page and make them there.
 */
export function syntheticNotes({ notes, pages, lines, words, rare, rareIn }) {
  const syllables = ['kal', 'lom', 'mir', 'nev', 'rup', 'tas', 'vol', 'zin', 'pex', 'sud', 'dak', 'fon']
  let seed = 7
  const next = (below) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    // The low bits of this generator repeat in short cycles; the high ones do not.
    return Math.floor(seed / 65536) % below
  }
  const word = () => Array.from({ length: 1 + next(2) }, () => syllables[next(syllables.length)]).join('')
  return Array.from({ length: notes }, (_, note) => ({
    id: `synthetic-${note}`,
    name: `Synthetic ${note + 1}.note`,
    pages: Array.from({ length: pages }, (_, page) => Array.from({ length: lines }, (_, line) => {
      const made = Array.from({ length: words }, word)
      if (rareIn.includes(note) && page === note % pages && line === 0) made[3] = rare
      return made.join(' ')
    })),
  }))
}

/** The model a note made by `withUnknownModel` names: a code no Supernote has yet (#928). */
export const UNKNOWN_MODEL = 'N9'
/** The Nomad sample, whose page size the reader gives to every model it does not know. */
export const FROM_NOMAD = 'nomad'

/**
 * The Nomad sample as if a tablet model the reader does not know made it (#928): its header's
 * `APPLY_EQUIPMENT` reads `UNKNOWN_MODEL`, of the same length, so no address moves.
 */
export function withUnknownModel() {
  const bytes = sample(FROM_NOMAD).bytes.slice()
  const [from, to] = [new TextEncoder().encode('<APPLY_EQUIPMENT:N6>'), new TextEncoder().encode(`<APPLY_EQUIPMENT:${UNKNOWN_MODEL}>`)]
  const at = bytes.findIndex((_, index) => from.every((byte, offset) => bytes[index + offset] === byte))
  if (at < 0 || from.length !== to.length) throw new Error(`${FROM_NOMAD} names no Nomad in its header`)
  bytes.set(to, at)
  return bytes
}

/** `bytes` with the length of their first page's block running past the end of the file, so no page can be read (#928). */
export function withUnreadablePages(bytes) {
  const mark = new TextEncoder().encode('<PAGEID:')
  const at = bytes.findIndex((_, index) => mark.every((byte, offset) => bytes[index + offset] === byte))
  if (at < 4) throw new Error('the note has no page block')
  bytes.set([0xf0, 0xff, 0xff, 0x7f], at - 4)
  return bytes
}

/** Sample `name` made `count` pages long (#523): its page list names its own pages again, so no page is written anew. */
export function longer(name, count) {
  const bytes = sample(name).bytes
  const view = new DataView(bytes.buffer)
  const footerAt = view.getUint32(bytes.length - 4, true)
  const footer = new TextDecoder().decode(bytes.slice(footerAt + 4, footerAt + 4 + view.getUint32(footerAt, true)))
  const pages = [...footer.matchAll(/<PAGE(\d+):(\d+)>/g)].map(([, , at]) => at)
  const more = Array.from({ length: Math.max(count - pages.length, 0) }, (_, at) => `<PAGE${pages.length + at + 1}:${pages[at % pages.length]}>`)
  const text = new TextEncoder().encode(footer + more.join(''))
  const note = new Uint8Array(footerAt + 4 + text.length + 8)
  note.set(bytes.slice(0, footerAt))
  new DataView(note.buffer).setUint32(footerAt, text.length, true)
  note.set(text, footerAt + 4)
  note.set(new TextEncoder().encode('tail'), note.length - 8)
  new DataView(note.buffer).setUint32(note.length - 4, footerAt, true)
  return note
}

/** The part a note made by `withUnknownPart` names on its first page: a recording, which the reader does not know. */
export const UNKNOWN_PART = 'AUDIOTRACK'

/**
 * Sample `name` with a part the reader does not know on its first page (#891): a block of three bytes
 * that its page names as `UNKNOWN_PART`, as NoteCheckTests builds one. The page itself never parses a
 * note; only this test helper does, to make one.
 */
export function withUnknownPart(name) {
  const bytes = sample(name).bytes
  const view = new DataView(bytes.buffer)
  const word = (at) => view.getUint32(at, true)
  const text = (at) => new TextDecoder().decode(bytes.slice(at + 4, at + 4 + word(at)))
  const footerAt = word(bytes.length - 4)
  const footer = text(footerAt)
  const firstAt = Number(/<PAGE1:(\d+)>/.exec(footer)[1])
  const parts = [bytes.slice(0, footerAt)]
  let size = footerAt
  const add = (content) => {
    const at = size
    const length = new Uint8Array(4)
    new DataView(length.buffer).setUint32(0, content.length, true)
    parts.push(length, content)
    size += 4 + content.length
    return at
  }
  const encode = (value) => new TextEncoder().encode(value)
  const unknown = add(new Uint8Array([1, 2, 3]))
  const page = add(encode(`${text(firstAt)}<${UNKNOWN_PART}:${unknown}>`))
  const end = add(encode(footer.replace(`<PAGE1:${firstAt}>`, `<PAGE1:${page}>`)))
  const tail = new Uint8Array(8)
  tail.set(encode('tail'))
  new DataView(tail.buffer).setUint32(4, end, true)
  parts.push(tail)
  const note = new Uint8Array(size + tail.length)
  let at = 0
  for (const part of parts) {
    note.set(part, at)
    at += part.length
  }
  return note
}

/** The record layout a test changes (`ElementRecord` of NoteFormat's PageElements.swift), from a record's length word. */
const RECORD = { disabledAreas: 212, disabledArea: 24, point: 8, arraysAfterPoints: [2, 4, 1, 8, 4] }

/**
 * Sample `name` with record `index` (from 0) of its first page changed (#459): `deleted`, its trail status made
 * negative, as the tablet leaves a record it deleted; or `broken`, its point count made larger than its bytes, so
 * the page's elements cannot be read. As `withUnknownPart`, only this test helper parses the note.
 */
export function withRecord(name, index, change) {
  const bytes = sample(name).bytes
  const view = new DataView(bytes.buffer)
  const word = (at) => view.getUint32(at, true)
  const text = (at) => new TextDecoder().decode(bytes.slice(at + 4, at + 4 + word(at)))
  const firstAt = Number(/<PAGE1:(\d+)>/.exec(text(word(bytes.length - 4)))[1])
  let record = Number(/<TOTALPATH:(\d+)>/.exec(text(firstAt))[1]) + 8
  for (let skip = 0; skip < index; skip += 1) record += 4 + word(record)
  const points = record + RECORD.disabledAreas + 4 + word(record + RECORD.disabledAreas) * RECORD.disabledArea
  if (change === 'broken') {
    view.setUint32(points, 0xffffff, true)
    return bytes
  }
  let at = points + 4 + word(points) * RECORD.point
  for (const size of RECORD.arraysAfterPoints) at += 4 + word(at) * size
  view.setInt32(at, -1, true)
  return bytes
}

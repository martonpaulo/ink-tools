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

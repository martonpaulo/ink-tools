// One ZIP file of stored entries (#971): Save Backups gives every backup, and Export Notes every note chosen (#914), as
// files in one download, since Brave gives an extension page no folder picker. No compression: a note's pages are
// compressed already.
// The format: https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT (4.3.7, 4.3.12, 4.3.16).
// shortcut: no ZIP64, so the whole file stays under 4 GB and 65,535 entries; past them, `zip` refuses.
// Upgrade when a backup set can pass them, which the limits of #890 rule out unless held backups pile up.

/** The widths of a header's fields, in bytes. */
const SHORT = 2
const LONG = 4
const LIMIT = 2 ** 32 - 1
const MOST_ENTRIES = 2 ** 16 - 1
const MADE_BY = 0x031e // Unix, version 3.0
const NEEDED = 20 // version 2.0
const UTF8_NAMES = 0x0800
const SIGNATURE = { local: 0x04034b50, central: 0x02014b50, end: 0x06054b50 }
const FILE_MODE = 0o100644
const MODE_SHIFT = 16
/** The parts of a date and a time in the MS-DOS fields the format keeps. */
const DOS = { epoch: 1980, year: 9, month: 5, hour: 11, minute: 5, secondsPerUnit: 2 }

/** CRC-32 of the ZIP format: reflected, polynomial 0xEDB88320. */
const POLYNOMIAL = 0xedb88320
const BYTE = 0xff
const BITS = 8
const table = Array.from({ length: BYTE + 1 }, (_, byte) => {
  let value = byte
  for (let bit = 0; bit < BITS; bit += 1) value = value & 1 ? POLYNOMIAL ^ (value >>> 1) : value >>> 1
  return value >>> 0
})

export function crc32(bytes) {
  let crc = LIMIT
  for (const byte of bytes) crc = table[(crc ^ byte) & BYTE] ^ (crc >>> BITS)
  return (crc ^ LIMIT) >>> 0
}

/** The time and date fields of a ZIP entry, in local time as the format has it. */
function dosTime(date) {
  const time = (date.getHours() << DOS.hour) | (date.getMinutes() << DOS.minute) | Math.floor(date.getSeconds() / DOS.secondsPerUnit)
  const day = ((Math.max(date.getFullYear(), DOS.epoch) - DOS.epoch) << DOS.year) | ((date.getMonth() + 1) << DOS.month) | date.getDate()
  return { time, day }
}

/** A header of `fields`, each `[value, width]`, little-endian, one after the other. */
function header(fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, width]) => sum + width, 0)))
  let at = 0
  for (const [value, width] of fields) {
    if (width === LONG) view.setUint32(at, value, true)
    else view.setUint16(at, value, true)
    at += width
  }
  return view
}

const tooLarge = (message) => Object.assign(new Error(message), { kind: 'zipFull' })

/**
 * A ZIP of `entries` (`{ name, file, date }`, `file` a Blob) as a Blob. Each file is read once for its
 * CRC-32 and then goes into the ZIP as it is, so only one is in memory at a time.
 */
export async function zip(entries) {
  if (entries.length > MOST_ENTRIES) throw tooLarge('more files than one ZIP file holds')
  const parts = []
  const central = []
  let offset = 0
  const encoder = new TextEncoder()
  for (const { name, file, date } of entries) {
    const path = encoder.encode(name)
    const crc = crc32(new Uint8Array(await file.arrayBuffer()))
    const { size } = file
    const { time, day } = dosTime(date)
    // Version, flags, method (stored), time, date, CRC, both sizes, name length: the same in both headers.
    const common = [[NEEDED, SHORT], [UTF8_NAMES, SHORT], [0, SHORT], [time, SHORT], [day, SHORT],
      [crc, LONG], [size, LONG], [size, LONG], [path.length, SHORT]]
    const local = header([[SIGNATURE.local, LONG], ...common, [0, SHORT]])
    // Then: extra, comment, disk, internal and external attributes, where the local header starts.
    central.push(header([[SIGNATURE.central, LONG], [MADE_BY, SHORT], ...common, [0, SHORT], [0, SHORT], [0, SHORT],
      [0, SHORT], [(FILE_MODE << MODE_SHIFT) >>> 0, LONG], [offset, LONG]]), path)
    parts.push(local, path, file)
    offset += local.byteLength + path.length + size
    if (offset > LIMIT) throw tooLarge('the files pass 4 GB, more than one ZIP file holds')
  }
  const centralSize = central.reduce((sum, part) => sum + part.byteLength, 0)
  // Disk numbers, entries on this disk and in all, the central directory's size and start, comment.
  const end = header([[SIGNATURE.end, LONG], [0, SHORT], [0, SHORT], [entries.length, SHORT], [entries.length, SHORT],
    [centralSize, LONG], [offset, LONG], [0, SHORT]])
  return new Blob([...parts, ...central, end], { type: 'application/zip' })
}

// Pictures the tests of the extension make, as PNG files: Insert's picture (#264) and Pages with Background (#340).
import zlib from 'node:zlib'

const RGBA = 4
const OPAQUE = 255
/** A PNG of `width` by `height` RGBA pixels, each `color(x, y)`: [red, green, blue]. */
export function png(width, height, color) {
  const lines = Buffer.alloc((width * RGBA + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const start = y * (width * RGBA + 1)
    for (let x = 0; x < width; x += 1) Buffer.from([...color(x, y), OPAQUE]).copy(lines, start + 1 + x * RGBA)
  }
  const chunk = (type, data) => {
    const typed = Buffer.concat([Buffer.from(type), data])
    const length = Buffer.alloc(RGBA)
    length.writeUInt32BE(data.length)
    const check = Buffer.alloc(RGBA)
    check.writeUInt32BE(zlib.crc32(typed))
    return Buffer.concat([length, typed, check])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, RGBA)
  header.set([8, 6, 0, 0, 0], 2 * RGBA)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(lines)), chunk('IEND', Buffer.alloc(0))])
}

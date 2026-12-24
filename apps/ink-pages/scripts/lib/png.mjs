// Reads a PNG's pixels as greys with no browser, for the checks that stand for the page (#969, #970).
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'

// A PNG: where its header's fields are, the bytes around a chunk's data, the channels of each colour
// type, and its row filters (W3C PNG, sections 5, 9 and 11).
const PNG = {
  signature: 8, width: 16, height: 20, depth: 24, colour: 25, interlace: 28, chunkName: 4, chunkData: 8, chunkExtra: 12,
}
const CHANNELS = { 0: 1, 2: 3, 6: 4 }
const RGBA = 4
const FILTER_NONE = 0
const FILTER_LEFT = 1
const FILTER_UP = 2
const FILTER_AVERAGE = 3
const FILTER_PAETH = 4
const WHITE = 255
// The weights of red, green and blue in a grey (ITU-R BT.601).
const LUMA = [0.299, 0.587, 0.114]

export function pngSize(png) {
  return { width: png.readUInt32BE(PNG.width), height: png.readUInt32BE(PNG.height) }
}

// The pixels of an 8-bit PNG that is not interlaced, as it stores them: `channels` bytes each, row after row.
export function rawPixels(png) {
  const { width, height } = pngSize(png)
  const [depth, colour, interlace] = [png[PNG.depth], png[PNG.colour], png[PNG.interlace]]
  const channels = CHANNELS[colour]
  assert.ok(depth === 8 && interlace === 0 && channels, `a PNG of depth ${depth}, colour type ${colour}`)
  const parts = []
  for (let at = PNG.signature; at < png.length;) {
    const length = png.readUInt32BE(at)
    const data = at + PNG.chunkData
    if (png.toString('latin1', at + PNG.chunkName, data) === 'IDAT') parts.push(png.subarray(data, data + length))
    at += PNG.chunkExtra + length
  }
  const data = inflateSync(Buffer.concat(parts))
  const stride = width * channels
  const pixels = new Uint8Array(stride * height)
  let above = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1)
    const row = data.subarray(start + 1, start + 1 + stride)
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? row[x - channels] : 0
      const corner = x >= channels ? above[x - channels] : 0
      row[x] += predicted(data[start], left, above[x], corner)
    }
    pixels.set(row, y * stride)
    above = row
  }
  return { width, height, channels, data: pixels }
}

// The grey pixels of an 8-bit PNG that is not interlaced, on white where it is transparent.
export function greyPixels(png) {
  const { width, height, channels, data } = rawPixels(png)
  const grey = new Uint8Array(width * height)
  for (let at = 0; at < grey.length; at++) {
    const pixel = data.subarray(at * channels, (at + 1) * channels)
    const level = LUMA.reduce((sum, weight, colour) => sum + weight * pixel[channels === 1 ? 0 : colour], 0)
    const alpha = channels === RGBA ? pixel.at(-1) / WHITE : 1
    grey[at] = Math.round(level * alpha + WHITE * (1 - alpha))
  }
  return grey
}

function predicted(filter, left, up, corner) {
  if (filter === FILTER_NONE) return 0
  if (filter === FILTER_LEFT) return left
  if (filter === FILTER_UP) return up
  if (filter === FILTER_AVERAGE) return (left + up) >> 1
  assert.equal(filter, FILTER_PAETH, `a PNG row filter ${filter}`)
  const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)]
  return a <= b && a <= c ? left : b <= c ? up : corner
}

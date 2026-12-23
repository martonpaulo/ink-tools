// Runs the WebAssembly build and the native build of note-facts over the sample notes and compares every
// line: pixels, elements, words, search and written bytes (#969). Node runs the file in V8, the engine of
// the browser it is for. It also reads custom templates' PNGs, as the page around the reader will.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import { WASI } from 'node:wasi'

const usage = 'usage: node scripts/wasm-compare.mjs NATIVE WASM NOTES...'
const [native, wasmFile, ...folders] = process.argv.slice(2)
if (folders.length === 0) {
  console.error(usage)
  process.exit(2)
}

// The largest WebAssembly file the extension may carry.
const SIZE_LIMIT = 10_000_000
// Damaged copies of each note both builds read: a refusal is right, a stopped program is not.
const DAMAGED_COPIES = 40
// A drawn page against the tablet's own picture of it, as FixtureTests measures it.
const GREY_THRESHOLD = 16
const DIFFERING_SHARE = 0.005
// The most text one run of the native build may print: 256 MB.
const MOST_OUTPUT = 1 << 28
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

const size = fs.statSync(wasmFile).size
console.log(`wasm-check: the WebAssembly file is ${size} bytes, limit ${SIZE_LIMIT}`)
assert.ok(size <= SIZE_LIMIT, `the WebAssembly file is ${size} bytes, over the limit of ${SIZE_LIMIT}`)

const module = await WebAssembly.compile(fs.readFileSync(wasmFile))
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wasm-check.'))
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }))

function runNative(mode, note, last) {
  const run = spawnSync(native, [mode, note, last], {
    encoding: 'utf8', env: { ...process.env, TZ: 'UTC' }, maxBuffer: MOST_OUTPUT,
  })
  if (run.error) throw run.error
  return { code: run.status ?? run.signal, text: run.stdout }
}

async function runWasm(mode, note, last) {
  const out = path.join(work, 'wasm.txt')
  const stdout = fs.openSync(out, 'w')
  const folder = mode === 'damage' ? work : last
  const wasi = new WASI({
    version: 'preview1',
    args: ['note-facts', mode, `/note/${path.basename(note)}`, mode === 'damage' ? last : '/templates'],
    env: { TZ: 'UTC' },
    preopens: { '/note': path.dirname(note), '/templates': folder },
    stdout,
  })
  let code
  try {
    code = wasi.start(await WebAssembly.instantiate(module, wasi.getImportObject()))
  } catch (error) {
    code = String(error)
  } finally {
    fs.closeSync(stdout)
  }
  return { code, text: fs.readFileSync(out, 'utf8') }
}

function same(name, one, other) {
  const [expected, got] = [one.text.split('\n'), other.text.split('\n')]
  const at = expected.findIndex((line, index) => line !== got[index])
  if (at >= 0 || expected.length !== got.length) {
    const line = at >= 0 ? at : expected.length
    throw new Error(`${name}, line ${line + 1}, exit ${one.code} and ${other.code}\n` +
      `  native: ${expected[line]?.slice(0, 400)}\n  wasm:   ${got[line]?.slice(0, 400)}`)
  }
  assert.equal(one.code, 0, `${name}: the native build ended with ${one.code}`)
  assert.equal(other.code, 0, `${name}: the WebAssembly build ended with ${other.code}`)
}

// The grey pixels of an 8-bit PNG that is not interlaced, on white where it is transparent.
function greyPixels(png) {
  const [width, height] = [png.readUInt32BE(PNG.width), png.readUInt32BE(PNG.height)]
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
  const grey = new Uint8Array(width * height)
  let above = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1)
    const row = data.subarray(start + 1, start + 1 + stride)
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? row[x - channels] : 0
      const corner = x >= channels ? above[x - channels] : 0
      row[x] += predicted(data[start], left, above[x], corner)
    }
    for (let x = 0; x < width; x++) {
      const pixel = row.subarray(x * channels, (x + 1) * channels)
      const level = LUMA.reduce((sum, weight, at) => sum + weight * pixel[channels === 1 ? 0 : at], 0)
      const alpha = channels === RGBA ? pixel.at(-1) / WHITE : 1
      grey[y * width + x] = Math.round(level * alpha + WHITE * (1 - alpha))
    }
    above = row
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

const notes = folders.flatMap((folder) =>
  fs.readdirSync(folder).filter((name) => name.endsWith('.note')).sort().map((name) => path.join(folder, name)))
let templates = 0
for (const note of notes) {
  const name = path.basename(note, '.note')
  const [ours, theirs] = ['native', 'wasm'].map((build) => fs.mkdtempSync(path.join(work, `${build}.`)))
  same(`${name}, its templates`, runNative('templates', note, ours), await runWasm('templates', note, theirs))
  const pictures = fs.readdirSync(ours)
  assert.deepEqual(fs.readdirSync(theirs), pictures, `${name}: the two builds found different templates`)
  for (const picture of pictures) {
    const grey = greyPixels(fs.readFileSync(path.join(theirs, picture)))
    for (const folder of [ours, theirs]) fs.writeFileSync(path.join(folder, picture.replace('.png', '.grey')), grey)
  }
  const facts = runNative('read', note, ours)
  same(name, facts, await runWasm('read', note, theirs))
  assert.ok(facts.text.includes('page 1 pixels: '), `${name}: its first page was not drawn`)
  for (const picture of pictures) {
    const page = path.basename(picture, '.png')
    const drawn = fs.readFileSync(path.join(theirs, `${page}.drawn`))
    const tablet = greyPixels(fs.readFileSync(path.join(path.dirname(note), `${name}-p${page}.png`)))
    assert.equal(drawn.length, tablet.length, `${name} page ${page}: another size than the tablet's`)
    const differing = drawn.reduce((sum, grey, at) => sum + (Math.abs(grey - tablet[at]) > GREY_THRESHOLD), 0)
    assert.ok(differing <= drawn.length * DIFFERING_SHARE,
      `${name} page ${page}: ${differing} pixels differ from the tablet's picture`)
    templates += 1
  }
  const count = String(DAMAGED_COPIES)
  same(`${name}, damaged`, runNative('damage', note, count), await runWasm('damage', note, count))
}
assert.ok(notes.length > 0 && templates > 0, 'no sample note, or none with a custom template, was compared')
console.log(`wasm-check: ${notes.length} notes give the same in both builds, ${templates} custom templates ` +
  `match their pictures, and ${notes.length * DAMAGED_COPIES} damaged copies stop neither`)

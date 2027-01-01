// The extension's reader in Node, with no browser (#970): every page of every sample note has the pixels
// and the words of the native build, whose results scripts/wasm-check.sh keeps in INK_PAGES_FACTS.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
import { Reader } from '../reader.js'
import { checksum, FROM_NOMAD, sample, samples, UNKNOWN_MODEL, UNKNOWN_PART, WITH_WORDS, withUnknownModel, withUnknownPart, withUnreadablePages } from './samples.mjs'

const [extension, facts] = [process.env.INK_PAGES_EXTENSION, process.env.INK_PAGES_FACTS]
const needsBuild = { skip: extension && facts ? false : 'no build; scripts/wasm-check.sh makes one' }
const module = extension && new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm')))
const greys = async (png) => ({ ...pngSize(Buffer.from(png)), pixels: greyPixels(Buffer.from(png)) })
const failure = (kind) => (error) => error.kind === kind
/** Damaged copies of each sample. */
const COPIES = 12

test('every page of every sample has the native pixels and words', needsBuild, async () => {
  const reader = new Reader(module)
  for (const { name, bytes } of samples) {
    const expected = fs.readFileSync(path.join(facts, `${name}.txt`), 'utf8')
    const { pages, words } = reader.open(bytes)
    assert.ok(expected.startsWith(`note: ${pages.length} pages`), `${name}: ${pages.length} pages`)
    for (const [page, { width, height }] of pages.entries()) {
      const { pixels, templateMissing } = await reader.draw(page, greys)
      const line = `page ${page + 1} pixels: ${width} x ${height} ${checksum(pixels)}`
      assert.ok(expected.split('\n').some((fact) => fact.trimEnd() === line), `${name}: no «${line}»`)
      assert.equal(templateMissing, false, `${name} page ${page + 1}`)
      assert.ok(Array.isArray(words[page]), `${name} page ${page + 1}: its words were not read`)
      for (const word of words[page].join(' ').split(' ').filter(Boolean)) assert.ok(expected.includes(word), word)
    }
  }
})

test('the check of every sample is the native one, and a part the reader does not know is named with its page', needsBuild, () => {
  const reader = new Reader(module)
  for (const { name, bytes } of samples) {
    const expected = fs.readFileSync(path.join(facts, `${name}.txt`), 'utf8')
    reader.open(bytes)
    const { problem, part, page } = reader.check()
    const place = page === null ? ' in the note' : ` on page ${page}`
    const line = problem === null ? 'kept whole' : problem === 'unknownPart' ? `kept unknown part ${part}${place}` : `kept a part is not kept${place}`
    assert.ok(expected.split('\n').includes(line), `${name}: no «${line}»`)
  }
  reader.open(withUnknownPart(WITH_WORDS))
  assert.deepEqual(reader.check(), { problem: 'unknownPart', part: UNKNOWN_PART, page: 1 })
  assert.throws(() => new Reader(module).check(), failure('damaged'))
})

test('the sample of an unknown model differs from the Nomad note in the model alone (#928)', () => {
  const [nomad, unknown] = [sample(FROM_NOMAD).bytes, withUnknownModel()]
  assert.equal(unknown.length, nomad.length)
  const differ = nomad.reduce((count, byte, index) => count + (byte === unknown[index] ? 0 : 1), 0)
  assert.equal(differ, [...'N6'].filter((letter, index) => letter !== UNKNOWN_MODEL[index]).length)
  assert.ok(new TextDecoder().decode(unknown).includes(`<APPLY_EQUIPMENT:${UNKNOWN_MODEL}>`))
})

test('a note of a tablet model the reader does not know opens, names its model and takes no edit (#928)', needsBuild, async () => {
  const reader = new Reader(module)
  const { pages } = reader.open(withUnknownModel())
  assert.ok(pages.length > 0)
  assert.deepEqual(reader.check(), { problem: 'unknownModel', part: UNKNOWN_MODEL, page: null })
  await reader.draw(0, greys)
})

test('a note of an unknown model whose pages cannot be read fails as damaged and names its model (#928)', needsBuild, () => {
  const reader = new Reader(module)
  const failsWith = (check) => (error) => error.kind === 'damaged' && isDeepStrictEqual(error.check, check)
  assert.throws(() => reader.open(withUnreadablePages(withUnknownModel())), failsWith({ problem: 'unknownModel', part: UNKNOWN_MODEL, page: null }))
  assert.throws(() => reader.open(withUnreadablePages(sample(FROM_NOMAD).bytes.slice())), failsWith(null))
  // A note that opens afterwards is not named by the one refused before it.
  reader.open(withUnknownModel())
  assert.deepEqual(reader.check(), { problem: 'unknownModel', part: UNKNOWN_MODEL, page: null })
})

test('a template whose picture cannot be read is left out and named', needsBuild, async () => {
  const reader = new Reader(module)
  reader.open(sample('custom-template-tablet').bytes)
  const drawn = await reader.draw(0, () => Promise.reject(new Error('no picture')))
  assert.equal(drawn.templateMissing, true)
  assert.equal((await reader.draw(0, greys)).templateMissing, false)
})

test('Find gives each place with its box and its line', needsBuild, () => {
  const reader = new Reader(module)
  const { words, pages } = reader.open(sample(WITH_WORDS).bytes)
  const page = words.findIndex((lines) => lines.length > 0)
  const line = words[page][0]
  const [place] = reader.find(line.split(' ')[0].toLowerCase())
  assert.equal(place.page, page)
  assert.equal(place.line, line)
  const [x, y, width, height] = place.box
  assert.ok(x >= 0 && y >= 0 && x + width <= pages[page].width && y + height <= pages[page].height, `${place.box}`)
  assert.deepEqual(reader.find('no such words here'), [])
  assert.deepEqual(reader.find(''), [])
})

test('zoom follows the app\'s steps and stops at its ends', needsBuild, () => {
  const reader = new Reader(module)
  const { steps } = reader.open(sample('pages54-tablet').bytes)
  assert.equal(reader.zoom(0.8, true), 1)
  assert.equal(reader.zoom(0.8, false), 0.75)
  assert.equal(reader.zoom(steps.at(-1), true), steps.at(-1))
  assert.equal(reader.zoom(steps[0], false), steps[0])
})

test('a file that is no note, and a damaged one, fail with a name', needsBuild, () => {
  const reader = new Reader(module)
  assert.throws(() => reader.open(new TextEncoder().encode('not a note')), failure('unsupported'))
  assert.throws(() => reader.open(new Uint8Array()), failure('unsupported'))
  const { bytes } = sample('pages54-tablet')
  assert.throws(() => reader.open(bytes.slice(0, bytes.length / 2)), failure('damaged'))
})

test('a damaged copy never stops the reader', needsBuild, async () => {
  const reader = new Reader(module)
  for (const { name, bytes } of samples) {
    for (let copy = 1; copy <= COPIES; copy += 1) {
      const damaged = bytes.slice()
      // One word of the file in twelve places, where an address or a length may be.
      damaged.fill(0xff, Math.floor(bytes.length * copy / (COPIES + 1)), Math.floor(bytes.length * copy / (COPIES + 1)) + 4)
      const calls = async () => {
        const { pages } = reader.open(damaged)
        for (const page of pages.slice(0, 3).keys()) await reader.draw(page, greys)
      }
      await calls().catch((error) => assert.ok(['damaged', 'unsupported'].includes(error.kind), `${name}: ${error}`))
    }
  }
  assert.ok(reader.open(samples[0].bytes).pages.length > 0)
})

// Two copies of a note changed on both sides (#909): the core's comparison, and a page of one added to the other.
test('two copies name only the pages that differ, and Add as New Page changes no page that was there', needsBuild, async () => {
  const reader = new Reader(module)
  const { bytes } = sample('content')
  const { bytes: other } = sample(FROM_NOMAD)
  assert.deepEqual(reader.compare(bytes, bytes), [])
  const { pages } = reader.open(bytes)
  const { bytes: taken } = reader.takePage(bytes, bytes, 1, pages.length)
  assert.deepEqual(reader.compare(bytes, taken), [{ first: null, second: pages.length, kinds: ['onlySecond'] }])
  assert.deepEqual(reader.compare(taken, bytes), [{ first: pages.length, second: null, kinds: ['onlyFirst'] }])
  const { pages: now } = reader.open(taken)
  assert.equal(now.length, pages.length + 1)
  const drawn = async (note, page) => { reader.open(note); return checksum((await reader.draw(page, greys)).pixels) }
  assert.equal(await drawn(taken, pages.length), await drawn(bytes, 1))
  for (const page of pages.keys()) assert.equal(await drawn(taken, page), await drawn(bytes, page))
  // The page is a new page: the note it went into may take it once more.
  assert.ok(reader.takePage(taken, bytes, 1, 0).bytes)
  assert.deepEqual(reader.takePage(bytes, other, 0, 0), { refusal: 'pageSize' })
  assert.throws(() => reader.takePage(bytes, bytes, pages.length, 0), failure('damaged'))
  assert.throws(() => reader.compare(bytes, bytes.slice(0, 100)), failure('damaged'))
})

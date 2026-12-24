// Runs the WebAssembly build and the native build of note-facts over the sample notes and compares every
// line: pixels, elements, words, search and written bytes (#969). Node runs the file in V8, the engine of
// the browser it is for. It also reads custom templates' PNGs, as the page around the reader does, and
// keeps the native results in the folder FACTS for the extension's own check (#970).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { greyPixels } from './lib/png.mjs'

const ONE = path.join(import.meta.dirname, 'lib/wasm-run.mjs')

const usage = 'usage: node scripts/wasm-compare.mjs NATIVE WASM FACTS NOTES...'
const [native, wasmFile, factsFolder, ...folders] = process.argv.slice(2)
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

const size = fs.statSync(wasmFile).size
console.log(`wasm-check: the WebAssembly file is ${size} bytes, limit ${SIZE_LIMIT}`)
assert.ok(size <= SIZE_LIMIT, `the WebAssembly file is ${size} bytes, over the limit of ${SIZE_LIMIT}`)

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wasm-check.'))
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }))

function runNative(mode, note, last) {
  const run = spawnSync(native, [mode, note, last], {
    encoding: 'utf8', env: { ...process.env, TZ: 'UTC' }, maxBuffer: MOST_OUTPUT,
  })
  if (run.error) throw run.error
  return { code: run.status ?? run.signal, text: run.stdout }
}

// Each WebAssembly run is a Node process of its own: Node 22 can stop with a segmentation fault when
// one process starts many instances of the file one after another (seen in a cloud session, 2026-12-24,
// #891), which says nothing about the build. A run that stops shows as its signal.
async function runWasm(mode, note, last) {
  const out = path.join(work, 'wasm.txt')
  const folder = mode === 'damage' ? work : last
  const run = spawnSync(process.execPath, [ONE, wasmFile, mode, note, last, folder, out], {
    encoding: 'utf8', env: { ...process.env, TZ: 'UTC' }, maxBuffer: MOST_OUTPUT,
  })
  if (run.error) throw run.error
  const printed = run.stdout.trim()
  const answered = /^\d+$/.test(printed) ? Number(printed) : printed
  const code = run.status === 0 ? answered : run.signal ?? `${run.status}: ${run.stderr.slice(-400)}`
  return { code, text: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '' }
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

const notes = folders.flatMap((folder) =>
  fs.readdirSync(folder).filter((name) => name.endsWith('.note')).sort().map((name) => path.join(folder, name)))
let templates = 0
fs.mkdirSync(factsFolder, { recursive: true })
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
  fs.writeFileSync(path.join(factsFolder, `${name}.txt`), facts.text)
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
// The examples of one edit request's limits (#894): both builds give the verdict the file gives.
const contract = path.join(import.meta.dirname, '../../../registry/edit-requests.json')
const edits = runNative('edits', contract, '-')
same('the edit examples', edits, await runWasm('edits', contract, work))
const { examples, sides } = JSON.parse(fs.readFileSync(contract, 'utf8'))
const verdict = ({ name, refusedFor }) => `${name}: ${sides['ink-pages'].checks.includes(refusedFor) ? refusedFor : 'taken'}`
assert.deepEqual(edits.text.trimEnd().split('\n'), examples.map(verdict), 'the core\'s verdicts on the edit examples')
assert.ok(notes.length > 0 && templates > 0, 'no sample note, or none with a custom template, was compared')
console.log(`wasm-check: ${notes.length} notes give the same in both builds, ${templates} custom templates ` +
  `match their pictures, ${notes.length * DAMAGED_COPIES} damaged copies stop neither, and ${examples.length} edit ` +
  'examples have the verdicts of registry/edit-requests.json')

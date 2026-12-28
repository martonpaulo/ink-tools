// What the library keeps, in Node with no browser (#971): the backup limits of #890 at their real sizes,
// the search rule of NoteSearch and its speed over 5,000 notes, and the ZIP of Save Backups.
//   node --test extension/test/keep.test.mjs
// With INK_PAGES_EXTENSION, the search is also compared with the reader's Find on the sample with words.
// The time of a search is printed; INK_PAGES_PERF_TESTS=1 also holds it to its bound.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { LIMITS, toRemove } from '../backups.js'
import { Reader } from '../reader.js'
import { Index, fold } from '../search.js'
import { crc32, zip } from '../zip.js'
import { sample, SYNTHETIC, syntheticNotes, WITH_WORDS } from './samples.mjs'

const MB = 1024 * 1024
/** The bound of #971 on one search over 5,000 loaded notes, in ms. */
const SEARCH_BOUND = 100
const measured = process.env.INK_PAGES_PERF_TESTS === '1'
const extension = process.env.INK_PAGES_EXTENSION

/** Backups of `note`, one each `made` time, of `size` bytes; `id` says the note and the time. */
const backupsOf = (note, times, size = MB) => times.map((made) => ({ id: `${note}@${made}`, note, made, size }))
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, at) => from + at)

test('a backup an open history names never leaves, past ten of a note too', () => {
  // Twenty edits; the history can still undo the last six, back to the backup made at time 1.
  const backups = backupsOf('note', range(1, 20))
  const history = new Set(range(1, 6).map((made) => `note@${made}`))
  const leaving = toRemove(backups, history)
  assert.deepEqual([...leaving].sort(), range(7, 10).map((made) => `note@${made}`).sort())
  for (const id of history) assert.ok(!leaving.has(id), id)
  // Six undos, newest first, each find their state.
  const kept = backups.filter(({ id }) => !leaving.has(id))
  for (const made of range(1, 6).toReversed()) assert.ok(kept.some((one) => one.made === made), `undo to ${made}`)
})

test('two notes count their backups apart, whatever their names', () => {
  const backups = [...backupsOf('id-of-A/B', range(1, 10)), ...backupsOf('id-of-A_B', range(11, 20))]
  assert.equal(toRemove(backups).size, 0)
})

test('over 500 MB the oldest leave first, and each note keeps its newest', () => {
  assert.equal(LIMITS.total, 500 * MB)
  const big = 60 * MB
  const backups = [...backupsOf('A', range(1, 10), big), ...backupsOf('B', [11], big), ...backupsOf('C', [12], big)]
  const leaving = toRemove(backups)
  // 720 MB: the four oldest of A leave, 480 MB stay, the newest ones.
  assert.deepEqual([...leaving].sort(), ['A@1', 'A@2', 'A@3', 'A@4'])
  const each = [...backupsOf('A', [1], 200 * MB), ...backupsOf('B', [2], 200 * MB), ...backupsOf('C', [3], 200 * MB)]
  assert.equal(toRemove(each).size, 0, 'a note\'s only backup stays, over the total too')
})

test('the backup chosen for a revert stays through that revert', () => {
  // A note at its limit of ten; the revert backs up the current copy first, holding the chosen one.
  const backups = backupsOf('note', range(1, 11))
  assert.deepEqual([...toRemove(backups)], ['note@1'])
  assert.equal(toRemove(backups, new Set(['note@1'])).size, 0)
})

test('the search folds case, diacritics and width, and matches runs of words as Find does', () => {
  assert.equal(fold('Été ＡＢＣ'), 'ete abc')
  const index = new Index([{ id: 'one', name: 'One.note', pages: [['The planned trip', 'eeee eeee'], null, []] }])
  const total = (query) => index.find(query, Infinity).places.reduce((sum, { matches }) => sum + matches, 0)
  assert.equal(total('PLANNED'), 1)
  assert.equal(total('lanned trip'), 1)
  assert.equal(total('the plan'), 1)
  assert.equal(total('he   planned'), 1)
  assert.equal(total('pla trip'), 0, 'the first word of a run ends its word')
  assert.equal(total('the trip'), 0, 'a run is words in a row')
  assert.equal(total('eee'), 2, 'one match for each word, as NoteSearch counts')
  assert.equal(total(' '), 0)
  assert.deepEqual(index.find('trip'), { places: [{ note: 'one', name: 'One.note', page: 0, line: 'The planned trip', matches: 1 }], complete: true, notSearched: [], unread: ['one'] })
  assert.deepEqual(index.find('e', 1).complete, false)
  const nothing = new Index([{ id: 'none', name: 'None.note', pages: [[], []] }, { id: 'one', name: 'One.note', pages: [['a']] },
    { id: 'part', name: 'Part.note', pages: [[], null] }, { id: 'never', name: 'Never.note', pages: null }])
  // A note with no words is not searched; one with a page not read, or no words kept, is named as unread (#519).
  assert.deepEqual(nothing.find('a').notSearched, ['none'])
  assert.deepEqual(nothing.find('a').unread, ['part', 'never'])
  assert.deepEqual(nothing.find('a').places.map(({ note }) => note), ['one'])
})

test('the search finds what the reader\'s Find finds on the sample with words',
  { skip: !extension && 'no build: make extension' }, () => {
    const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
    const { words } = reader.open(sample(WITH_WORDS).bytes)
    const index = new Index([{ id: 'sample', name: WITH_WORDS, pages: words }])
    const queries = new Set(words.flat().flatMap((line) => {
      const split = line.split(' ')
      return [...split, ...split.map((word) => word.slice(0, 1)), ...split.slice(1).map((word, at) => `${split[at].slice(1)} ${word.slice(0, 2)}`)]
    }))
    assert.ok(queries.size > 5, `${queries.size} queries`)
    for (const query of queries) {
      const found = reader.find(query)
      const { places } = index.find(query, Infinity)
      assert.equal(places.reduce((sum, { matches }) => sum + matches, 0), found.length, query)
      assert.deepEqual([...new Set(places.map(({ page }) => page))], [...new Set(found.map(({ page }) => page))], query)
    }
  })

test('a search over 5,000 notes answers in under 0.1 s once loaded', () => {
  const notes = syntheticNotes(SYNTHETIC)
  const loading = performance.now()
  const index = new Index(notes)
  const loaded = performance.now() - loading
  for (const query of [SYNTHETIC.rare, 'zinpex dak', 'kallom', 'kal']) {
    const start = performance.now()
    const { places, complete } = index.find(query)
    const took = performance.now() - start
    console.log(`Node: «${query}» over ${SYNTHETIC.notes} notes: ${places.length}${complete ? '' : '+'} lines in ${took.toFixed(1)} ms; loaded in ${loaded.toFixed(0)} ms`)
    if (query === SYNTHETIC.rare) assert.deepEqual(places.map(({ note }) => note), SYNTHETIC.rareIn.map((note) => `synthetic-${note}`))
    if (measured) assert.ok(took < SEARCH_BOUND, `${query}: ${took} ms`)
  }
})

test('Save Backups writes a ZIP that another program reads back', { skip: !python() && 'no python3 on this computer' }, async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
  const entries = [
    { name: 'A_B (1a2b3c4d)/2026-12-23 10-00-00.note', bytes: new Uint8Array([1, 2, 3]), date: new Date(2026, 11, 23, 10) },
    { name: 'A_B (5e6f7a8b)/2026-12-23 10-00-00.note', bytes: new Uint8Array(70_000).fill(9), date: new Date(2026, 11, 23, 10) },
    { name: 'Été/2026-12-23 11-00-00.note', bytes: new Uint8Array(0), date: new Date(2026, 11, 23, 11) },
  ]
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-zip-'))
  try {
    const file = path.join(folder, 'backups.zip')
    fs.writeFileSync(file, Buffer.from(await (await zip(entries.map(({ bytes, ...entry }) => ({ ...entry, file: new Blob([bytes]) })))).arrayBuffer()))
    const read = spawnSync(python(), ['-I', '-c', `import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    print(json.dumps([[i.filename, list(z.read(i.filename)[:4]), i.file_size, i.date_time[:4]] for i in z.infolist()]))`, file], { encoding: 'utf8' })
    assert.equal(read.status, 0, read.stderr)
    assert.deepEqual(JSON.parse(read.stdout), entries.map(({ name, bytes, date }) =>
      [name, [...bytes.slice(0, 4)], bytes.length, [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours()]]))
  } finally {
    fs.rmSync(folder, { recursive: true })
  }
})

function python() {
  return spawnSync('python3', ['--version']).status === 0 ? 'python3' : null
}

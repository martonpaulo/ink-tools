// Every failure Ink Pages can give has one plain sentence with one action (#897). In Node, with no browser:
// each kind is read from the code that gives it, never from a list written here: the reader's `PageFailure`
// (Sources/page-reader/OpenNote.swift), the kinds the extension's own files throw, the lists the contract,
// the queue and the tablet's connection export, Supernote Cloud's kinds, and the refusals Import & Export answers
// (plugins/device-link). A kind with no row in `copy.js` fails here, and so does a sentence that holds a
// code, a file path or the name of an internal part.
//   node --test extension/test/failures.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { REFUSED, SIGNED_OUT, WAITS } from '../connection.js'
import { CONNECTIONS, COPY, FAILURES } from '../copy.js'
import { destinations } from '../destinations.js'
import { REFUSAL as CONTRACT_WORDS } from '../paired.js'
import { EDITING_OFF, INK_MOVED, INK_MOVED_KEPT, MISSING, PARTLY, REFUSED_BEFORE, STATE, UNKNOWN_BASE } from '../queue.js'
import { COPY_ONLY } from '../sync.js'

const EXTENSION = path.join(import.meta.dirname, '..')
const ROOT = path.join(EXTENSION, '../../..')
const read = (file) => fs.readFileSync(path.join(EXTENSION, file), 'utf8')
const readRoot = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8')
const all = (text, pattern) => [...text.matchAll(pattern)].map(([, kind]) => kind)
const unique = (kinds) => [...new Set(kinds)].sort()

/**
 * The kinds a file of the extension gives: `new …Error('kind')`, `{ kind: 'kind' }`, `failure('kind')`, and a
 * refusal's own name, `why: 'kind'`.
 */
const thrown = (file) => unique([
  ...all(read(file), /\bwhy: '([\w-]+)'/g),
  ...all(read(file), /new (?:TabletError|ConnectionError|ReaderError|SaveError)\('([\w-]+)'/g),
  ...all(read(file), /\bkind: '([\w-]+)'/g),
  ...all(read(file), /\bfail(?:ure|ed)\('([\w-]+)'\)/g),
])

/** The cases of the reader's own failure, as the page reader names them to the extension. */
const swiftCases = (() => {
  const source = readRoot('apps/ink-pages/Sources/page-reader/OpenNote.swift')
  const body = /enum PageFailure: String, Error \{([\s\S]*?)\n {4}init/.exec(source)?.[1]
  assert.ok(body, 'OpenNote.swift has no enum PageFailure')
  return all(body, /^\s*case (\w+)$/gm)
})()

/** What Import & Export answers the extension in `refusal`: its edit refusals, the browser route's and BrowserLink's. */
const pluginRefusals = (() => {
  const operations = readRoot('plugins/device-link/src/editor/operations.ts')
  const block = /export const REFUSAL = \{([\s\S]*?)\} as const/.exec(operations)?.[1]
  assert.ok(block, 'operations.ts has no REFUSAL')
  return unique([
    ...all(block, /: '([\w-]+)'/g),
    ...all(readRoot('plugins/device-link/src/receive/browser.ts'), /refusal: '([\w-]+)'/g),
    ...all(readRoot('plugins/device-link/native/src/com/relay/localsend/BrowserLink.java'), /\\"refusal\\":\\"([\w-]+)\\"/g),
  ])
})()

/** The HTTP statuses `tablet.js` names as kinds: each value of its maps of refusals. */
const statusKinds = all(read('tablet.js'), /\b\d{3}: '([\w-]+)'/g)

const FACTS = { name: 'Sample', place: 'the tablet', page: 13, other: 'Other' }
const sentence = (row) => (typeof row === 'function' ? row(FACTS) : row)
const missing = (kinds, has) => kinds.filter((kind) => !has(kind))

test('the code gives failures from every part, so the lists below are read and not empty', () => {
  assert.ok(swiftCases.includes('damaged'), swiftCases.join(', '))
  assert.ok(thrown('worker.js').includes('unreadable'))
  assert.ok(thrown('tablet.js').includes('bad-address'))
  assert.ok(thrown('library.js').includes('waiting'))
  assert.ok(pluginRefusals.includes('pen-down'), pluginRefusals.join(', '))
  assert.ok(statusKinds.includes('locked'))
})

test('every failure of opening a note has its row: the reader, its worker and the page', () => {
  const kinds = unique([...swiftCases, ...thrown('reader.js'), ...thrown('worker.js'), ...thrown('note-worker.js'), ...thrown('page.js')])
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.open, kind)), [])
})

test('every failure of drawing a page has its row: the reader and its worker', () => {
  const kinds = unique([...swiftCases, ...thrown('reader.js'), ...thrown('note-worker.js')])
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.page, kind)), [])
})

/** The causes the reader names for a page whose elements cannot be selected (`Unselectable` of OpenNote.swift). */
const unselectableCauses = (() => {
  const source = readRoot('apps/ink-pages/Sources/page-reader/OpenNote.swift')
  const body = /struct Unselectable: Encodable \{([\s\S]*?)\n {4}\}/.exec(source)?.[1]
  assert.ok(body, 'OpenNote.swift has no struct Unselectable')
  return all(body, /static let \w+ = "(\w+)"/g)
})()

test('every reason a page cannot be selected has its row: the reader\'s causes, its failures and its worker (#459)', () => {
  assert.ok(unselectableCauses.includes('unreadableRecord'), unselectableCauses.join(', '))
  const kinds = unique([...unselectableCauses, ...swiftCases, ...thrown('reader.js'), ...thrown('note-worker.js')])
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.select, kind)), [])
})

test('every failure of Download a Copy has its sentence: the reader\'s copy that fails its check, and one that stops', () => {
  assert.ok(Object.hasOwn(FAILURES.copy, 'damaged') && Object.hasOwn(FAILURES.copy, 'stopped'))
  const rows = Object.values(FAILURES.copy).map(sentence)
  for (const kind of unique([...swiftCases, ...thrown('reader.js'), ...thrown('note-worker.js'), undefined])) {
    assert.ok(rows.includes(COPY.copyFailure(kind, FACTS.name)), String(kind))
  }
})

test('every failure of Join with Another Note has its row, and each refusal of the core its sentence (#338)', () => {
  const kinds = unique([...swiftCases, ...thrown('reader.js'), ...thrown('worker.js'), ...thrown('note-worker.js')])
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.join, kind)), [])
  const source = readRoot('apps/ink-pages/NoteFormat/Sources/NoteFormat/NoteWriterTransfer.swift')
  const body = /enum PageTransferRefusal: [^{]*\{([\s\S]*?)\n\}/.exec(source)?.[1]
  assert.ok(body, 'NoteWriterTransfer.swift has no enum PageTransferRefusal')
  const refusals = all(body, /^\s*case (\w+)$/gm)
  assert.ok(refusals.includes('pageSize'), refusals.join(', '))
  assert.deepEqual(unique(Object.keys(COPY.joinRefusals)), unique(refusals))
  for (const refusal of refusals) assert.match(COPY.joinRefused(refusal, 'A.note', 'B.note'), /Nothing was downloaded/)
})

test('every reason Export Notes leaves a note or its file out has its row (#914)', () => {
  const kinds = unique([...swiftCases, ...thrown('reader.js'), ...thrown('worker.js'), ...thrown('note-worker.js'), ...thrown('export-notes.js'), ...thrown('zip.js'), 'gone'])
  assert.ok(kinds.includes('noPage') && kinds.includes('zipFull'), kinds.join(', '))
  // The person asked for a canceled export, so it says nothing.
  assert.deepEqual(missing(kinds, (kind) => kind === 'canceled' || Object.hasOwn(FAILURES.notes, kind)), [])
})

test('every reason a version is not brought back has its row (#515)', () => {
  const kinds = unique([...thrown('versions.js'), ...thrown('save.js'), 'gone', 'changed', 'damaged'])
  assert.ok(kinds.includes('waiting') && kinds.includes('unknown'), kinds.join(', '))
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.versions, kind)), [])
})

test('every reason a page is not turned has its row, and each refusal of the core its reason under the entry (#341)', () => {
  const blocked = all(read('turning.js'), /return '([\w-]+)'/g)
  const kinds = unique([...blocked, ...thrown('turning.js'), ...thrown('save.js'), 'gone'])
  assert.ok(kinds.includes('computer') && kinds.includes('changed') && kinds.includes('unknown'), kinds.join(', '))
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.turn, kind)), [])
  // The reader's own failures, a turned note that fails its check among them, are one sentence.
  for (const kind of swiftCases) assert.equal(COPY.turnFailure(kind, { name: 'A.note', route: 'tablet' }), FAILURES.turn.stopped({ name: 'A.note' }))
  const source = readRoot('apps/ink-pages/NoteFormat/Sources/NoteFormat/NoteWriterTurn.swift')
  const body = /enum PageTurnRefusal: [^{]*\{([\s\S]*?)\n\}/.exec(source)?.[1]
  assert.ok(body, 'NoteWriterTurn.swift has no enum PageTurnRefusal')
  const refusals = all(body, /^\s*case (\w+)$/gm)
  assert.ok(refusals.includes('hidesContent'), refusals.join(', '))
  // Ink that would leave the page is selected and named in the bar instead; a note the reader never writes says why it is Read-Only.
  assert.deepEqual(unique(Object.keys(COPY.turnRefusals)), unique(refusals.filter((refusal) => refusal !== 'hidesContent')))
  assert.match(readRoot('apps/ink-pages/Sources/page-reader/OpenNote+Turning.swift'), /readOnlyTurn = "readOnly"/)
  assert.match(read('turning.js'), /READ_ONLY = 'readOnly'/)
  assert.match(read('turning.js'), /HIDES = 'hidesContent'/)
})

test('every reason pages with a background are not added has its row, and each refusal of the reader its reason under the entry (#340)', () => {
  const blocked = all(read('turning.js'), /return '([\w-]+)'/g)
  const kinds = unique([...blocked, ...thrown('turning.js'), ...thrown('backgrounds.js'), ...thrown('save.js'), 'gone'])
  assert.ok(kinds.includes('computer') && kinds.includes('waiting') && kinds.includes('unknown'), kinds.join(', '))
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.backgrounds, kind)), [])
  // The reader's own failures, a note with the new pages that fails its check among them, are one sentence.
  for (const kind of swiftCases) assert.equal(COPY.backgroundsFailure(kind, { name: 'A.note', route: 'tablet' }), FAILURES.backgrounds.stopped({ name: 'A.note' }))
  // What backgroundRefusal names beside readOnly: each case of PageTransferRefusal that NoteWriter.backgroundRefusal gives.
  const transfer = readRoot('apps/ink-pages/NoteFormat/Sources/NoteFormat/NoteWriterTransfer.swift')
  const cases = all(/enum PageTransferRefusal[^{]*\{([\s\S]*?)\n\}/.exec(transfer)?.[1] ?? '', /^\s*case (\w+)$/gm)
  assert.ok(cases.includes('unmeasured'), cases.join(', '))
  const source = readRoot('apps/ink-pages/NoteFormat/Sources/NoteFormat/NoteWriterBackground.swift')
  const body = /func backgroundRefusal\([\s\S]*?\n    \}/.exec(source)?.[0]
  assert.ok(body, 'NoteWriterBackground.swift has no backgroundRefusal')
  assert.deepEqual(unique(Object.keys(COPY.backgroundRefusals)), unique(cases.filter((one) => new RegExp(`\\.${one}\\b`).test(body))))
  assert.match(readRoot('apps/ink-pages/Sources/page-reader/OpenNote+Backgrounds.swift'), /readOnlyBackground = "readOnly"/)
  assert.match(read('backgrounds.js'), /READ_ONLY = 'readOnly'/)
})

test('every reason the two copies of a note are not compared or settled has its row (#909)', () => {
  const kinds = unique([...swiftCases, ...thrown('compare.js'), ...thrown('save.js'), ...thrown('worker.js'), ...thrown('note-worker.js'), 'gone', 'sending', ...all(read('library.js'), /return '(waiting|doubt|sending)'/g)])
  assert.ok(kinds.includes('doubt') && kinds.includes('waiting') && kinds.includes('cannot') && kinds.includes('unwritten') && kinds.includes('unknown'), kinds.join(', '))
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.compare, kind)), [])
})

test('every failure of the library and its storage has its row', () => {
  assert.deepEqual(missing(thrown('library.js'), (kind) => Object.hasOwn(FAILURES.library, kind)), [])
})

test('every kind the contract names for all connections has a row of its own, with no connection named', () => {
  const kinds = unique([SIGNED_OUT, REFUSED.gone, ...thrown('connection.js'), ...all(read('paired.js'), /new ConnectionError\('([\w-]+)'/g)])
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.connection, kind)), [])
})

test('every failure of the tablet over Wi-Fi has its row: its protocol, its connection and Import & Export\'s answers', () => {
  const contract = new Set(Object.keys(CONTRACT_WORDS))
  const kinds = unique([...thrown('tablet.js'), ...thrown('paired.js'), ...statusKinds, ...pluginRefusals.filter((kind) => !contract.has(kind))])
  const own = CONNECTIONS.tablet.failures
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(own, kind) || Object.hasOwn(FAILURES.connection, kind)), [])
})

test('every failure of Supernote Cloud has its row: signing in, each request, and the edit it refuses (#363)', () => {
  const kinds = thrown('cloud.js')
  assert.ok(kinds.includes('site-refused') && kinds.includes('read-only'), kinds.join(', '))
  const own = CONNECTIONS.cloud.failures
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(own, kind) || Object.hasOwn(FAILURES.connection, kind)), [])
  assert.equal(COPY.editFailure({ reason: REFUSED.invalid, why: 'read-only' }, { ...FACTS, route: 'cloud' }), own['read-only'])
})

test('every reason the queue keeps for an edit that was not sent has its row', () => {
  const kinds = unique([...Object.values(REFUSED), ...Object.values(MISSING), REFUSED_BEFORE, PARTLY, INK_MOVED, INK_MOVED_KEPT, UNKNOWN_BASE, EDITING_OFF, STATE.unknown, SIGNED_OUT, COPY_ONLY,
    ...Object.values(WAITS), ...thrown('queue.js'), ...thrown('save.js')])
  assert.deepEqual(missing(kinds, (kind) => Object.hasOwn(FAILURES.edit, kind)), [])
})

test('every connection says its own name in a failure, never another connection\'s', () => {
  const other = { route: 'elsewhere', place: 'the other place' }
  CONNECTIONS[other.route] = { place: other.place }
  try {
    for (const kind of Object.keys(FAILURES.connection)) {
      const said = COPY.connectionFailure(kind, other.route)
      assert.doesNotMatch(said, /tablet/i, `${kind}: ${said}`)
      assert.match(said, /the other place/i, `${kind}: ${said}`)
    }
    for (const reason of Object.keys(FAILURES.edit)) {
      assert.doesNotMatch(COPY.editFailure({ reason }, { ...FACTS, route: other.route }), /tablet/i, reason)
    }
    assert.doesNotMatch(COPY.connectionFailure('some-new-kind', other.route), /tablet/i)
  } finally {
    delete CONNECTIONS[other.route]
  }
  for (const route of Object.keys(destinations)) assert.ok(CONNECTIONS[route].signIn, `${route} says how to sign in again`)
})

test('a refusal Import & Export names is said in the tablet\'s words, and one it does not name in the contract\'s', () => {
  const edit = { ...FACTS, route: 'tablet' }
  assert.equal(COPY.editFailure({ reason: REFUSED.invalid, why: 'pen-down' }, edit), CONNECTIONS.tablet.failures['pen-down'])
  assert.equal(COPY.editFailure({ reason: REFUSED.invalid, why: 'no-such-refusal' }, edit), FAILURES.edit.invalid(FACTS))
  assert.equal(COPY.editFailure({ reason: SIGNED_OUT }, edit), CONNECTIONS.tablet.failures.signedOut)
  // The edit that waits for an open note says so (#878), and not that another note is open.
  assert.ok(pluginRefusals.includes(WAITS.noNote), 'Import & Export gives the name the extension waits on')
  const waits = COPY.editFailure({ reason: WAITS.noNote }, edit)
  assert.equal(waits, CONNECTIONS.tablet.failures[WAITS.noNote])
  assert.notEqual(waits, CONNECTIONS.tablet.failures['not-open'])
})

test('the page an edit that stopped left on the tablet is named, with the step that removes it', () => {
  const said = COPY.editFailure({ reason: 'pageLeft' }, { name: 'Sample', route: 'tablet', page: 13 })
  assert.match(said, /“Sample”/)
  assert.match(said, /\bpage 13\b/)
  assert.match(said, /\bdelete\b/i)
  assert.match(said, /on the tablet/)
})

/** Every sentence of the table, with where it is. */
function everySentence() {
  const found = []
  for (const [group, rows] of Object.entries(FAILURES)) {
    for (const [kind, row] of Object.entries(rows)) found.push([`${group}.${kind}`, sentence(row)])
  }
  for (const [route, words] of Object.entries(CONNECTIONS)) {
    for (const [kind, row] of Object.entries(words.failures ?? {})) found.push([`${route}.${kind}`, sentence(row)])
  }
  return found
}

/** What no sentence holds: a code, a file path, a status number, or the name of a part inside Ink Pages. */
const FORBIDDEN = [
  ['a code with hyphens', /\b[a-z]+(?:-[a-z]+)+\b/],
  ['a code in camel case', /\b[a-z]+[A-Z]\w*\b/],
  ['a code with underscores', /\b\w+_\w+\b/],
  ['a status number', /(?<![\d.])(?:4\d\d|50\d)(?![\d.])/],
  ['a file path', /\w\/\w|\.(?:js|mjs|ts|swift|java|json|wasm)\b/],
  ['an internal part', /\b(?:reader|worker|queue|ledger|helper|database|IndexedDB|WebAssembly|wasm|Device Link|BrowserLink|contract|route|kind|hash|null|undefined|NoteFormat|InkPagesKit|HTTP|JSON)\b/i],
]

test('no sentence holds a code, a file path or the name of an internal part', () => {
  const codes = new Set([...Object.keys(FAILURES).flatMap((group) => Object.keys(FAILURES[group])), ...pluginRefusals])
  const problems = []
  for (const [where, said] of everySentence()) {
    if (typeof said !== 'string' || !said.trim().endsWith('.')) problems.push(`${where}: not a sentence: ${said}`)
    for (const [what, pattern] of FORBIDDEN) if (pattern.test(said)) problems.push(`${where} holds ${what}: ${said}`)
    for (const code of codes) if (/[-A-Z]/.test(code) && said.includes(code)) problems.push(`${where} holds the code ${code}: ${said}`)
  }
  assert.deepEqual(problems, [])
})

test('a note of a tablet model the reader does not know names the model, and can be read but not edited (#928)', () => {
  const said = COPY.readOnly({ problem: 'unknownModel', part: 'N9', page: null })
  assert.match(said, /^The note was made on a tablet model that Ink Pages does not know, N9, so Ink Pages never writes this note\./)
  assert.match(said, /You can still read it/)
  const unnamed = COPY.readOnly({ problem: 'unknownModel', part: null, page: null })
  assert.match(unnamed, /does not know, so Ink Pages never writes/)
  assert.match(COPY.checked({ problem: 'unknownModel', part: 'N9', page: null }), /^Check Note: the note was made on a tablet model/)
})

test('a note of an unknown model that cannot be read names its model, not only that it is damaged (#928)', () => {
  assert.equal(COPY.failure('damaged', 'Sample.note', { problem: 'unknownModel', part: 'N9', page: null }),
    '“Sample.note” cannot be opened. The note was made on a tablet model that Ink Pages does not know, N9. The file was not changed. Open it on the tablet.')
  assert.match(COPY.failure('damaged', 'Sample.note', { problem: 'unknownModel', part: null, page: null }), /does not know\. The file was not changed\./)
  assert.equal(COPY.failure('damaged', 'Sample.note'), COPY.failure('damaged', 'Sample.note', null))
  assert.match(COPY.failure('damaged', 'Sample.note'), /is damaged and cannot be opened/)
})

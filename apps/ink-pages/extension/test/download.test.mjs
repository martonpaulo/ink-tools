// Download a Copy (#887): a copy of the open note with its waiting edits written in by the reader's `copy`,
// which the core's writer makes, proves and reads back. First the reader in Node, on the sample notes; then
// the page in a real, headless Brave, which names an edit the writer cannot make before the download, and
// leaves the note's file, its kept copy and the queue as they were.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/download.test.mjs
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { drive } from './driver.mjs'
import { sample, WITH_WORDS, withUnknownPart } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** The public Manta sample whose ink strokes the writer can delete (ElementChangeTests), and two of its strokes. */
const INK = 'erase-n5-20260016-all-mechanisms'
const [DELETED, MOVED] = [12, 9]
/** A sample whose first page holds a picture and a text box, which the writer does not delete. */
const PARTS = 'content'
const shift = (dx, dy) => [1, 0, 0, 1, dx, dy]
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')

/** The targets of elements `numbers` of page 0 of `name`, and its bytes. */
function targetsOf(name, ...numbers) {
  const { bytes } = sample(name)
  reader.open(bytes)
  return { bytes, targets: numbers.map((number) => reader.target(0, [number])) }
}

test('a deletion waiting is in the copy: the copy opens, passes the check, and the element is gone', needsBuild, () => {
  const { bytes, targets: [deleted, kept] } = targetsOf(INK, DELETED, MOVED)
  const { bytes: copied, refused } = reader.copy([{ target: deleted, effect: 'removed' }])
  assert.deepEqual(refused, [])
  assert.notEqual(sha256(copied), sha256(bytes))
  reader.open(copied)
  assert.deepEqual(reader.check(), { problem: null, part: null, page: null })
  assert.deepEqual(reader.aim(deleted), { missing: 'element' })
  assert.deepEqual(reader.aim(kept), { page: 0, elements: [MOVED] })
})

/** The synthetic note of another model than the Manta (NomadWriterTests), and the note with a landscape page. */
const [NOMAD, LANDSCAPE] = ['nomad', 'landscape-tablet']
const deletion = (nums) => ({ path: '/Note/Tests/Sample.note', ops: [{ op: 'deleteElements', page: 0, nums }] })

test('a note of another model is written only into a copy, which holds the deletion, and never over the note (#923)', needsBuild, () => {
  const { targets: [deleted, kept] } = targetsOf(NOMAD, 1, 2)
  assert.equal(reader.copyOnly(), true)
  assert.equal(reader.written(deleted, deletion([1])).length, 0, 'no whole note to put over it')
  const { bytes: copied, refused } = reader.copy([{ target: deleted, effect: 'removed' }])
  assert.deepEqual(refused, [])
  reader.open(copied)
  assert.deepEqual(reader.check(), { problem: null, part: null, page: null })
  assert.deepEqual(reader.aim(deleted), { missing: 'element' })
  assert.deepEqual(reader.aim(kept), { page: 0, elements: [2] })
  for (const name of [INK, LANDSCAPE, PARTS]) {
    reader.open(sample(name).bytes)
    assert.equal(reader.copyOnly(), false, name)
  }
})

test('a deletion on a landscape page is in the copy and in the note written over it (#923)', needsBuild, () => {
  const { bytes } = sample(LANDSCAPE)
  const { pages } = reader.open(bytes)
  assert.ok(pages[0].width > pages[0].height)
  const target = reader.target(0, [11])
  const { bytes: copied, refused } = reader.copy([{ target, effect: 'removed' }])
  assert.deepEqual(refused, [])
  reader.open(bytes)
  assert.deepEqual([...reader.written(target, deletion([11]))], [...copied])
  reader.open(copied)
  assert.deepEqual(reader.aim(target), { missing: 'element' })
  assert.equal(reader.elements(0).length, 10)
})

test('an edit the writer cannot make is named with its page, and the copy holds the others', needsBuild, () => {
  const { bytes, targets: [deleted, moved] } = targetsOf(INK, DELETED, MOVED)
  const edits = [
    { target: moved, effect: shift(30, 40) },
    { target: deleted, effect: 'removed' },
    { target: null, effect: null },
    { target: moved, effect: null },
  ]
  const { bytes: copied, refused } = reader.copy(edits)
  assert.deepEqual(refused, [
    { edit: 0, page: 0, kind: 'move' }, { edit: 2, page: null, kind: 'change' }, { edit: 3, page: 0, kind: 'change' },
  ])
  reader.open(copied)
  assert.deepEqual(reader.aim(deleted), { missing: 'element' })
  assert.deepEqual(reader.aim(moved), { page: 0, elements: [MOVED] }, 'the move is not in the copy')
  reader.open(bytes)
  assert.deepEqual(reader.copy([{ target: moved, effect: shift(1, 0) }]).bytes, bytes, 'with nothing written, the note itself')
})

test('a deletion the writer refuses, of a picture or a text box, is named, and the copy is the note', needsBuild, () => {
  const { bytes, targets } = targetsOf(PARTS, 1, 2)
  const { bytes: copied, refused } = reader.copy(targets.map((target) => ({ target, effect: 'removed' })))
  assert.deepEqual(refused, [{ edit: 0, page: 0, kind: 'delete' }, { edit: 1, page: 0, kind: 'delete' }])
  assert.deepEqual(copied, bytes)
})

test('an edit of an element no longer there is named as missing', needsBuild, () => {
  const { targets: [deleted] } = targetsOf(INK, DELETED)
  const { refused } = reader.copy([{ target: deleted, effect: 'removed' }, { target: deleted, effect: 'removed' }])
  assert.deepEqual(refused, [{ edit: 1, page: null, kind: 'missing' }])
})

test('a note the reader cannot write again gets no edit written, and its copy is its own bytes', needsBuild, () => {
  const bytes = withUnknownPart(WITH_WORDS)
  reader.open(bytes)
  const target = reader.target(0, [])
  const { bytes: copied, refused } = reader.copy([{ target, effect: 'removed' }])
  assert.deepEqual(refused, [{ edit: 0, page: 0, kind: 'readOnly' }])
  assert.deepEqual(copied, bytes)
})

test('every kind of edit not written has its words, with its page from 1', () => {
  for (const kind of ['move', 'delete', 'change', 'missing', 'readOnly']) {
    assert.match(COPY.unwritten({ kind, page: 2 }), /\S/, kind)
  }
  assert.match(COPY.unwritten({ kind: 'move', page: 2 }), /\bpage 3\b/)
  assert.doesNotMatch(COPY.unwritten({ kind: 'change', page: null }), /\bpage \d/)
  assert.equal(COPY.copyName('Plans.note'), 'Plans copy.note')
  assert.notEqual(COPY.copyName('Plans.note'), 'Plans.note', 'an edited note downloads under a new name (#683)')
})

// MARK: The page, in Brave

let folder, page

before(async () => {
  if (inBrave.skip) return
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-download-'))
  page = await drive(extension)
})
after(async () => {
  await page?.brave.finish()
  if (folder) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
})

/** Runs `body` in the page with the extension's modules at hand. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue] = await Promise.all(['library', 'queue'].map((name) => import(\`./\${name}.js\`)))
  // Editing is on here: editing.test.mjs tests the notice before it (#927).
  await (await import('./editing.js')).turnOnEditing()
  ${body}
})()`)

/** Opens a copy of sample `name` as `as`, waits until the library keeps it, and resolves its id and file. */
async function openKept(name, as) {
  const file = path.join(folder, as)
  fs.copyFileSync(sample(name).file, file)
  await page.choose(file)
  await page.until(`document.getElementById('name').textContent === ${JSON.stringify(as)}`)
  // The page knows the kept note's id before it lists it on the first screen.
  await page.until(`[...document.querySelectorAll('#kept .name')].some(({ textContent }) => textContent === ${JSON.stringify(as)})`)
  const id = await inPage(`return (await library.listNotes()).find(({ name }) => name === ${JSON.stringify(as)}).id`)
  return { id, file }
}

/** Every link the page clicks is kept, with its file's bytes, instead of downloaded. */
const catchDownloads = () => page.evaluate(`(() => {
  globalThis.downloads = []
  HTMLAnchorElement.prototype.click = function () {
    const { href, download } = this
    globalThis.downloads.push(fetch(href).then((answer) => answer.arrayBuffer()).then((bytes) => ({ download, bytes: [...new Uint8Array(bytes)] })))
  }
})()`)
const downloads = () => page.evaluate('Promise.all(globalThis.downloads)')

/** What must not change: the kept copy's hash, the queue and the space, as the page reads them. */
const state = (id) => inPage(`
  const { copy } = await library.noteOf(${JSON.stringify(id)})
  const bytes = new Uint8Array(await copy.arrayBuffer())
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return { hash, edits: await queue.waitingEdits(), space: await library.space().then(({ notes, backups, edits }) => ({ notes, backups, edits })) }`)

const click = (id) => page.evaluate(`document.getElementById('${id}').click()`)

test('Download a Copy names the edit it cannot write, Cancel downloads nothing, and the copy holds the deletion', inBrave, async () => {
  const { id, file } = await openKept(INK, 'Waiting.note')
  const original = sha256(fs.readFileSync(file))
  const { targets: [deleted, moved] } = targetsOf(INK, DELETED, MOVED)
  // A note of this computer has no connection, so its edits wait.
  await inPage(`
    await queue.saveEdit({ note: ${JSON.stringify(id)}, base: 'base', target: ${JSON.stringify(deleted)}, effect: 'removed', change: { kind: 'delete' } })
    await queue.saveEdit({ note: ${JSON.stringify(id)}, base: 'base', target: ${JSON.stringify(moved)}, effect: ${JSON.stringify(shift(30, 40))}, change: { kind: 'move' } })`)
  const kept = await state(id)
  assert.equal(kept.edits.length, 2)
  await catchDownloads()

  await click('download')
  await page.until("document.getElementById('unwritten').open")
  assert.equal(await page.evaluate("document.getElementById('unwritten-title').textContent"), COPY.unwrittenTitle('Waiting.note', 1))
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#unwritten-list li')].map(({ textContent }) => textContent)"),
    [COPY.unwritten({ kind: 'move', page: 0 })])
  assert.equal(await page.evaluate('document.activeElement.value'), 'cancel', 'Cancel is the default')
  await page.evaluate("document.querySelector('#unwritten button[value=cancel]').click()")
  await page.until("!document.getElementById('unwritten').open")
  assert.deepEqual(await downloads(), [], 'Cancel downloads nothing')

  // The button takes a click again once the first one ended.
  await page.until("!document.getElementById('download').hasAttribute('aria-disabled')")
  await click('download')
  await page.until("document.getElementById('unwritten').open")
  await page.evaluate("document.querySelector('#unwritten button[value=download]').click()")
  await page.until('globalThis.downloads.length === 1')
  const [{ download, bytes }] = await downloads()
  assert.equal(download, 'Waiting copy.note')
  reader.open(new Uint8Array(bytes))
  assert.equal(reader.check().problem, null)
  assert.deepEqual(reader.aim(deleted), { missing: 'element' }, 'the deletion waiting is in the copy')
  assert.deepEqual(reader.aim(moved), { page: 0, elements: [MOVED] })

  // The file, the kept copy and the queue are byte for byte as they were.
  assert.equal(sha256(fs.readFileSync(file)), original)
  assert.deepEqual(await state(id), kept)

  // A note of this computer (#683): the move is in no downloaded file, so the note is not downloaded yet.
  const notDownloaded = () => inPage(`return (await library.listNotes()).find(({ id }) => id === ${JSON.stringify(id)}).notDownloaded`)
  const word = (download) => JSON.stringify(COPY.sync({ is: download ? 'synced' : 'waiting', count: 1, download: true }))
  assert.equal(await notDownloaded(), true)
  // Once the move is taken back, a copy holds every edit: Downloaded, on the line and in the library.
  await inPage(`await queue.drop(${JSON.stringify(kept.edits.find(({ effect }) => Array.isArray(effect)).key)})`)
  await page.until("!document.getElementById('download').hasAttribute('aria-disabled')")
  await click('download')
  await page.until('globalThis.downloads.length === 2')
  assert.equal(await page.evaluate("document.getElementById('unwritten').open"), false)
  await page.until(`document.getElementById('sync-word').textContent === ${word(true)}`)
  assert.equal(await notDownloaded(), false)
  // Brave keeps it: the page opened again reads the same.
  await page.reload("document.body.dataset.view === 'reading'")
  await page.until(`document.getElementById('sync-word').textContent === ${word(true)}`)
  assert.equal(await notDownloaded(), false)
  // A new edit is in no file yet.
  await inPage(`await queue.saveEdit({ note: ${JSON.stringify(id)}, base: 'base', target: ${JSON.stringify(moved)}, effect: 'removed', change: { kind: 'delete' } })`)
  assert.equal(await notDownloaded(), true)
})

test('a note with no edit waiting downloads at once, its own bytes', inBrave, async () => {
  await openKept(WITH_WORDS, 'Nothing waiting.note')
  await catchDownloads()
  await click('download')
  await page.until('globalThis.downloads.length === 1')
  assert.equal(await page.evaluate("document.getElementById('unwritten').open"), false)
  const [{ download, bytes }] = await downloads()
  assert.equal(download, 'Nothing waiting copy.note')
  assert.equal(sha256(new Uint8Array(bytes)), sha256(sample(WITH_WORDS).bytes))
})

test('a copy that fails is never downloaded, and the bar says so in one sentence', inBrave, async () => {
  // Another sample: the library knows a note by its bytes, so the same bytes would be the note above.
  await openKept('pages54-tablet', 'Fails.note')
  await catchDownloads()
  // The reader's answer to `copy` is a failure, as a copy that does not pass its check gives.
  await page.evaluate(`(() => {
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (message, ...rest) {
      if (message?.call !== 'copy') return post.call(this, message, ...rest)
      setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: { id: message.id, failure: 'damaged' } })))
    }
  })()`)
  await click('download')
  await page.until("document.getElementById('bar-notice').textContent")
  assert.equal(await page.evaluate("document.getElementById('bar-notice').textContent"), COPY.copyFailure('damaged', 'Fails.note'))
  assert.deepEqual(await downloads(), [])
})

// Export Notes (#914): several kept notes in one ZIP, in Node for the names of its files and in a real, headless Brave
// for the rest: the notes chosen as note files, PDFs and text, a note that fails beside others that do not, only what
// changed since the last export, Cancel, and 100 notes with the renderer's memory measured.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/export-notes.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before, beforeEach } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY, FAILURES } from '../copy.js'
import { fileNameOf, FORMS } from '../export-notes.js'
import { catchDownloads, clearData, downloadsOf, drive } from './driver.mjs'
import { sample, WITH_WORDS, withUnknownModel, withUnreadablePages } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 300_000 }
/** A sample with ink and no typed text, and two strokes of its first page the shared writer can delete (download.test.mjs). */
const INK = 'erase-n5-20260016-all-mechanisms'
/** The notes of the long export, and the most the renderer may grow while it makes a PDF of each, in bytes. */
const MANY = 100
const MOST_GROWTH = 400 * 2 ** 20

test('a name no file system refuses stays, and one that some system refuses is changed', () => {
  const taken = new Set()
  assert.deepEqual(fileNameOf('Plan 2027.note', FORMS.note, taken), { file: 'Plan 2027.note', renamed: false })
  assert.deepEqual(fileNameOf('plan 2027.NOTE', FORMS.pdf, taken), { file: 'plan 2027.pdf', renamed: false })
  for (const [name, file] of [
    ['A/B: C?.note', 'A_B_ C_.note'], ['.hidden.note', '_hidden.note'], ['Ends in a dot. .note', 'Ends in a dot.note'],
    ['CON.note', 'CON_.note'], ['lpt1.draft.note', 'lpt1_.draft.note'], ['Console.note', 'Console.note'], ['.note', '_.note'],
    ['PLAN 2027.note', 'PLAN 2027 (2).note'], ['A?B: C*.note', 'A_B_ C_ (2).note'], [`${'é'.repeat(120)}.note`, `${'é'.repeat(96)}.note`],
  ]) assert.deepEqual(fileNameOf(name, FORMS.note, taken), { file, renamed: name !== file }, name)
})

test('every reason a note is not in the file has its sentence, and an unknown one gets that of a stop', () => {
  for (const [kind, row] of Object.entries(FAILURES.notes)) assert.equal(COPY.notesFailure(kind, 'Sample.note'), row({ name: 'Sample.note' }))
  assert.equal(COPY.notesFailure('nothing known', 'Sample.note'), FAILURES.notes.stopped({ name: 'Sample.note' }))
})

let page

before(async () => {
  if (inBrave.skip) return
  page = await drive(extension)
})
after(() => page?.brave.finish())
beforeEach(async () => {
  if (!page) return
  await clearData(page, 'all')
  await page.reload()
})

/** Keeps each of `notes`, `{ name, bytes, hash, words }`, the first one opened last, and shows the library. */
async function keep(notes) {
  const now = Date.now()
  for (const [at, { name, bytes, hash }] of notes.entries()) {
    await page.evaluate(`(async () => {
      const library = await import('./library.js')
      const bytes = Uint8Array.from(atob('${Buffer.from(bytes).toString('base64')}'), (one) => one.charCodeAt(0))
      await library.keepNote({ name: ${JSON.stringify(name)}, copy: new Blob([bytes]), hash: '${hash ?? name}', words: [[]] }, ${now} - ${at})
    })()`)
  }
  await page.reload(`document.querySelectorAll('#kept li').length === ${notes.length}`)
  await catchDownloads(page)
}

const text = (id) => page.evaluate(`document.getElementById('${id}').textContent`)
const listed = () => page.evaluate("[...document.querySelectorAll('#export-list li')].map((one) => [one.textContent, one.firstChild.checked])")

/** Opens the dialog in `form`, waits for its list and its count. */
async function openDialog(form = 'note') {
  await page.evaluate("document.getElementById('export-notes').click()")
  await page.until("document.getElementById('export').open")
  await page.evaluate(`Object.assign(document.getElementById('export-form'), { value: '${form}' }).dispatchEvent(new Event('change', { bubbles: true }))`)
}

const onlyChanged = async (count) => {
  await page.evaluate("document.getElementById('export-changed').click()")
  await page.until(`document.querySelectorAll('#export-list li').length === ${count}`)
}

/** Exports what is chosen and waits for the result: its lines, and the ZIP's files as `[name, base64]`, or none. */
async function exported() {
  const before = await page.evaluate('globalThis.downloads.length')
  await page.evaluate("document.getElementById('export-go').click()")
  await page.until("document.getElementById('export-cancel').textContent === 'Done'")
  const lines = await page.evaluate("[...document.querySelectorAll('#export-result p, #export-result li')].map(({ textContent }) => textContent)")
  await page.evaluate("document.getElementById('export-cancel').click()")
  await page.until("!document.getElementById('export').open")
  const zip = (await downloadsOf(page))[before]
  return { lines, name: zip?.download, files: zip ? unzipped(zip.bytes) : [] }
}

/** The files of a ZIP as another program reads them. */
function unzipped(bytes) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-export-'))
  try {
    const file = path.join(folder, 'notes.zip')
    fs.writeFileSync(file, Buffer.from(bytes))
    const read = spawnSync('python3', ['-I', '-c', `import base64, json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    print(json.dumps([[name, base64.b64encode(z.read(name)).decode()] for name in z.namelist()]))`, file], { encoding: 'utf8', maxBuffer: 2 ** 28 })
    assert.equal(read.status, 0, read.stderr)
    return JSON.parse(read.stdout).map(([name, data]) => [name, Buffer.from(data, 'base64')])
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
}

test('the notes chosen are one ZIP; a note that fails is named, the others are there, and a changed name is said', inBrave, async () => {
  await keep([{ name: 'A/B.note', bytes: sample(WITH_WORDS).bytes }, { name: 'Damaged.note', bytes: withUnreadablePages(withUnknownModel()) }, { name: 'Left.note', bytes: sample(INK).bytes }])
  await openDialog('text')
  assert.deepEqual(await listed(), [['A/B.note', true], ['Damaged.note', true], ['Left.note', true]])
  await page.evaluate("[...document.querySelectorAll('#export-list label')].find(({ textContent }) => textContent === 'Left.note').click()")
  assert.equal(await text('export-count'), COPY.exportSelected(2, 3))
  assert.equal(await page.evaluate("document.getElementById('export-all').indeterminate"), true)
  const { lines, name, files } = await exported()
  assert.equal(name, COPY.exportsName(new Date()))
  assert.deepEqual(files.map(([file]) => file), ['A_B.txt'])
  assert.ok(files[0][1].toString('utf8').includes('Baseline'))
  assert.deepEqual(lines, [
    COPY.exportedNotes(1, name), COPY.exportFailed(1), COPY.notesFailure('damaged', 'Damaged.note'),
    COPY.exportRenamed(1), COPY.exportRename({ name: 'A/B.note', file: 'A_B.txt' }),
  ])
})

test('a note file is the copy Ink Pages keeps, with its edits waiting written in; a PDF has every page', inBrave, async () => {
  const { bytes } = sample(INK)
  await keep([{ name: 'Edited.note', bytes }, { name: 'Same.note', bytes: sample(WITH_WORDS).bytes }])
  await page.evaluate(`(async () => {
    const [library, queue, { NoteWorker }] = await Promise.all([import('./library.js'), import('./queue.js'), import('./note-worker.js')])
    await (await import('./editing.js')).turnOnEditing()
    const { id, hash } = (await library.listNotes()).find(({ name }) => name === 'Edited.note')
    const worker = new NoteWorker(await WebAssembly.compileStreaming(fetch('page-reader.wasm')))
    await worker.call('open', (await library.noteOf(id)).copy)
    const target = await worker.call('target', 0, [12])
    worker.end()
    await queue.saveEdit({ note: id, base: hash, target, effect: 'removed', change: { remove: target.elements } })
  })()`)
  await openDialog()
  const { lines, name, files } = await exported()
  assert.deepEqual(lines, [COPY.exportedNotes(2, name)])
  const held = new Map(files)
  assert.deepEqual(held.get('Same.note'), Buffer.from(sample(WITH_WORDS).bytes), 'an unchanged note keeps its bytes')
  assert.notDeepEqual(held.get('Edited.note'), Buffer.from(bytes), 'the deletion is in the file')
  await openDialog('pdf')
  const pdf = await exported()
  const pages = pdf.files.map(([, data]) => data.toString('latin1').match(/\/MediaBox/g).length)
  assert.deepEqual([pdf.files.map(([file]) => file), pages.every((count) => count > 0)], [['Edited.pdf', 'Same.pdf'], true])
})

test('the next export can take only what changed since the last one in that format', inBrave, async () => {
  await keep([{ name: 'One.note', bytes: sample(INK).bytes }, { name: 'Two.note', bytes: sample(WITH_WORDS).bytes }])
  await openDialog()
  await onlyChanged(2)
  assert.equal((await exported()).files.length, 2)
  await openDialog()
  await onlyChanged(0)
  assert.equal(await text('export-count'), COPY.exportNoneChanged)
  assert.equal(await page.evaluate("document.getElementById('export-go').disabled"), true)
  // Text was not exported yet.
  await page.evaluate("Object.assign(document.getElementById('export-form'), { value: 'text' }).dispatchEvent(new Event('change', { bubbles: true }))")
  await page.until("document.querySelectorAll('#export-list li').length === 2")
  await page.press('Escape')
  // A new copy of one note, as a connection's edit leaves it.
  await page.evaluate(`(async () => {
    const library = await import('./library.js')
    const { id, hash } = (await library.listNotes()).find(({ name }) => name === 'Two.note')
    await library.renewCopy(id, { from: hash, copy: (await library.noteOf(id)).copy, hash: 'a new copy', words: [[]] })
  })()`)
  await openDialog()
  await onlyChanged(1)
  assert.deepEqual((await exported()).files.map(([file]) => file), ['Two.note'])
})

test('Cancel stops the export: nothing is downloaded and nothing counts as exported', inBrave, async () => {
  await keep(Array.from({ length: 6 }, (_, at) => ({ name: `Note ${at}.note`, bytes: sample(WITH_WORDS).bytes, hash: `hash ${at}` })))
  await openDialog('pdf')
  await page.evaluate("document.getElementById('export-go').click()")
  await page.until("document.getElementById('export-progress').value >= 1")
  assert.equal(await page.evaluate("document.getElementById('export-progress').max"), 6)
  assert.match(await text('export-count'), /^Note \d of 6: Note \d\.note$/)
  assert.equal(await page.evaluate('document.activeElement.id'), 'export-cancel')
  await page.press('Escape')
  await page.until("!document.getElementById('export').open")
  assert.deepEqual(await downloadsOf(page), [])
  await openDialog('pdf')
  await onlyChanged(6)
  assert.equal(await page.evaluate("document.getElementById('export-choice').hidden"), false, 'the dialog starts again at the choice')
  await page.press('Escape')
})

test(`${MANY} notes export as PDFs without filling the memory`, { ...inBrave, skip: inBrave.skip || (process.platform !== 'linux' && 'reads /proc') }, async () => {
  await keep(Array.from({ length: MANY }, (_, at) => ({ name: `Note ${at + 1}.note`, bytes: sample(INK).bytes, hash: `hash ${at}` })))
  const { processInfo } = await page.brave.send('SystemInfo.getProcessInfo')
  const renderers = processInfo.filter(({ type }) => type === 'renderer').map(({ id }) => id)
  const resident = () => Math.max(...renderers.map((id) => {
    try {
      return Number(/^VmRSS:\s+(\d+) kB$/m.exec(fs.readFileSync(`/proc/${id}/status`, 'utf8'))?.[1] ?? 0) * 1024
    } catch (error) {
      if (error.code === 'ENOENT') return 0
      throw error
    }
  }))
  await openDialog('pdf')
  const start = resident()
  assert.ok(start > 0, 'the renderer\'s memory was read')
  let most = start
  await page.evaluate("document.getElementById('export-go').click()")
  while (!await page.evaluate("document.getElementById('export-cancel').textContent === 'Done'")) {
    most = Math.max(most, resident())
    await new Promise((resolve) => { setTimeout(resolve, 50) })
  }
  console.log(`${MANY} PDFs: the renderer grew by ${Math.round((most - start) / 2 ** 20)} MB from ${Math.round(start / 2 ** 20)} MB`)
  assert.equal(await page.evaluate("document.querySelector('#export-result p').textContent"), COPY.exportedNotes(MANY, COPY.exportsName(new Date())))
  assert.ok(most - start < MOST_GROWTH, `the renderer grew by ${most - start} bytes`)
})

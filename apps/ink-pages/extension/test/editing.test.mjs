// Editing turns on once, after one notice (#927), in a real, headless Brave with a throwaway profile. No edit
// is kept before the choice, whichever way it comes to the background worker; the notice says what can go
// wrong and opens Save Backups; reading works whatever the person chooses.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/editing.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { drive } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const options = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer' }
const REMOVE = { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }

let page, folder, edit

/** Runs `body` in the page with the extension's modules at hand, the page's own as `view`, and gives back its value. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue, view] = await Promise.all(['library', 'queue', 'page'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)
const isOpen = () => page.evaluate("document.getElementById('editing').open")
const waiting = () => inPage('return (await queue.waitingEdits()).length')
/** Starts an edit through the page's one door; `edited` holds how it ended: its key, or the kind of its failure. */
const startEdit = (key) => inPage(`globalThis.edited = view.edit(${JSON.stringify(edit)}, ${JSON.stringify(key)})
  .then((kept) => kept, (error) => error.kind ?? error.message)`)
const ended = () => page.evaluate('globalThis.edited')

/** The open note, once the page kept it: the edit of these tests is made on it. */
async function keptNote() {
  const note = await inPage(`for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((wake) => setTimeout(wake, 20))) {
    const [one] = await library.listNotes()
    if (one) return { id: one.id, hash: one.hash }
  }
  throw new Error('the open note was not kept')`)
  edit = { note: note.id, base: note.hash, change: { kind: 'test' } }
}

/** The open note is still read: its name, and Find gives its results. */
async function stillReads() {
  assert.equal(await page.evaluate("document.body.dataset.view"), 'reading')
  assert.equal(await page.evaluate("document.getElementById('name').textContent"), `${WITH_WORDS}.note`)
  await page.evaluate("Object.assign(document.getElementById('query'), { value: 'e' }).dispatchEvent(new Event('input'))")
  await page.until("document.getElementById('count').textContent.startsWith('1 of ')")
}

before(async () => {
  if (options.skip) return
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-editing-'))
  page = await drive(extension)
  await page.choose(sample(WITH_WORDS).file)
  await page.until(`document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await keptNote()
})
after(async () => {
  await page?.brave.finish()
  if (folder) fs.rmSync(folder, REMOVE)
})

test('before the choice no edit is kept, from the page or straight to the background worker', options, async () => {
  assert.equal(await inPage(`return queue.saveEdit(${JSON.stringify(edit)}).then(() => 'kept', (error) => error.kind)`), 'editingOff')
  assert.deepEqual(await inPage(`return chrome.runtime.sendMessage({ call: 'keep', edit: { key: 'straight', ...${JSON.stringify(edit)} } })`),
    { failure: 'editingOff' })
  assert.equal(await waiting(), 0)
  // Only the page's door asks: the rule itself never opens a dialog.
  assert.equal(await isOpen(), false)
  await stillReads()
})

test('the notice says what can go wrong, opens Save Backups, and Cancel keeps no edit and leaves the note to read', options, async () => {
  await inPage(`await library.backUpNote(${JSON.stringify(edit.note)})`)
  await startEdit('cancelled')
  await page.until("document.getElementById('editing').open")
  assert.equal(await page.evaluate("document.getElementById('editing-title').textContent"), COPY.editingTitle)
  const detail = await page.evaluate("[...document.querySelectorAll('#editing-detail p')].map(({ textContent }) => textContent)")
  assert.deepEqual(detail, COPY.editingDetail)
  const said = detail.join(' ')
  for (const fact of [/\bbeta\b/, /backup of the note before each edit/, /in Brave on this computer/, /Removing Ink Pages from Brave deletes them/]) {
    assert.match(said, fact)
  }
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#editing button')].map(({ textContent }) => textContent)"),
    ['Save Backups…', 'Cancel', 'Turn On Editing'])

  // Save Backups… gives the backups as one ZIP, and the notice stays open.
  const downloads = path.join(folder, 'downloads')
  fs.mkdirSync(downloads)
  const done = new Promise((resolve) => page.brave.listen(({ method, params }) => {
    if (method === 'Browser.downloadProgress' && params.state === 'completed') resolve(params)
  }))
  await page.brave.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloads, eventsEnabled: true })
  await page.evaluate("document.getElementById('editing-backups').click()")
  const { guid } = await done
  assert.ok(fs.statSync(path.join(downloads, guid)).size > 0)
  assert.equal(await isOpen(), true)

  await page.press('Escape')
  await page.until("document.getElementById('editing').open === false")
  assert.equal(await ended(), 'editingOff')
  assert.equal(await waiting(), 0)
  await stillReads()
})

test('Turn On Editing keeps the edit, and is never asked again, after a reload too', options, async () => {
  await startEdit('first')
  await page.until("document.getElementById('editing').open")
  await page.evaluate("document.getElementById('editing-go').click()")
  assert.equal(await ended(), 'first')
  assert.equal(await isOpen(), false)
  await stillReads()

  await startEdit('second')
  assert.equal(await ended(), 'second')
  assert.equal(await isOpen(), false)

  await page.reload()
  await page.choose(sample(WITH_WORDS).file)
  await page.until(`document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await startEdit('after a reload')
  assert.equal(await ended(), 'after a reload')
  assert.equal(await isOpen(), false)
  assert.deepEqual(await inPage('return (await queue.waitingEdits()).map(({ key }) => key)'), ['first', 'second', 'after a reload'])
  await stillReads()
})

test('once Brave cleared the extension\'s data, the notice comes back and the background worker keeps the edit after it', options, async () => {
  // Brave closes the worker's open database by itself then; the worker opens it again on the next call.
  await page.send('Storage.clearDataForOrigin', { origin: `chrome-extension://${new URL(page.url).host}`, storageTypes: 'indexeddb' })
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(sample(WITH_WORDS).file)
  await page.until(`document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await keptNote()
  await startEdit('after clearing')
  await page.until("document.getElementById('editing').open")
  await page.evaluate("document.getElementById('editing-go').click()")
  assert.equal(await ended(), 'after clearing')
  assert.deepEqual(await inPage('return (await queue.waitingEdits()).map(({ key }) => key)'), ['after clearing'])
})

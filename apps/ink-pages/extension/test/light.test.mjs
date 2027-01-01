// Ink Pages stays light (#523): which backups Free Space may remove, in Node; then in a real, headless Brave with the
// stand-in connection: Free Space keeps every note, every waiting edit and each backup an Undo needs, little space left
// is said before a save fails, and a note of 100 pages gives its memory back once another note is open.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/light.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { freeable, LOW_SPACE } from '../backups.js'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { clearData, driveFakeCopy, leave } from './driver.mjs'
import { longer, sample, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 240_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** The long note: 100 pages made of the pages of the longest sample. */
const [LONG, PAGES] = ['pages54-tablet', 100]
/** The most memory the page's process may keep over its start once the long note is closed, in bytes (docs/product.md). */
const MARGIN = 150 * 2 ** 20
/** A sample with ink the shared writer deletes (download.test.mjs), and one of its strokes. */
const [INK, DELETED] = ['erase-n5-20260016-all-mechanisms', 12]

test('Free Space may remove a backup only when it is not the newest of its note and nothing holds it', () => {
  const backup = (id, note, made) => ({ id, note, made, size: 1 })
  const all = [backup('a1', 'a', 1), backup('a2', 'a', 2), backup('a3', 'a', 3), backup('b1', 'b', 1)]
  assert.deepEqual(freeable(all).map(({ id }) => id), ['a1', 'a2'])
  assert.deepEqual(freeable(all, new Set(['a1', 'b1'])).map(({ id }) => id), ['a2'])
  assert.deepEqual(freeable([]), [])
})

test('the long note is one of 100 pages that the reader reads', { skip: !extension && 'no build: make extension' }, () => {
  const { pages } = reader.open(longer(LONG, PAGES))
  assert.equal(pages.length, PAGES)
})

let folder, page
before(async () => {
  if (inBrave.skip) return
  ({ folder, page } = await driveFakeCopy(extension, 'ink-pages-light-', [sample(INK), sample(WITH_WORDS)]))
  fs.writeFileSync(path.join(folder, 'extension', 'Long.note'), longer(LONG, PAGES))
})
after(() => leave(page, folder))

const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue, store, fake, view] = await Promise.all(['library', 'queue', 'store', 'destinations', 'page'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)
async function openNote(name) {
  await page.choose(path.join(folder, 'extension', `${name}.note`))
  await page.until(`document.getElementById('name').textContent === '${name}.note' && document.querySelector('.sheet canvas')?.width > 0`)
  await page.until(`(await (await import('./library.js')).listNotes()).some(({ name }) => name === '${name}.note')`)
}
/** Opens Settings, where the stand-in takes the tablet's words, as it has none of its own. */
async function openSettings() {
  await page.evaluate("import('./copy.js').then(({ CONNECTIONS }) => { CONNECTIONS.fake = CONNECTIONS.tablet; document.getElementById('open-settings').click() })")
  await page.until("document.getElementById('used').children.length > 0")
}
async function fresh() {
  await clearData(page, 'all')
  await page.reload("document.body.dataset.view === 'start'")
}

test('Free Space keeps every note, each edit waiting and the backups an Undo needs', inBrave, async () => {
  await fresh()
  await openNote(INK)
  reader.open(sample(INK).bytes)
  const target = reader.target(0, [DELETED])
  const { id } = await inPage(`
    await (await import('./editing.js')).turnOnEditing()
    const [{ id }] = await library.listNotes()
    const kept = await library.noteOf(id)
    await store.transaction(['notes'], 'readwrite', ({ notes }) => store.answer(notes.put({ ...kept, route: 'fake', where: 'Note/Tests/Sample.note' })))
    await fake.plan({ writes: true })
    await fake.hold(new Uint8Array(await kept.copy.arrayBuffer()))
    return { id }`)
  await page.reload(`document.getElementById('name').textContent === '${INK}.note'`)
  await page.until("document.querySelector('.sheet canvas')?.width > 0")
  await inPage(`const { hash } = await library.noteOf('${id}')
    await view.edit({ note: '${id}', base: hash, target: ${JSON.stringify(target)}, effect: 'removed', change: { remove: ${JSON.stringify(target.elements)} } })`)
  await page.until(`(await (await import('./queue.js')).waitingEdits()).length === 0 && !(await (await import('./library.js')).noteOf('${id}')).stale`)
  // Undo needs the backup of that send. Two older ones and a newer one need nothing.
  const [needed] = await inPage(`return (await library.backupsOf('${id}')).map(({ id }) => id)`)
  await inPage(`const note = await library.noteOf('${id}')
    await store.transaction(['backups'], 'readwrite', async ({ backups }) => {
      for (const [id, made] of [['old', 1], ['older', 0], ['newest', Date.now() + 1000]]) {
        await store.answer(backups.add({ id, note: note.id, name: note.name, hash: id, size: note.size, made, copy: note.copy }))
      }
    })
    await fake.plan({ off: true })
    const { hash } = note
    await queue.saveEdit({ note: '${id}', base: hash, target: null, change: { kind: 'waits' } }).catch(() => {})`)
  const before = await inPage('return { notes: (await library.listNotes()).length, edits: (await queue.waitingEdits()).length }')
  await page.evaluate("localStorage.removeItem('lastNote')")
  await page.reload("document.body.dataset.view === 'start'")
  await openSettings()
  const ask = async (button) => {
    await page.evaluate("document.getElementById('free-space-go').click()")
    await page.until("document.getElementById('freeing').open")
    await page.evaluate(`document.getElementById('${button}').click()`)
    await page.until("!document.getElementById('freeing').open")
  }
  await ask('freeing-cancel')
  assert.equal((await inPage(`return (await library.backupsOf('${id}')).length`)), 4, 'Cancel removes nothing')
  await ask('freeing-go')
  await page.until("document.getElementById('settings-notice').textContent !== ''")
  const left = await inPage(`return (await library.backupsOf('${id}')).map(({ id }) => id)`)
  assert.deepEqual([...left].sort(), ['newest', needed].sort())
  assert.deepEqual(await inPage('return { notes: (await library.listNotes()).length, edits: (await queue.waitingEdits()).length }'), before)
})

test('little space left is said on the first screen, in Settings and over a note just opened, while its copy is still kept', inBrave, async () => {
  await fresh()
  const left = LOW_SPACE / 2
  const lowOnSpace = () => page.evaluate(`navigator.storage.estimate = async () => ({ usage: 1000, quota: ${1000 + left} })`)
  await lowOnSpace()
  await openNote(WITH_WORDS)
  await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.lowSpace(left))}`)
  await page.evaluate("localStorage.removeItem('lastNote')")
  await page.reload("document.body.dataset.view === 'start'")
  assert.equal(await page.evaluate("document.getElementById('library-low-space').textContent"), '', 'nothing is said while there is room')
  await lowOnSpace()
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  await page.until(`document.getElementById('library-low-space').textContent === ${JSON.stringify(COPY.lowSpace(left))}`)
  await openSettings()
  await page.until(`document.getElementById('low-space').textContent === ${JSON.stringify(COPY.lowSpace(left))}`)
})

test(`a note of ${PAGES} pages gives its memory back once another note is open`, { ...inBrave, skip: inBrave.skip || (process.platform !== 'linux' && 'reads /proc') }, async () => {
  await fresh()
  await openNote(WITH_WORDS)
  const { processInfo } = await page.brave.send('SystemInfo.getProcessInfo')
  const renderers = processInfo.filter(({ type }) => type === 'renderer').map(({ id }) => id)
  /** The private memory of the page's process after its garbage is collected, the lowest of a few seconds. */
  const memory = async () => {
    let least = Infinity
    for (let look = 0; look < 20; look += 1) {
      await page.send('HeapProfiler.collectGarbage')
      const now = Math.max(...renderers.map((id) => {
        try {
          return Number(/^RssAnon:\s+(\d+) kB$/m.exec(fs.readFileSync(`/proc/${id}/status`, 'utf8'))?.[1] ?? 0) * 1024
        } catch (error) {
          if (error.code === 'ENOENT') return 0
          throw error
        }
      }))
      least = Math.min(least, now)
      await new Promise((resolve) => { setTimeout(resolve, 200) })
    }
    return least
  }
  const start = await memory()
  assert.ok(start > 0, 'the memory was read')
  await openNote('Long')
  // Every page is read once: each is drawn, and let go when it leaves the view.
  await page.evaluate(`(async () => {
    const view = document.getElementById('pages')
    for (const section of view.querySelectorAll('.page')) {
      view.scrollTop = section.offsetTop
      const canvas = section.querySelector('.sheet canvas')
      for (const end = performance.now() + 5000; canvas.width === 0 && performance.now() < end;) await new Promise((done) => setTimeout(done, 20))
      if (canvas.width === 0) throw new Error('a page was not drawn')
    }
  })()`)
  const open = await memory()
  await openNote(WITH_WORDS)
  const end = await memory()
  const mb = (bytes) => Math.round(bytes / 2 ** 20)
  console.log(`${PAGES} pages: ${mb(start)} MB at the start, ${mb(open)} MB with the note open, ${mb(end)} MB after it`)
  assert.ok(end - start < MARGIN, `the page keeps ${end - start} bytes`)
})

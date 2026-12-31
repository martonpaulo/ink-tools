// Reopening a note where it was read, two tabs of one note, and going back to a backup (#515), in a real, headless
// Brave against the stand-in connection of fake-destination.js, so nothing leaves the computer.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/versions.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { clearData, driveFakeCopy, leave, secondTab } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 180_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** A sample with ink the shared writer deletes (download.test.mjs), and one of its strokes. */
const INK = 'erase-n5-20260016-all-mechanisms'
const DELETED = 12
const WHERE = 'Note/Tests/Sample.note'

let folder, page
before(async () => {
  if (inBrave.skip) return
  ({ folder, page } = await driveFakeCopy(extension, 'ink-pages-versions-', [sample(INK), sample(WITH_WORDS)]))
})
after(() => leave(page, folder))

const inPage = (body, on = page) => on.evaluate(`(async () => {
  const [library, queue, store, fake, view] = await Promise.all(['library', 'queue', 'store', 'destinations', 'page'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)
const shows = (name) => page.until(`document.getElementById('name').textContent === '${name}.note' && [...document.querySelectorAll('.sheet canvas')].some(({ width }) => width > 0)`)

/** Opens sample `name` in a fresh profile and waits until it is kept. */
async function openNew(name) {
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(path.join(folder, 'extension', `${name}.note`))
  await shows(name)
  await page.until('Boolean(localStorage.lastNote)')
}

/** The same, as a note of the stand-in, which holds its bytes, with editing on. */
async function openThere(name = INK) {
  await openNew(name)
  const note = await inPage(`
    await (await import('./editing.js')).turnOnEditing()
    const { id } = JSON.parse(localStorage.lastNote)
    const kept = await library.noteOf(id)
    await store.transaction(['notes'], 'readwrite', ({ notes }) => store.answer(notes.put({ ...kept, route: 'fake', where: '${WHERE}' })))
    await fake.plan({ writes: true })
    await fake.hold(new Uint8Array(await kept.copy.arrayBuffer()))
    return { id, hash: kept.hash }`)
  await page.reload(`document.getElementById('name').textContent === '${name}.note'`)
  await shows(name)
  return note
}

/** A checksum of the first page's pixels as a tab shows them, or null while they are not drawn. */
const SUM = `((canvas) => {
  if (!canvas || canvas.width === 0) return null
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  let sum = 2166136261
  for (let at = 0; at < data.length; at += 4) sum = Math.imul(sum ^ data[at], 16777619)
  return sum >>> 0
})(document.querySelector('#pages .page canvas'))`

const settled = (id, on = page) => on.until(`await (async () => {
  const [library, queue] = await Promise.all([import('./library.js'), import('./queue.js')])
  return (await queue.waitingEdits()).length === 0 && !(await library.noteOf('${id}')).stale
})()`)

/** Goes to the first screen, with the library, as a new tab with no note open. */
async function toLibrary() {
  await page.evaluate("localStorage.removeItem('lastNote')")
  await page.reload("document.body.dataset.view === 'start' && !document.getElementById('library').hidden")
}

test('a note opens again at the page and the zoom it was read at', inBrave, async () => {
  await openNew(WITH_WORDS)
  await page.evaluate("document.querySelectorAll('#list button')[2].click()")
  await page.evaluate("Object.assign(document.getElementById('zoom'), { value: document.getElementById('zoom').options[3].value }).dispatchEvent(new Event('change'))")
  const zoom = await page.evaluate("document.getElementById('zoom').value")
  assert.notEqual(zoom, 'fitWidth')
  const at = "document.getElementById('place').textContent"
  const place = await page.evaluate(at)
  assert.match(place, /^Page 3 of /)
  await page.until(`(await (await import('./library.js')).listNotes())[0].place?.zoom === ${JSON.stringify(zoom)}`)
  // The page starts again on the note, and later the library opens it.
  await page.reload(`document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await page.until(`${at} === ${JSON.stringify(place)}`)
  assert.equal(await page.evaluate("document.getElementById('zoom').value"), zoom)
  await toLibrary()
  await page.evaluate("document.querySelector('#kept .kept-note').click()")
  await shows(WITH_WORDS)
  await page.until(`${at} === ${JSON.stringify(place)}`)
  assert.equal(await page.evaluate("document.getElementById('zoom').value"), zoom)
  // The same file opened again is the same note; another note opens at its first page.
  await toLibrary()
  await page.choose(path.join(folder, 'extension', `${WITH_WORDS}.note`), 'file', { reopen: true })
  await page.until(`${at} === ${JSON.stringify(place)}`)
  await page.choose(path.join(folder, 'extension', `${INK}.note`))
  await shows(INK)
  assert.match(await page.evaluate(at), /^Page 1 of /)
  assert.equal(await page.evaluate("document.getElementById('zoom').value"), 'fitWidth')
})

test('the notes are in order of use', inBrave, async () => {
  await openNew(WITH_WORDS)
  await page.choose(path.join(folder, 'extension', `${INK}.note`))
  await shows(INK)
  await page.until("(await (await import('./library.js')).listNotes()).length === 2")
  await toLibrary()
  const names = "[...document.querySelectorAll('#kept .name')].map(({ textContent }) => textContent)"
  assert.deepEqual(await page.evaluate(names), [`${INK}.note`, `${WITH_WORDS}.note`])
  await page.evaluate("document.querySelectorAll('#kept .kept-note')[1].click()")
  await shows(WITH_WORDS)
  // The opening is kept a moment after the note shows.
  await page.until(`(await (await import('./library.js')).listNotes())[0].name === '${WITH_WORDS}.note'`)
  await toLibrary()
  await page.until(`${names}[0] === '${WITH_WORDS}.note'`)
})

test('two tabs of one note show the same edits, and none is lost', inBrave, async () => {
  const note = await openThere()
  reader.open(sample(INK).bytes)
  const removable = (number) => reader.copy([{ target: reader.target(0, [number]), effect: 'removed' }]).refused.length === 0
  const next = reader.elements(0).find(({ number, kind }) => kind === 'stroke' && number !== DELETED && removable(number))
  const [one, other] = [DELETED, next.number].map((number) => reader.target(0, [number]))
  const second = await secondTab(page)
  // The tab behind draws nothing (#902): each is brought to the front to be looked at, as a person does.
  const look = async (tab, condition) => {
    await tab.send('Page.bringToFront')
    await tab.until(condition)
  }
  try {
    await look(second, `document.getElementById('name').textContent === '${INK}.note' && ${SUM} !== null`)
    const start = await page.evaluate(SUM)
    assert.equal(await second.evaluate(SUM), start)
    const remove = (target, base) => `await view.edit({ note: '${note.id}', base: '${base}', target: ${JSON.stringify(target)}, effect: 'removed', change: { remove: ${JSON.stringify(target.elements)} } })`
    await inPage(remove(one, note.hash))
    await look(second, `${SUM} !== null && ${SUM} !== ${start}`)
    await settled(note.id)
    // The other edit comes from the second tab, over the copy the first one left.
    const { hash } = await inPage(`const { hash } = await library.noteOf('${note.id}'); return { hash }`)
    await look(second, `document.getElementById('pages').dataset.copy === '${hash}' && ${SUM} !== null`)
    const between = await second.evaluate(SUM)
    await look(page, `${SUM} === ${between}`)
    await inPage(remove(other, hash), second)
    await settled(note.id)
    const last = await inPage(`return (await library.noteOf('${note.id}')).hash`)
    assert.notEqual(last, hash)
    for (const tab of [page, second]) await look(tab, `document.getElementById('pages').dataset.copy === '${last}' && ${SUM} !== null`)
    await look(second, `${SUM} === ${await page.evaluate(SUM)}`)
  } finally {
    await second.close()
  }
  const held = new Uint8Array(await inPage('return fake.held()'))
  reader.open(held)
  const boxes = reader.elements(0).map(({ frame }) => JSON.stringify(frame))
  for (const { elements: [box] } of [one, other]) assert.ok(!boxes.includes(JSON.stringify(box)), 'both edits are in the note')
})

test('bringing back a version keeps the present note as one first, says so in the list, and replaces the note there', inBrave, async () => {
  const note = await openThere()
  reader.open(sample(INK).bytes)
  const target = reader.target(0, [DELETED])
  await inPage(`await view.edit({ note: '${note.id}', base: '${note.hash}', target: ${JSON.stringify(target)}, effect: 'removed', change: { remove: ${JSON.stringify(target.elements)} } })`)
  await settled(note.id)
  const [edited] = await inPage(`return [(await library.noteOf('${note.id}')).hash]`)
  assert.notEqual(edited, note.hash)
  await toLibrary()
  await page.evaluate("document.querySelector('#kept .versions').click()")
  await page.until("document.getElementById('versions').open")
  const rows = "[...document.querySelectorAll('#versions-list .words')].map(({ textContent }) => textContent)"
  assert.equal((await page.evaluate(rows)).length, 1)
  const [backup] = await inPage(`return library.backupsOf('${note.id}')`)
  assert.equal(backup.hash, note.hash)
  await page.evaluate("document.querySelector('#versions-list li button:last-child').click()")
  await page.until(`document.getElementById('versions-notice').textContent === ${JSON.stringify(COPY.versionBack(backup.made))}`)
  const kept = await inPage(`return { now: (await library.noteOf('${note.id}')).hash, all: await library.backupsOf('${note.id}'), held: await fake.held() }`)
  assert.equal(kept.now, note.hash, 'the version is the note again')
  assert.deepEqual(Buffer.from(kept.held), Buffer.from(sample(INK).bytes), 'and the connection has it')
  assert.deepEqual(kept.all.map(({ hash }) => hash), [edited, note.hash])
  assert.deepEqual(await page.evaluate(rows), [COPY.version(kept.all[0]), COPY.version(kept.all[1])])
  assert.match((await page.evaluate(rows))[0], /Kept when you brought back /)
  // It can itself be taken back; and a note that changed there meanwhile stays as it is.
  await inPage('await fake.hold(new Uint8Array([1, 2, 3]))')
  await page.evaluate("document.querySelector('#versions-list li button:last-child').click()")
  await page.until(`document.getElementById('versions-notice').textContent === ${JSON.stringify(COPY.versionFailure('changed', { name: `${INK}.note`, route: 'fake' }))}`)
  assert.equal(await inPage(`return (await library.noteOf('${note.id}')).hash`), note.hash)
})

test('a version opens as a note of its own, and a note with edits waiting brings none back', inBrave, async () => {
  const note = await openThere()
  await inPage(`await library.backUpNote('${note.id}')
    await fake.plan({ off: true })`)
  reader.open(sample(INK).bytes)
  const target = reader.target(0, [DELETED])
  await inPage(`await view.edit({ note: '${note.id}', base: '${note.hash}', target: ${JSON.stringify(target)}, effect: 'removed', change: { remove: ${JSON.stringify(target.elements)} } })`)
  await toLibrary()
  await page.evaluate("document.querySelector('#kept .versions').click()")
  await page.until("document.getElementById('versions').open")
  await page.evaluate("document.querySelector('#versions-list li button:last-child').click()")
  await page.until(`document.getElementById('versions-notice').textContent === ${JSON.stringify(COPY.versionFailure('waiting', { name: `${INK}.note`, route: 'fake' }))}`)
  const [{ made }] = await inPage(`return library.backupsOf('${note.id}')`)
  await page.evaluate("document.querySelector('#versions-list li button').click()")
  await page.until("document.body.dataset.view === 'reading'")
  assert.equal(await page.evaluate("document.getElementById('name').textContent"), await page.evaluate(`import('./copy.js').then(({ COPY }) => COPY.versionName('${INK}.note', ${made}))`))
})

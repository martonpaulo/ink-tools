// Turn a page between portrait and landscape in the extension (#341): the Edit menu's Turn Page, named for the page,
// dimmed with the core's reason, the ink that would leave the page selected and named, the note replaced through
// save.js, and one Undo that puts the copy before back. The reader's own answer runs in Node; the page runs in a real,
// headless Brave with a throwaway profile, on a copy of the build whose destinations.js is test/fake-destination.js,
// a stand-in tablet that holds the note and replaces it whole as save.js asks.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/turn.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { clearData, drive } from './driver.mjs'
import { sample } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inNode = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer', timeout: 180_000 }
const REMOVE = { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }
/** A Manta sample of pen strokes on white portrait pages, which the core turns. */
const STROKES = 'stroke-n5-20260016-isolation-tools-colors-widths'
/** A sample whose first page holds keywords, which no turned page measures yet. */
const KEYWORDS = 'keywords-tablet'
const WHERE = '/storage/emulated/0/Note/Tests/Turned.note'
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
const stroke = (x, y) => ({ kind: 'stroke', points: [[x, y], [x + 300, y + 40]], penColor: 0, thickness: 400 })

/** The blank Manta note with a stroke at the top and one near the foot, under the height of a landscape page. */
function withInkBelow() {
  reader.open(sample('blank').bytes)
  const { bytes, refused } = reader.copy([{ key: 'ink', target: reader.target(0, []), effect: null, insert: [stroke(200, 300), stroke(300, 2300)] }])
  assert.deepEqual(refused, [])
  return bytes
}

test('the reader turns a page of pen strokes, names the ink a turn would take off, and refuses the rest (#341)', inNode, () => {
  const [page] = reader.open(sample(STROKES).bytes).pages
  const { bytes, hidden, refusal } = reader.turn(0)
  assert.equal(refusal, undefined)
  assert.deepEqual(hidden, [])
  const turned = reader.open(bytes).pages[0]
  assert.deepEqual([turned.width, turned.height], [page.height, page.width], 'the page is landscape now')
  // Back again: the note the reader makes from the turned one holds the page as it was.
  assert.deepEqual(reader.open(reader.turn(0).bytes).pages[0], page)

  reader.open(withInkBelow())
  assert.deepEqual(reader.turn(0), { refusal: 'hidesContent', hidden: [2] })
  reader.open(sample(KEYWORDS).bytes)
  assert.equal(reader.turn(0).refusal, 'pageParts')
})

let folder, page, inkBelow

/** A copy of the build in a folder of its own, with the stand-in in place of destinations.js, open in Brave. */
before(async () => {
  if (inBrave.skip) return
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-turn-'))
  const copy = path.join(folder, 'extension')
  fs.cpSync(extension, copy, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'fake-destination.js'), path.join(copy, 'destinations.js'))
  inkBelow = path.join(folder, 'Ink below.note')
  fs.writeFileSync(inkBelow, withInkBelow())
  page = await drive(copy, { software: true })
})
after(() => Promise.resolve(page?.brave.finish()).finally(() => folder && fs.rmSync(folder, REMOVE)))

/** Runs `body` in the page with the extension's modules at hand, and gives back its value. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue, store, fake] = await Promise.all(['library', 'queue', 'store', 'destinations'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)
const held = async () => Uint8Array.from(await inPage('return fake.held()'))

/**
 * A fresh profile's data, and the note of `file` opened from the stand-in, which holds its bytes, as a note opened
 * from the tablet; editing on unless `editing` is false, and `route` in place of the stand-in's. Resolves its kept id.
 */
async function opened(file, { editing = true, route = 'fake' } = {}) {
  const name = path.basename(file)
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(file)
  await page.until(`document.getElementById('name').textContent === ${JSON.stringify(name)} && Boolean(localStorage.lastNote)`)
  const id = await inPage(`
    ${editing ? "await (await import('./editing.js')).turnOnEditing()" : ''}
    const { id } = JSON.parse(localStorage.lastNote)
    const kept = await library.noteOf(id)
    ${route === 'computer' ? '' : `await store.transaction(['notes'], 'readwrite', ({ notes }) => store.answer(notes.put({ ...kept, route: '${route}', where: ${JSON.stringify(WHERE)} })))`}
    await fake.hold(new Uint8Array(await kept.copy.arrayBuffer()))
    return id`)
  await page.reload(`document.getElementById('name').textContent === ${JSON.stringify(name)}`)
  await page.until("[...document.querySelectorAll('.sheet canvas')].some(({ width }) => width > 0)")
  return id
}

const ENTRY = "document.querySelector('#edit-menu [data-command=turnPage]')"
/** Opens the bar's Edit menu, and resolves the Turn Page entry: its name, whether it is dimmed, and its reason. */
async function entry() {
  await page.evaluate("document.getElementById('edit').click()")
  // The menu opens at once, and Turn Page says it is busy until the reader answers.
  await page.until(`document.getElementById('edit-menu').matches(':popover-open') && !${ENTRY}.hasAttribute('aria-busy')`)
  return page.evaluate(`(() => {
    const item = ${ENTRY}
    const why = item.querySelector('.why')
    const describedBy = item.getAttribute('aria-describedby')
    return { name: item.firstChild.textContent, dimmed: item.getAttribute('aria-disabled'), why: why.hidden ? null : why.textContent,
      described: describedBy ? document.getElementById(describedBy).textContent : null }
  })()`)
}
const choose = () => page.evaluate(`${ENTRY}.click()`)
/** The first sheet's size, as the page lays it out. */
const sheet = () => page.evaluate("(({ style }) => [style.getPropertyValue('--width'), style.getPropertyValue('--height')].map(Number))(document.querySelector('#pages .page'))")
const bar = () => page.evaluate("document.getElementById('bar').hidden ? '' : document.getElementById('bar-notice').textContent")

test('Turn Page turns the page in view through save.js, lays it out again, and one Undo puts it back (#341)', inBrave, async () => {
  const id = await opened(sample(STROKES).file)
  const original = await held()
  assert.deepEqual(await entry(), { name: 'Turn Page to Landscape', dimmed: 'false', why: null, described: null })
  assert.deepEqual(await sheet(), [1920, 2560])
  await choose()
  await page.until("document.querySelector('#pages .page').style.getPropertyValue('--width') === '2560'")
  const turned = await held()
  assert.notEqual(sha256(turned), sha256(original), 'the stand-in holds the turned note')
  const shown = reader.open(turned).pages
  assert.deepEqual([shown[0].width, shown[0].height], [2560, 1920])
  assert.ok(shown.slice(1).every(({ width, height }) => width === 1920 && height === 2560), 'only that page turned')
  assert.equal(await inPage(`return (await library.noteOf(${JSON.stringify(id)})).hash`), sha256(turned), 'the library keeps the turned note')
  assert.equal(await inPage('return fake.saves()'), 1, 'one save')
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.turned(0, true))}`)
  await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Turn Page'")
  // The turned page is named for its new shape.
  assert.equal((await entry()).name, 'Turn Page to Portrait')
  await page.press('Escape')

  await page.evaluate("document.getElementById('undo').click()")
  await page.until("document.querySelector('#pages .page').style.getPropertyValue('--width') === '1920'")
  assert.equal(sha256(await held()), sha256(original), 'Undo put the note as it was back, byte for byte')
  await page.until("document.getElementById('redo').getAttribute('aria-label') === 'Redo Turn Page'")
  await page.evaluate("document.getElementById('redo').click()")
  await page.until("document.querySelector('#pages .page').style.getPropertyValue('--width') === '2560'")
  assert.equal(sha256(await held()), sha256(turned), 'Redo turned it again')
  // The stand-in holds the note before the Redo ends: the library and the history are written after it. The next test
  // clears the data, which must not meet those writes on their way (CI's Brave showed it, #341).
  await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Turn Page'")
  const keptHash = () => inPage(`return (await library.noteOf(${JSON.stringify(id)})).hash`)
  for (const end = Date.now() + 10_000; await keptHash() !== sha256(turned); await new Promise((wake) => setTimeout(wake, 50))) {
    assert.ok(Date.now() < end, 'the library keeps the turned note again after Redo')
  }
})

test('ink that would leave the page is selected and named, and nothing changes (#341)', inBrave, async () => {
  await opened(inkBelow)
  const original = sha256(await held())
  assert.deepEqual(await entry(), { name: 'Turn Page to Landscape', dimmed: 'false', why: COPY.turnHidesWhy(1), described: COPY.turnHidesWhy(1) })
  await choose()
  await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.turnHides(1, 0, true))}`)
  await page.until("document.querySelectorAll('.chosen .box').length === 1")
  assert.equal(sha256(await held()), original)
  assert.equal(await inPage('return fake.saves()'), 0)
  assert.deepEqual(await sheet(), [1920, 2560])
})

test('Turn Page is dimmed with the reason on a page the core does not turn, with edits waiting, and on a note of this computer (#341)', inBrave, async () => {
  await opened(sample(KEYWORDS).file)
  assert.deepEqual(await entry(), { name: 'Turn Page to Landscape', dimmed: 'true', why: COPY.turnRefusals.pageParts, described: COPY.turnRefusals.pageParts })
  await choose()
  assert.equal(await page.evaluate("document.getElementById('edit-menu').matches(':popover-open')"), true, 'a dimmed entry does nothing')
  await page.press('Escape')

  // An edit waiting: the reader turns only the kept copy.
  const id = await opened(sample(STROKES).file)
  reader.open(sample(STROKES).bytes)
  const target = reader.target(0, [])
  await inPage(`await fake.plan({ off: true })
    const view = await import('./page.js')
    const kept = await library.noteOf(${JSON.stringify(id)})
    await view.edit({ note: kept.id, base: kept.hash, target: ${JSON.stringify(target)}, change: { insert: [${JSON.stringify(stroke(100, 100))}] } })`)
  assert.deepEqual(await entry(), { name: 'Turn Page to Landscape', dimmed: 'true', why: COPY.turnWaits, described: COPY.turnWaits })
  await page.press('Escape')

  await opened(sample(STROKES).file, { route: 'computer' })
  const said = COPY.turnFailure('computer', { name: `${STROKES}.note`, route: 'computer' })
  assert.deepEqual(await entry(), { name: 'Turn Page to Landscape', dimmed: 'true', why: said, described: said })
  await page.press('Escape')
})

test('with editing off, the notice comes first, and Cancel turns nothing (#341)', inBrave, async () => {
  await opened(sample(STROKES).file, { editing: false })
  const original = sha256(await held())
  await entry()
  await choose()
  await page.until("document.getElementById('editing').open")
  await page.evaluate("document.getElementById('editing').close('cancel')")
  await page.until("!document.getElementById('editing').open")
  await new Promise((wake) => setTimeout(wake, 300))
  assert.equal(sha256(await held()), original)
  assert.deepEqual(await sheet(), [1920, 2560])
  assert.equal(await bar(), '')
})

test('a note changed on the tablet meanwhile is not replaced, and the bar says so (#341)', inBrave, async () => {
  await opened(sample(STROKES).file)
  const theirs = sample('blank').bytes
  await inPage(`await fake.hold(${JSON.stringify([...theirs])})`)
  await entry()
  await choose()
  await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.turnFailure('changed', { name: `${STROKES}.note`, route: 'fake' }))}`)
  assert.equal(sha256(await held()), sha256(theirs), 'what the tablet has stays')
  assert.deepEqual(await sheet(), [1920, 2560])
})

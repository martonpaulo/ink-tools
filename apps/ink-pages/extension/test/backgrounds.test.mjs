// Pages with Background in the extension (#340): Insert's entry, dimmed with the reader's reason, pictures picked
// through the system's dialog and decoded by the browser, each fitted to the page in a worker of its own as its
// preview, the pages chosen and where they go, Add, which replaces the note through save.js as one edit that one Undo
// takes back, and Cancel, which leaves the note as it was, also in the middle of 100 pictures, while the page keeps
// answering. The reader's own answers run in Node; the page runs in a real, headless Brave with a throwaway profile, on
// a copy of the build whose destinations.js is test/fake-destination.js, a stand-in tablet that holds the note.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/backgrounds.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { driveFakeCopy, leave, openOnStandIn } from './driver.mjs'
import { png } from './pictures.mjs'
import { sample } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inNode = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer', timeout: 300_000 }
/** A Manta sample of pen strokes on two white portrait pages. */
const STROKES = 'keywords-tablet'
const WHERE = '/storage/emulated/0/Note/Tests/Backgrounds.note'
/** The 16 grays of the Manta's screen: each a multiple of 17. */
const GRAY_STEP = 17
/** How many pictures the long run picks, as a PDF of 100 pages would give. */
const MANY = 100
/** The longest the page's thread may stay busy while the pictures are fitted, in ms. */
const MOST_BUSY = 250
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** A color picture wider than the page's proportions, so it is fitted with white above and below. */
const wide = () => png(400, 200, (x, y) => [x % 256, y % 256, 200])
/** A Manta sample of pen strokes on white pages, which the core turns. */
const TURNS = 'stroke-n5-20260016-isolation-tools-colors-widths'
/** That note with its first page turned to landscape, beside which no new page is measured yet. */
const landscape = () => {
  reader.open(sample(TURNS).bytes)
  return reader.turn(0).bytes
}

test('the reader fits a picture to the page in the 16 grays, adds the pages, and refuses a landscape page (#340)', inNode, () => {
  const { pages } = reader.open(sample(STROKES).bytes)
  assert.equal(reader.backgroundRefusal(0), null)
  const rgba = new Uint8Array(400 * 200 * 4).fill(120)
  const fitted = reader.fitBackground(rgba, 400, 200)
  const data = greyPixels(Buffer.from(fitted))
  const { width, height } = pngSize(Buffer.from(fitted))
  assert.deepEqual([width, height], [pages[0].width, pages[0].height], 'the whole page')
  assert.ok(data.every((gray) => gray % GRAY_STEP === 0), 'only the Manta\'s grays')
  assert.equal(data[0], 255, 'white where the picture does not reach')
  assert.throws(() => reader.fitBackground(rgba, 400, 201), { kind: 'damaged' })
  const { bytes, refusal } = reader.addBackgrounds({ at: 1, like: 0, name: 'Scan.png' }, [fitted, fitted])
  assert.equal(refusal, undefined)
  assert.equal(reader.open(bytes).pages.length, pages.length + 2)
  reader.open(landscape())
  assert.equal(reader.backgroundRefusal(0), 'unmeasured')
  assert.deepEqual(reader.addBackgrounds({ at: 0, like: 0, name: 'Scan.png' }, [fitted]), { refusal: 'unmeasured' })
})

let folder, page, pictures, turned

before(async () => {
  if (inBrave.skip) return
  ;({ folder, page } = await driveFakeCopy(extension, 'ink-pages-backgrounds-'))
  pictures = path.join(folder, 'pictures')
  fs.mkdirSync(pictures)
  fs.writeFileSync(path.join(pictures, 'Wide.png'), wide())
  fs.writeFileSync(path.join(pictures, 'Tall.png'), png(100, 300, () => [20, 20, 20]))
  fs.writeFileSync(path.join(pictures, 'Notes.png'), 'not a picture')
  for (let at = 0; at < MANY; at += 1) fs.copyFileSync(path.join(pictures, 'Wide.png'), path.join(pictures, `Page ${at + 1}.png`))
  turned = path.join(folder, 'Turned.note')
  fs.writeFileSync(turned, landscape())
})
after(() => leave(page, folder))

/** Runs `body` in the page with the extension's modules at hand, and gives back its value. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, store, fake] = await Promise.all(['library', 'store', 'destinations'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)
const held = async () => Uint8Array.from(await inPage('return fake.held()'))

/** The note of `file` opened from the stand-in, as `openOnStandIn` of driver.mjs opens it. Resolves its kept id. */
const opened = (file, options = {}) => openOnStandIn(page, file, { where: WHERE, ...options })

const ENTRY = "document.querySelector('#insert-menu [data-insert=backgrounds]')"
/** Opens Insert, and resolves the entry once the reader answered: whether it is dimmed, and its reason. */
async function entry() {
  await page.evaluate("document.getElementById('insert').click()")
  await page.until(`document.getElementById('insert-menu').matches(':popover-open') && !${ENTRY}.hasAttribute('aria-busy')`)
  return page.evaluate(`(() => {
    const item = ${ENTRY}
    const why = item.querySelector('.why')
    const describedBy = item.getAttribute('aria-describedby')
    return { dimmed: item.getAttribute('aria-disabled'), why: why.hidden ? null : why.textContent,
      described: describedBy ? document.getElementById(describedBy).textContent : null }
  })()`)
}

/** Chooses the entry and picks `names` of the pictures' folder in the system's dialog, then waits for the dialog. */
async function pick(names) {
  assert.equal((await entry()).dimmed, 'false')
  await page.evaluate(`${ENTRY}.click()`)
  const { result } = await page.send('Runtime.evaluate', { expression: "document.getElementById('backgrounds-file')" })
  await page.send('DOM.setFileInputFiles', { files: names.map((name) => path.join(pictures, name)), objectId: result.objectId })
  await page.until("document.getElementById('backgrounds').open")
}
const ready = () => page.until("document.getElementById('backgrounds-progress').hidden")
const count = () => page.evaluate("document.getElementById('backgrounds-count').textContent")
const pagesShown = () => page.evaluate("document.querySelectorAll('#pages .page').length")
const bar = () => page.evaluate("document.getElementById('bar').hidden ? '' : document.getElementById('bar-notice').textContent")

test('pictures picked are fitted as previews, a file that is no picture is named, and Add puts the chosen pages where asked, with one Undo (#340)', inBrave, async () => {
  const id = await opened(sample(STROKES).file)
  const original = await held()
  const before = reader.open(original).pages.length
  await pick(['Wide.png', 'Notes.png', 'Tall.png'])
  assert.equal(await page.evaluate("document.activeElement.id"), 'backgrounds-at', 'the focus starts on where the pages go')
  assert.equal(await page.evaluate("document.getElementById('backgrounds-at').value"), '1', 'after the page in view')
  await ready()
  assert.equal(await count(), COPY.backgroundsReady(2, 3))
  const rows = await page.evaluate(`[...document.querySelectorAll('#backgrounds-list li')].map((row) => ({
    text: row.textContent, box: row.querySelector('input')?.checked ?? null, shown: row.querySelector('img')?.naturalWidth ?? 0 }))`)
  assert.deepEqual(rows.map(({ text, box }) => [text, box]), [
    [COPY.backgroundPicture(0, 'Wide.png'), true], [COPY.backgroundUnread('Notes.png'), null], [COPY.backgroundPicture(2, 'Tall.png'), true]])
  await page.until("[...document.querySelectorAll('#backgrounds-list img')].every((one) => one.complete && one.naturalWidth === 224)")
  assert.equal(await page.evaluate("document.getElementById('backgrounds-go').textContent"), COPY.backgroundsGo(2))
  // Only the wide picture, before the first page.
  await page.evaluate("document.getElementById('backgrounds-pick-2').click()")
  assert.equal(await page.evaluate("document.getElementById('backgrounds-go').textContent"), COPY.backgroundsGo(1))
  await page.evaluate("(() => { const at = document.getElementById('backgrounds-at'); at.value = '0'; at.dispatchEvent(new Event('change')) })()")
  await page.evaluate("document.getElementById('backgrounds-go').click()")
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.backgroundsAdded(1, 0))}`)
  assert.equal(await page.evaluate("document.getElementById('backgrounds').open"), false)
  const added = await held()
  const now = reader.open(added).pages
  assert.equal(now.length, before + 1)
  assert.equal(await pagesShown(), before + 1, 'the page shows the new page')
  assert.equal(await inPage('return fake.saves()'), 1, 'one save')
  assert.equal(await inPage(`return (await library.noteOf(${JSON.stringify(id)})).hash`), sha256(added), 'the library keeps the new note')
  // The new page is the first one: the old first page's ink follows it.
  reader.open(original)
  const first = reader.elements(0).length
  reader.open(added)
  assert.equal(reader.elements(1).length, first)
  await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Add Pages'")

  await page.evaluate("document.getElementById('undo').click()")
  await page.until(`document.querySelectorAll('#pages .page').length === ${before}`)
  assert.equal(sha256(await held()), sha256(original), 'Undo put the note as it was back, byte for byte')
  await page.until("document.getElementById('redo').getAttribute('aria-label') === 'Redo Add Pages'")
})

test('Cancel in the middle of 100 pictures leaves the note as it was, and the page keeps answering meanwhile (#340)', inBrave, async () => {
  await opened(sample(STROKES).file)
  const original = sha256(await held())
  await pick(Array.from({ length: MANY }, (_, at) => `Page ${at + 1}.png`))
  await page.until("document.querySelectorAll('#backgrounds-list li').length >= 2")
  // The pictures are fitted away from the page's thread: it answers at once all along.
  const busy = await page.evaluate(`(async () => {
    let [most, last] = [0, performance.now()]
    for (const end = last + 1500; performance.now() < end;) {
      await new Promise((wake) => setTimeout(wake, 0))
      const now = performance.now()
      most = Math.max(most, now - last)
      last = now
    }
    return most
  })()`)
  assert.ok(busy < MOST_BUSY, `the page's thread was busy for ${busy} ms`)
  assert.match(await count(), new RegExp(`^Picture \\d+ of ${MANY}: Page \\d+\\.png$`))
  assert.equal(await page.evaluate("document.getElementById('backgrounds-go').disabled"), true, 'nothing to add before every picture is fitted')
  await page.press('Escape')
  await page.until("!document.getElementById('backgrounds').open")
  const rows = await page.evaluate("document.querySelectorAll('#backgrounds-list li').length")
  await new Promise((wake) => setTimeout(wake, 500))
  assert.equal(await page.evaluate("document.querySelectorAll('#backgrounds-list li').length"), rows, 'no picture is fitted after Cancel')
  assert.equal(sha256(await held()), original)
  assert.equal(await inPage('return fake.saves()'), 0)
  assert.equal(await bar(), '')

  // Cancel once the previews are ready changes nothing either.
  await pick(['Wide.png'])
  await ready()
  await page.evaluate("document.getElementById('backgrounds-cancel').click()")
  await page.until("!document.getElementById('backgrounds').open")
  assert.equal(sha256(await held()), original)
  assert.equal(await inPage('return fake.saves()'), 0)
})

test('the entry is dimmed with the reason beside a landscape page, with edits waiting and on a note of this computer (#340)', inBrave, async () => {
  await opened(turned)
  assert.deepEqual(await entry(), { dimmed: 'true', why: COPY.backgroundRefusals.unmeasured, described: COPY.backgroundRefusals.unmeasured })
  await page.evaluate("globalThis.chosen = 0; document.getElementById('backgrounds-file').click = () => { globalThis.chosen += 1 }")
  await page.evaluate(`${ENTRY}.click()`)
  assert.equal(await page.evaluate('globalThis.chosen'), 0, 'a dimmed entry picks nothing')
  await page.press('Escape')

  const id = await opened(sample(STROKES).file)
  reader.open(sample(STROKES).bytes)
  const target = reader.target(0, [])
  await inPage(`await fake.plan({ off: true })
    const view = await import('./page.js')
    const kept = await library.noteOf(${JSON.stringify(id)})
    await view.edit({ note: kept.id, base: kept.hash, target: ${JSON.stringify(target)}, change: { insert: [{ kind: 'stroke', points: [[100, 100], [400, 140]], penColor: 0, thickness: 400 }] } })`)
  assert.deepEqual(await entry(), { dimmed: 'true', why: COPY.backgroundsWait, described: COPY.backgroundsWait })
  await page.press('Escape')

  await opened(sample(STROKES).file, { route: 'computer' })
  const said = COPY.backgroundsFailure('computer', { name: `${STROKES}.note`, route: 'computer' })
  assert.deepEqual(await entry(), { dimmed: 'true', why: said, described: said })
  await page.press('Escape')
})

test('with editing off, Add asks first, and Cancel there keeps the dialog and writes nothing (#340)', inBrave, async () => {
  await opened(sample(STROKES).file, { editing: false })
  const original = sha256(await held())
  await pick(['Wide.png'])
  await ready()
  await page.evaluate("document.getElementById('backgrounds-go').click()")
  await page.until("document.getElementById('editing').open")
  await page.evaluate("document.getElementById('editing').close('cancel')")
  await page.until("!document.getElementById('editing').open")
  await new Promise((wake) => setTimeout(wake, 300))
  assert.equal(await page.evaluate("document.getElementById('backgrounds').open"), true, 'the previews stay')
  assert.equal(sha256(await held()), original)
  await page.evaluate("document.getElementById('backgrounds-cancel').click()")
  await page.until("!document.getElementById('backgrounds').open")
})

test('a note changed on the tablet meanwhile is not replaced, and the bar says so (#340)', inBrave, async () => {
  await opened(sample(STROKES).file)
  await pick(['Wide.png'])
  await ready()
  const theirs = sample('blank').bytes
  await inPage(`await fake.hold(${JSON.stringify([...theirs])})`)
  const before = await pagesShown()
  await page.evaluate("document.getElementById('backgrounds-go').click()")
  await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.backgroundsFailure('changed', { name: `${STROKES}.note`, route: 'fake' }))}`)
  assert.equal(sha256(await held()), sha256(theirs), 'what the tablet has stays')
  assert.equal(await pagesShown(), before)
})

// Insert a picture, the Insert button, and Paste on the page in view (#264, #919, #881). In Node, the core's place rule
// through the reader, the safe area against its owner, and the tablet's form of an insert; then the page in a real,
// headless Brave with a throwaway profile, on a copy of the build with test/fake-destination.js in place of
// destinations.js, as select.test.mjs runs it: nothing connects anywhere. One test for each criterion of the three
// issues that this delivery reaches.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/insert.test.mjs
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import zlib from 'node:zlib'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY, insertKind } from '../copy.js'
import { EDIT_LIMITS } from '../edit-limits.js'
import { helperRequest } from '../helper-request.js'
import { connectionOver } from '../paired.js'
import { MOST_CHANGE } from '../queue.js'
import { Reader } from '../reader.js'
import { limitRefusal } from '../tablet.js'
import { catchDownloads, clearData, downloadsOf, driveFakeCopy, leave, stateOf } from './driver.mjs'
import { sample, UNKNOWN_PART, WITH_WORDS, withUnknownPart } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 180_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** A note of two pages of strokes, and one of another model than the Manta (#923). */
const [STROKES, NOMAD] = ['keywords-tablet', 'nomad']
/** The narrowest width the renders draw (renders.mjs). */
const NARROWEST = { width: 320, height: 640 }
const WIDE = { width: 1200, height: 800 }
/** The page's size of a Manta note, in page pixels. */
const MANTA = { width: 1920, height: 2560 }
/** The most an inserted picture's PNG may be as base64, as page.js keeps under the size limit of one edit. */
const MOST_PICTURE = MOST_CHANGE - 16 * 1024
/** The 16 greys of the Manta's screen: each a multiple of 17. */
const GREY_STEP = 17
const WAIT = 20_000
const LOOK_AGAIN = 20

// MARK: Pictures for the tests, made here

const RGBA = 4
const OPAQUE = 255
/** A PNG of `width` by `height` RGBA pixels, each `colour(x, y)`: [red, green, blue]. */
function png(width, height, colour) {
  const lines = Buffer.alloc((width * RGBA + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const start = y * (width * RGBA + 1)
    for (let x = 0; x < width; x += 1) Buffer.from([...colour(x, y), OPAQUE]).copy(lines, start + 1 + x * RGBA)
  }
  const chunk = (type, data) => {
    const typed = Buffer.concat([Buffer.from(type), data])
    const length = Buffer.alloc(RGBA)
    length.writeUInt32BE(data.length)
    const check = Buffer.alloc(RGBA)
    check.writeUInt32BE(zlib.crc32(typed))
    return Buffer.concat([length, typed, check])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, RGBA)
  header.set([8, 6, 0, 0, 0], 2 * RGBA)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(lines)), chunk('IEND', Buffer.alloc(0))])
}

/** The pictures the tests insert, written once to a folder of their own. */
const PICTURES = {
  // Colour, so the tones the page sends are the Manta's and not the file's.
  small: { width: 400, height: 300, colour: (x, y) => [x % 256, y % 256, 200] },
  // Wider than half a page: made smaller to fit the page.
  wide: { width: 2000, height: 1500, colour: (x) => [x % 256, 90, 40] },
  // Noise, which no PNG makes small: made smaller to fit one edit.
  noise: { width: 1000, height: 2400, colour: (x, y) => { const v = crypto.createHash('md5').update(`${x},${y}`).digest()[0]; return [v, v, v] } },
}
let pictures = null

// MARK: In Node

test('the reader places a picture by the core\'s rule: where it was dropped, else in the middle of the page that fills more of the view', needsBuild, () => {
  reader.open(sample(STROKES).bytes)
  const seen = [
    { page: 0, seen: { left: 0, top: 1800, right: 1920, bottom: 2560 }, area: 300 },
    { page: 1, seen: { left: 0, top: 0, right: 1920, bottom: 1400 }, area: 700 },
  ]
  assert.deepEqual(reader.place({ seen, width: 400, height: 300 }), { page: 1, box: { left: 760, top: 550, right: 1160, bottom: 850 } })
  assert.deepEqual(reader.place({ seen, at: { page: 0, x: 960, y: 1000 }, width: 400, height: 300 }),
    { page: 0, box: { left: 760, top: 850, right: 1160, bottom: 1150 } })
  assert.equal(reader.place({ seen: [], width: 400, height: 300 }), null, 'no page seen')
})

test('#351: the reader lists every shape and the table, each with its words, and places each one in the safe area', needsBuild, () => {
  reader.open(sample(STROKES).bytes)
  const ids = reader.shapes()
  assert.equal(ids.at(-1), 'table')
  assert.ok(ids.length > 7, 'more shapes than the line, arrow, rectangle and ellipse')
  for (const id of ids) assert.ok(COPY.inserts[id], `${id} has its words`)
  const seen = [{ page: 0, seen: { left: 0, top: 0, right: 1920, bottom: 2560 }, area: 1 }]
  for (const id of ids.filter((one) => one !== 'table')) {
    const placed = reader.shape({ seen, id })
    assert.equal(placed.page, 0, id)
    assert.equal(placed.elements.length, 1, id)
    assert.equal(placed.elements[0].kind, 'stroke', id)
    for (const [x, y] of placed.elements[0].points) assert.ok(x >= 128 && x <= 1920 - 128 && y >= 0 && y <= 2560 - 116, `${id} stays in the safe area`)
  }
  assert.equal(reader.shape({ seen: [], id: 'star' }), null, 'no page seen')
})

test('#351: a table is one line for each edge of an equal cell, up to the limit of one edit, else nothing', needsBuild, () => {
  reader.open(sample(STROKES).bytes)
  const seen = [{ page: 0, seen: { left: 0, top: 0, right: 1920, bottom: 2560 }, area: 1 }]
  const { elements } = reader.shape({ seen, id: 'table', rows: 3, columns: 4 })
  assert.equal(elements.length, 4 + 5)
  const across = elements.slice(0, 4).map(({ points }) => points[0][1])
  const down = elements.slice(4).map(({ points }) => points[0][0])
  for (const lines of [across, down]) assert.equal(new Set(lines.slice(1).map((at, index) => at - lines[index])).size, 1, 'equal cells')
  const most = EDIT_LIMITS.elements.most
  assert.equal(reader.shape({ seen, id: 'table', rows: 1, columns: most - 3 }).elements.length, most)
  for (const asked of [{ rows: 0, columns: 2 }, { rows: 2, columns: 0 }, { rows: 1, columns: most - 2 }]) {
    assert.equal(reader.shape({ seen, id: 'table', ...asked }), null, JSON.stringify(asked))
  }
})

test('the safe area a picture keeps to is the one ink-core owns (#577)', needsBuild, () => {
  const owner = fs.readFileSync(path.join(import.meta.dirname, '../../../../packages/ink-core/src/pageArea.ts'), 'utf8')
  const value = (name) => Number(new RegExp(`export const ${name} = (\\d+);`).exec(owner)?.[1])
  const [bar, band, clearance] = ['PAGE_BAR_PX', 'TOOLBAR_PX', 'TOOLBAR_CLEARANCE_PX'].map(value)
  assert.ok([bar, band, clearance].every(Number.isInteger), 'pageArea.ts names its three values')
  reader.open(sample(STROKES).bytes)
  const corner = reader.place({ seen: [], at: { page: 0, x: 0, y: MANTA.height }, width: 100, height: 100 })
  assert.deepEqual([corner.box.left, corner.box.bottom], [band + clearance, MANTA.height - bar])
  const other = reader.place({ seen: [], at: { page: 0, x: MANTA.width, y: 0 }, width: 100, height: 100 })
  assert.deepEqual([other.box.right, other.box.top], [MANTA.width - band - clearance, 0])
})

test('the tablet writes an insert as one insertElements of the new pictures, with their PNG, on the page the queue aimed', async () => {
  const asked = []
  const connection = connectionOver(async (request) => {
    asked.push(request)
    return { json: { status: 200, ok: true } }
  }, { get: async () => ({ off: false }) })
  const note = { id: 'n', name: 'Plans', route: 'tablet', where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const insert = [{ kind: 'picture', rect: { left: 1, top: 2, right: 3, bottom: 4 }, png: 'iVBORw0KGgo=' }]
  const sent = await connection.send({ key: 'k', base: '0'.repeat(64), note, aimed: { page: 1, elements: [] }, change: { insert } })
  assert.deepEqual(sent, { applied: true })
  assert.deepEqual(asked[0].args.ops, [{ op: 'insertElements', page: 1, elements: insert }])
  assert.equal(asked[0].args.path, note.where)
  // No aim, or an aim that names elements, is refused, and nothing leaves.
  for (const aimed of [undefined, { page: 1, elements: [3] }]) {
    assert.deepEqual(await connection.send({ key: 'k', base: '0'.repeat(64), note, aimed, change: { insert } }), { refused: 'invalid' })
  }
  assert.equal(asked.length, 1)
})

test('a paste of more elements than one change takes leaves as several insertElements, in order, in one request (#327)', () => {
  const stroke = (at) => ({ kind: 'stroke', points: [[at, 10], [at, 20]], penColor: 0, thickness: 400 })
  const insert = Array.from({ length: 130 }, (_, at) => stroke(at + 200))
  const note = { where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const { ops } = helperRequest({ insert }, { page: 2, elements: [] }, note)
  assert.deepEqual(ops.map(({ elements }) => elements.length), [64, 64, 2])
  assert.deepEqual(ops.flatMap(({ elements }) => elements), insert)
  assert.ok(ops.every(({ op, page }) => op === 'insertElements' && page === 2))
  assert.equal(limitRefusal({ path: note.where, ops }), null, 'no change names more than the tablet takes')
})

// MARK: The page, in Brave

let folder, page

before(async () => {
  pictures = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-pictures-'))
  for (const [name, { width, height, colour }] of Object.entries(PICTURES)) {
    fs.writeFileSync(path.join(pictures, `${name}.png`), png(width, height, colour))
  }
  if (inBrave.skip) return
  ;({ folder, page } = await driveFakeCopy(extension, 'ink-pages-insert-', [STROKES, NOMAD].map(sample)))
})
after(async () => {
  await leave(page, folder)
  fs.rmSync(pictures, { recursive: true, force: true })
})

const pictureFile = (name) => path.join(pictures, `${name}.png`)
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')

/** Runs `body` in the page with the extension's modules at hand. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue, fake, editing] = await Promise.all(
    ['library', 'queue', 'destinations', 'editing'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)

/** Waits until `holds()`, asked from here, resolves true. */
async function until(holds, what) {
  for (const end = Date.now() + WAIT; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN))) {
    if (await holds()) return
  }
  assert.fail(`never: ${what}; the page: ${await stateOf(page)}`)
}

/** Waits until `body`, run in the page, returns true. */
const eventually = (body, what) => until(() => inPage(`return (async () => { ${body} })()`), what)

/** Clears the extension's storage and starts again on its first screen, at `size`. */
async function fresh(size = WIDE) {
  await page.resize(size)
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
}

/**
 * Opens `name` as a note of the stand-in connection, with editing on. `held` makes the stand-in hold the note and
 * write each edit into it with the reader's writer, as the tablet does; else it is off, and each edit waits.
 * `beforeOpen`, run in the page, comes just before the note is chosen in the library.
 */
async function openEditable(name, { held = false, size = WIDE, beforeOpen = '' } = {}) {
  await fresh(size)
  await inPage(`
    await editing.turnOnEditing()
    const bytes = new Uint8Array(await (await fetch('${name}.note')).arrayBuffer())
    await library.keepNote({ name: '${name}.note', copy: new Blob([bytes]), hash: '${sha256(sample(name).bytes)}', words: [], route: 'fake', where: '/Note/Tests/Insert.note' })
    await fake.plan(${held ? '{ writes: true }' : '{ off: true }'})
    ${held ? 'await fake.hold(bytes)' : ''}`)
  await page.reload("document.querySelector('#kept .kept-note')")
  if (beforeOpen) await inPage(beforeOpen)
  await page.evaluate("document.querySelector('#kept .kept-note').click()")
  await page.until(`document.getElementById('name').textContent === '${name}.note'
    && [...document.querySelectorAll('.sheet > canvas')].some(({ width }) => width > 0)`)
}

/** Opens `name` from `file`, as a note of this computer, whose edits leave only as a downloaded copy (#683). */
async function openFile(name, file = sample(name).file) {
  await fresh()
  await page.choose(file)
  await page.until(`document.getElementById('name').textContent === '${name}.note'`)
}

/** Insert › Picture… with the file `name`, as the person picks it in the system's dialog. */
async function pick(name) {
  await page.evaluate("document.getElementById('insert').click()")
  await page.until("document.getElementById('insert-menu').matches(':popover-open')")
  await page.evaluate("document.querySelector('#insert-menu [data-insert=picture]').click()")
  const { result } = await page.send('Runtime.evaluate', { expression: "document.getElementById('picture')" })
  await page.send('DOM.setFileInputFiles', { files: [pictureFile(name)], objectId: result.objectId })
}

/** Pastes `items` as the system's paste does: `files`, pictures by name, and text by its type. */
const paste = ({ files = [], text = {} }) => page.evaluate(`(async () => {
  const data = new DataTransfer()
  for (const [type, value] of Object.entries(${JSON.stringify(text)})) data.setData(type, value)
  for (const [name, base64] of ${JSON.stringify(files.map((name) => [name, fs.readFileSync(pictureFile(name)).toString('base64')]))}) {
    data.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name + '.png', { type: 'image/png' }))
  }
  document.getElementById('pages').focus()
  document.getElementById('pages').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
})()`)

/** The waiting edits, as the queue keeps them. */
const waitingEdits = () => inPage('return queue.waitingEdits()')
const barSaid = (sentence) => page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(sentence)}`)
const boxes = (at) => page.evaluate(`document.querySelectorAll('.sheet')[${at}].querySelectorAll('.chosen .box').length`)
/** The one waiting insert, once the page kept it: its edit and its new picture. */
async function oneInsert() {
  await eventually('return (await queue.waitingEdits()).length === 1', 'the insert is kept')
  const [edit] = await waitingEdits()
  assert.equal(edit.effect, null)
  assert.deepEqual(edit.target.elements, [], 'an insert names its page alone')
  assert.equal(edit.change.insert.length, 1)
  return { edit, inserted: edit.change.insert[0] }
}

/** Whether `rect` lies in the page's safe area: past both toolbar bands and above the page bar (#577). */
const inSafeArea = ({ left, top, right, bottom }) => left >= 128 && right <= MANTA.width - 128 && top >= 0 && bottom <= MANTA.height - 116

/** The part of page `at` seen in the view, in page pixels, and how much of the view it fills. */
const seenOf = (at) => page.evaluate(`(() => {
  const sheet = document.querySelectorAll('.sheet')[${at}].getBoundingClientRect()
  const pane = document.getElementById('pages').getBoundingClientRect()
  const scale = ${MANTA.width} / sheet.width
  const [top, bottom] = [Math.max(sheet.top, pane.top), Math.min(sheet.bottom, pane.bottom)]
  const [left, right] = [Math.max(sheet.left, pane.left), Math.min(sheet.right, pane.right)]
  return { area: Math.max(right - left, 0) * Math.max(bottom - top, 0), top: (top - sheet.top) * scale, bottom: (bottom - sheet.top) * scale,
    left: (left - sheet.left) * scale, right: (right - sheet.left) * scale }
})()`)
const middle = ({ left, top, right, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2 })
/** The place's middle is the seen part's middle, but where the safe area holds it back. */
function assertMiddleOf(rect, seen) {
  const [place, wanted] = [middle(rect), middle(seen)]
  const [width, height] = [rect.right - rect.left, rect.bottom - rect.top]
  const held = (value, low, high) => Math.min(Math.max(value, low), high)
  assert.ok(Math.abs(place.x - held(wanted.x, 128 + width / 2, MANTA.width - 128 - width / 2)) <= 1, `${JSON.stringify(rect)} across ${JSON.stringify(seen)}`)
  assert.ok(Math.abs(place.y - held(wanted.y, height / 2, MANTA.height - 116 - height / 2)) <= 1, `${JSON.stringify(rect)} down ${JSON.stringify(seen)}`)
}

/** A digest of the drawn pixels of page `at`, to tell whether the page changed. */
const pageSum = (at) => page.evaluate(`(() => {
  const canvas = document.querySelectorAll('.sheet > canvas')[${at}]
  if (!canvas?.width) return null
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  let sum = 0
  for (let at = 0; at < data.length; at += 397) sum = (sum * 31 + data[at]) % 1000000007
  return sum
})()`)

/** Each pixel of the PNG `base64`, decoded by the browser: whether all are among the Manta's 16 greys. */
const allMantaGreys = (base64) => page.evaluate(`(async () => {
  const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(${JSON.stringify(base64)}), (c) => c.charCodeAt(0))], { type: 'image/png' }))
  const canvas = new OffscreenCanvas(picture.width, picture.height)
  const context = canvas.getContext('2d')
  context.drawImage(picture, 0, 0)
  const { data } = context.getImageData(0, 0, picture.width, picture.height)
  for (let at = 0; at < data.length; at += 4) {
    if (data[at] !== data[at + 1] || data[at] !== data[at + 2] || data[at] % ${GREY_STEP} !== 0) return false
  }
  return true
})()`)

/** The view's layout: the bar, each page and its paper, to show that nothing moved. */
const layout = () => page.evaluate("JSON.stringify([...document.querySelectorAll('header, .page, .sheet')].map((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return [x, y, width, height] }))")

test('#919: Insert lists every insert command, by mouse and by keyboard, at the narrowest width of the renders, and each one works', inBrave, async () => {
  await openEditable(STROKES, { size: NARROWEST })
  const button = await page.evaluate(`(() => {
    const { left, right, top, bottom } = document.getElementById('insert').getBoundingClientRect()
    return { left, right, top, bottom, width: innerWidth, height: innerHeight }
  })()`)
  assert.ok(button.left >= 0 && button.right <= button.width && button.bottom <= button.height && button.right > button.left, `Insert in reach: ${JSON.stringify(button)}`)
  // By mouse: the list holds Picture…, then the reader's shapes and the table (#351); typed text waits for #976; nothing says it is not available.
  await page.evaluate("document.getElementById('insert').click()")
  await page.until("document.getElementById('insert-menu').matches(':popover-open')")
  const names = await page.evaluate("[...document.querySelectorAll('#insert-menu [role=menuitem]')].map((item) => item.firstElementChild.textContent)")
  assert.deepEqual(names, ['picture', ...reader.shapes()].map((id) => COPY.inserts[id]))
  assert.equal(await page.evaluate("document.getElementById('insert').getAttribute('aria-expanded')"), 'true')
  assert.equal(await page.evaluate("document.querySelector('#insert-menu [role=menuitem]').getAttribute('aria-disabled')"), 'false')
  assert.doesNotMatch(await page.evaluate('document.body.innerText'), /not available/i)
  const menuBox = await page.evaluate("(() => { const { left, right } = document.getElementById('insert-menu').getBoundingClientRect(); return { left, right } })()")
  assert.ok(menuBox.left >= 0 && menuBox.right <= NARROWEST.width, `the menu stays in the window: ${JSON.stringify(menuBox)}`)
  await page.press('Escape')
  await page.until("!document.getElementById('insert-menu').matches(':popover-open') && document.activeElement.id === 'insert'")
  // By keyboard: Enter on Insert opens it on Picture…, and Enter there opens the system's dialog for a picture.
  await page.evaluate("globalThis.chosen = 0; document.getElementById('picture').click = () => { globalThis.chosen += 1 }")
  await page.press('Enter')
  await page.until("document.activeElement.dataset.insert === 'picture'")
  const [first, ...rest] = ['picture', ...reader.shapes()]
  for (const [key, id] of [['ArrowDown', rest[0]], ['End', rest.at(-1)], ['Home', first]]) {
    await page.press(key)
    assert.equal(await page.evaluate('document.activeElement.dataset.insert'), id, key)
  }
  await page.press('Enter')
  await page.until('globalThis.chosen === 1 && document.activeElement.id === \'insert\'')
  assert.equal(await page.evaluate("document.getElementById('picture').accept"), 'image/*')
})

test('#351: in a short window the Insert list stays inside it and scrolls, and a refused table marks its fields', inBrave, async () => {
  await openEditable(STROKES, { size: { width: 480, height: 300 } })
  await page.evaluate("document.getElementById('insert').click()")
  await page.until("document.getElementById('insert-menu').matches(':popover-open') && document.querySelector('#insert-menu [data-insert=table]')")
  const box = await page.evaluate("(() => { const menu = document.getElementById('insert-menu'); const { top, bottom } = menu.getBoundingClientRect(); return { top, bottom, scrolls: menu.scrollHeight > menu.clientHeight } })()")
  assert.ok(box.top >= 0 && box.bottom <= 300 && box.scrolls, `the list fits the window and scrolls: ${JSON.stringify(box)}`)
  await page.evaluate("document.querySelector('#insert-menu [data-insert=table]').click()")
  await page.until("document.getElementById('table').open")
  await page.evaluate("document.getElementById('table-rows').value = '60'; document.getElementById('table-go').click()")
  await page.until("document.getElementById('table-notice').textContent !== ''")
  assert.equal(await page.evaluate("document.getElementById('table-rows').getAttribute('aria-invalid')"), 'true')
  assert.equal(await page.evaluate('document.activeElement.id'), 'table-rows')
  assert.equal(await page.evaluate("document.getElementById('table').getAttribute('aria-describedby')"), 'table-detail')
})

test('#919: in a narrow window the note\'s place leaves first, and the page number stays', inBrave, async () => {
  await openEditable(STROKES, { size: NARROWEST })
  const parts = () => page.evaluate(`(() => {
    const place = document.getElementById('place').getBoundingClientRect()
    return [...document.querySelectorAll('#place span')].map((one) => {
      const { left, right, width } = one.getBoundingClientRect()
      return { part: one.className, text: one.textContent, shown: getComputedStyle(one).display !== 'none' && width > 0, whole: left >= place.left && right <= place.right + 0.5 }
    })
  })()`)
  const narrow = await parts()
  assert.deepEqual(narrow.map(({ part }) => part), ['number', 'where'])
  assert.deepEqual(narrow.find(({ part }) => part === 'number'), { part: 'number', text: 'Page 1 of 2', shown: true, whole: true })
  assert.equal(narrow.find(({ part }) => part === 'where').shown, false)
  await page.resize(WIDE)
  assert.ok((await parts()).every(({ shown, whole }) => shown && whole), 'a wide window shows the place')
  // A note of this computer with Find in use leaves less room beside the bar: at no width of the renders is a part cut.
  await openFile(STROKES)
  await page.evaluate("(() => { const box = document.getElementById('query'); box.value = 'plan'; box.dispatchEvent(new Event('input')) })()")
  await page.until("document.getElementById('count').textContent !== ''")
  for (const width of [NARROWEST.width, 768, 1200, 1600]) {
    await page.resize({ width, height: NARROWEST.height })
    const now = await parts()
    assert.ok(now.every(({ shown, whole }) => !shown || whole), `${width}: no part is cut, ${JSON.stringify(now)}`)
    assert.ok(now.find(({ part }) => part === 'number').shown, `${width}: the page number stays`)
  }
})

test('#919, #264: a read-only note keeps Insert and says why in its list, the page never moves, and a picture dropped there is refused with that reason', inBrave, async () => {
  const file = path.join(pictures, 'Unknown part.note')
  fs.writeFileSync(file, withUnknownPart(WITH_WORDS))
  await openFile('Unknown part', file)
  const why = COPY.readOnly({ problem: 'unknownPart', page: 1, part: UNKNOWN_PART })
  const before = await layout()
  await page.evaluate("document.getElementById('insert').click()")
  await page.until("document.getElementById('insert-menu').matches(':popover-open')")
  const item = await page.evaluate(`(() => {
    const item = document.querySelector('#insert-menu [role=menuitem]')
    return { disabled: item.getAttribute('aria-disabled'), why: document.getElementById(item.getAttribute('aria-describedby'))?.textContent }
  })()`)
  assert.deepEqual(item, { disabled: 'true', why })
  assert.equal(await layout(), before, 'the hint never moves the page')
  await page.evaluate("globalThis.chosen = 0; document.getElementById('picture').click = () => { globalThis.chosen += 1 }; document.querySelector('#insert-menu [role=menuitem]').click()")
  assert.equal(await page.evaluate('globalThis.chosen'), 0, 'nothing to pick on a read-only note')
  await page.press('Escape')
  await page.drop(pictureFile('small'))
  await barSaid(why)
  assert.deepEqual(await waitingEdits(), [])
})

test('#264, #683: a picture inserted in a note of this computer is in its downloaded copy, and the arrow keys say why it stays', inBrave, async () => {
  reader.open(sample(STROKES).bytes)
  const before = reader.elements(0)
  await openFile(STROKES)
  await page.until("[...document.querySelectorAll('.sheet > canvas')].some(({ width }) => width > 0)")
  await inPage('await editing.turnOnEditing()')
  await paste({ files: ['small'] })
  const { inserted } = await oneInsert()
  await page.until("document.querySelector('.chosen .box')")
  await page.press('ArrowRight')
  await barSaid(COPY.insertedWaits(true))
  await catchDownloads(page)
  await page.evaluate("document.getElementById('download').click(); document.querySelector('[data-download=note]').click()")
  await page.until('globalThis.downloads.length === 1')
  assert.equal(await page.evaluate("document.getElementById('unwritten').open"), false, 'the copy holds every edit')
  const [{ bytes }] = await downloadsOf(page)
  reader.open(new Uint8Array(bytes))
  const after = reader.elements(0)
  assert.equal(after.length, before.length + 1)
  assert.equal(after.at(-1).kind, 'picture')
  const { left, top } = after.at(-1).frame
  assert.ok(Math.abs(left - inserted.rect.left) <= 1 && Math.abs(top - inserted.rect.top) <= 1, JSON.stringify(after.at(-1).frame))
  assert.equal((await waitingEdits()).length, 1, 'the arrow keys kept no edit')
})

test('#264: a note of another model than the Manta keeps Insert and says why a picture cannot be added', inBrave, async () => {
  await openEditable(NOMAD)
  await page.evaluate("document.getElementById('insert').click()")
  await page.until("document.getElementById('insert-menu').matches(':popover-open')")
  assert.equal(await page.evaluate("document.querySelector('#insert-menu .why:not([hidden])').textContent"), COPY.insertCopyOnly(`${NOMAD}.note`))
  await page.press('Escape')
  await paste({ files: ['small'] })
  await barSaid(COPY.insertCopyOnly(`${NOMAD}.note`))
  assert.deepEqual(await waitingEdits(), [])
})

test('#264: a picture picked lands in the middle of the page in view, in the Manta\'s tones and in its safe area, drawn at once, selected, and Undo takes it back', inBrave, async () => {
  await openEditable(STROKES)
  const seen = await seenOf(0)
  const untouched = await pageSum(0)
  await pick('small')
  const { edit, inserted } = await oneInsert()
  reader.open(sample(STROKES).bytes)
  assert.deepEqual(edit.target, reader.target(0, []))
  assert.equal(inserted.kind, 'picture')
  assert.deepEqual([inserted.rect.right - inserted.rect.left, inserted.rect.bottom - inserted.rect.top], [PICTURES.small.width, PICTURES.small.height])
  assert.ok(inSafeArea(inserted.rect))
  assertMiddleOf(inserted.rect, seen)
  assert.ok(await allMantaGreys(inserted.png), 'the colour picture is sent in the Manta\'s greys')
  // Drawn at once, before anything is sent, and selected.
  await until(async () => (await pageSum(0)) !== untouched, 'the page shows the picture')
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 1")
  assert.equal(await page.evaluate("document.getElementById('selection-said').textContent"), COPY.pictureInserted(0))
  // The picture is drawn before the edit is kept, and Undo names the edit once it is.
  await page.until(`document.getElementById('undo').getAttribute('aria-label') === ${JSON.stringify(COPY.undo('Insert Picture'))}`)
  // Undo takes it off the queue, and the page is drawn as it was.
  await page.evaluate("document.getElementById('undo').click()")
  await eventually('return (await queue.waitingEdits()).length === 0', 'Undo took the insert back')
  await until(async () => (await pageSum(0)) === untouched, 'the page is drawn as it was')
})

test('#264: a picture dropped on a page lands where it was dropped, kept in the safe area', inBrave, async () => {
  await openEditable(STROKES)
  // The drop is at the middle of the view: the place on the page under it, in page pixels.
  const under = await page.evaluate(`(() => {
    const [x, y] = [innerWidth / 2, innerHeight / 2]
    const sheet = [...document.querySelectorAll('.sheet')].find((one) => { const b = one.getBoundingClientRect(); return y >= b.top && y < b.bottom })
    const box = sheet.getBoundingClientRect()
    return { page: [...document.querySelectorAll('.sheet')].indexOf(sheet), x: (x - box.left) * ${MANTA.width} / box.width, y: (y - box.top) * ${MANTA.height} / box.height }
  })()`)
  await page.drop(pictureFile('small'))
  const { edit, inserted } = await oneInsert()
  reader.open(sample(STROKES).bytes)
  assert.deepEqual(edit.target, reader.target(under.page, []))
  const wanted = reader.place({ seen: [], at: under, width: PICTURES.small.width, height: PICTURES.small.height })
  for (const side of ['left', 'top', 'right', 'bottom']) assert.ok(Math.abs(inserted.rect[side] - wanted.box[side]) <= 1, side)
  assert.ok(inSafeArea(inserted.rect))
  await page.until(`document.querySelectorAll('.sheet')[${under.page}].querySelectorAll('.chosen .box').length === 1`)
})

test('#264: a picture too large for the page or for one edit is made smaller, and the bar says its new size', inBrave, async () => {
  await openEditable(STROKES)
  await pick('wide')
  const { inserted: wide } = await oneInsert()
  const [width, height] = [wide.rect.right - wide.rect.left, wide.rect.bottom - wide.rect.top]
  assert.deepEqual([width, height], [MANTA.width / 2, MANTA.width / 2 * PICTURES.wide.height / PICTURES.wide.width])
  await barSaid(COPY.pictureSmaller(width, height, false))
  await openEditable(STROKES)
  await pick('noise')
  const { inserted: noise } = await oneInsert()
  assert.ok(noise.png.length <= MOST_PICTURE, `${noise.png.length} bytes of base64 fit one edit`)
  const [small, tall] = [noise.rect.right - noise.rect.left, noise.rect.bottom - noise.rect.top]
  assert.ok(small < PICTURES.noise.width && Math.abs(tall / small - PICTURES.noise.height / PICTURES.noise.width) < 0.02, `${small} × ${tall} keeps its aspect`)
  await barSaid(COPY.pictureSmaller(small, tall, true))
  assert.ok(inSafeArea(noise.rect))
})

test('#264: the inserted picture goes through the one queue, the stand-in writes it with the shared writer, and it stays selected on the copy that comes back', inBrave, async () => {
  await openEditable(STROKES, { held: true })
  await pick('small')
  await eventually(`const [note] = await library.listNotes()
    return (await fake.order()).length === 1 && (await queue.waitingEdits()).length === 0 && !note.stale && document.getElementById('pages').dataset.copy === note.hash`, 'the insert is applied and read again')
  const [key] = await inPage('return fake.order()')
  const sent = await inPage(`return fake.sentOf('${key}')`)
  assert.deepEqual(sent.aimed, { page: 0, elements: [] })
  assert.equal(sent.change.insert.length, 1)
  const held = new Uint8Array(await inPage('return fake.held()'))
  reader.open(held)
  const added = reader.elements(0).at(-1)
  assert.equal(added.kind, 'picture')
  for (const side of ['left', 'top']) assert.equal(added.frame[side], sent.change.insert[0].rect[side], side)
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 1")
  assert.equal(await boxes(0), 1, 'the picture stays selected, by its number on the new copy')
})

/** Holds the library's words in the page, so the copy that opening a note keeps waits, as on a slow computer. */
const HOLD_WORDS = `globalThis.holding = true
  await new Promise((started) => { void import('./store.js').then(({ answer, transaction }) =>
    transaction(['words'], 'readwrite', async ({ words }) => {
      started()
      while (globalThis.holding) await answer(words.count())
    })) })`
const barNotice = () => page.evaluate("document.getElementById('bar-notice').textContent")

test('#1010: a picture inserted while the note just opened is still being kept waits for its copy, and is never refused as not kept', inBrave, async () => {
  // CI met the refusal on a slow runner, after the note showed and before its copy was written.
  await openEditable(STROKES, { beforeOpen: HOLD_WORDS })
  await pick('small')
  // A wait past QUIET_WAIT says the note is still opening.
  await page.until(`document.getElementById('opening').textContent === ${JSON.stringify(COPY.opening(`${STROKES}.note`))}`)
  const notKept = COPY.libraryFailure('notKept', `${STROKES}.note`)
  assert.notEqual(await barNotice(), notKept)
  assert.deepEqual(await waitingEdits(), [], 'nothing is made before the copy is kept')
  await inPage('globalThis.holding = false')
  await eventually('return (await queue.waitingEdits()).length === 1', 'the insert is made once the copy is kept')
  assert.notEqual(await barNotice(), notKept)
  assert.equal(await page.evaluate("document.getElementById('opening').textContent"), '')
})

test('#1010: an edit that waits for the copy of a note is dropped without a word when another note opens meanwhile', inBrave, async () => {
  await openEditable(STROKES, { beforeOpen: HOLD_WORDS })
  await pick('small')
  // The library is held, so nothing else is asked of it.
  await page.choose(sample(NOMAD).file, 'file', { reopen: true })
  await page.until(`document.getElementById('name').textContent === '${NOMAD}.note'`)
  await inPage('globalThis.holding = false')
  await eventually(`return (await library.listNotes()).length === 2`, 'the second note is kept too')
  assert.notEqual(await barNotice(), COPY.libraryFailure('notKept', `${STROKES}.note`))
  assert.deepEqual(await waitingEdits(), [], 'the picture meant for the first note is not made on any note')
})

test('#881: a picture pasted with two pages in view lands on the one that fills more of the view, in the middle of what is seen of it', inBrave, async () => {
  await openEditable(STROKES)
  for (const [more, share] of [[1, 0.3], [0, 0.7]]) {
    // Page 1's top is `share` of the way down the view: page 2 fills more of it at 0.3, page 1 at 0.7.
    await page.evaluate(`(() => {
      const pages = document.getElementById('pages')
      const second = document.querySelectorAll('.page')[1].querySelector('.sheet')
      pages.scrollTo({ top: pages.scrollTop + second.getBoundingClientRect().top - pages.getBoundingClientRect().top - ${share} * pages.clientHeight, behavior: 'instant' })
    })()`)
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))')
    const [first, second] = [await seenOf(0), await seenOf(1)]
    assert.ok(first.area > 0 && second.area > 0, 'two pages in view')
    assert.equal(first.area > second.area ? 0 : 1, more)
    const before = (await waitingEdits()).length
    await paste({ files: ['small'] })
    await eventually(`return (await queue.waitingEdits()).length === ${before + 1}`, 'the paste is kept')
    const { target, change: { insert: [inserted] } } = (await waitingEdits()).at(-1)
    reader.open(sample(STROKES).bytes)
    assert.deepEqual(target, reader.target(more, []), `on page ${more + 1}`)
    assertMiddleOf(inserted.rect, more === 0 ? first : second)
    assert.ok(inSafeArea(inserted.rect))
    await page.until(`document.querySelectorAll('.sheet')[${more}].querySelectorAll('.chosen .box').length === 1`)
  }
})

test('#881: text, a selection Ink Pages cut, and an empty clipboard say what cannot be pasted, and change nothing', inBrave, async () => {
  await openEditable(STROKES)
  const untouched = await pageSum(0)
  const cut = '<meta charset="utf-8"><img data-ink-pages="ink" alt="" src="data:image/png;base64,iVBORw0KGgo=">'
  for (const [what, sentence] of [[{ text: { 'text/plain': 'a line' } }, COPY.pasteText],
    [{ files: ['small'], text: { 'text/html': cut } }, COPY.pasteCut], [{}, COPY.pasteNothing]]) {
    await paste(what)
    await barSaid(sentence)
    assert.deepEqual(await waitingEdits(), [], sentence)
    assert.equal(await pageSum(0), untouched)
    await page.evaluate("document.getElementById('dismiss').click()")
  }
  // A field keeps its own paste.
  await page.evaluate(`(() => {
    const data = new DataTransfer()
    data.setData('text/plain', 'plan')
    document.getElementById('query').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })()`)
  assert.equal(await page.evaluate("document.getElementById('bar').hidden"), true)
})

/** Insert › `id` by the mouse, as the menu lists it. */
async function insertFromMenu(id) {
  await page.evaluate("document.getElementById('insert').click()")
  await page.until("document.getElementById('insert-menu').matches(':popover-open') && document.querySelector('#insert-menu [data-insert=table]')")
  await page.evaluate(`document.querySelector('#insert-menu [data-insert=${id}]').click()`)
}

test('#351: a shape from Insert lands in the middle of the page in view as one edit of one stroke, drawn at once, and one Undo takes it back', inBrave, async () => {
  await openEditable(STROKES)
  const untouched = await pageSum(0)
  await insertFromMenu('star')
  const { edit, inserted } = await oneInsert()
  assert.equal(inserted.kind, 'stroke')
  assert.deepEqual(edit.target.elements, [])
  assert.ok(inserted.points.every(([x, y]) => x >= 128 && x <= MANTA.width - 128 && y >= 0 && y <= MANTA.height - 116))
  await until(async () => (await pageSum(0)) !== untouched, 'the page shows the star')
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.shapeInserted(COPY.inserts.star, 0))}`)
  await page.until(`document.getElementById('undo').getAttribute('aria-label') === ${JSON.stringify(COPY.undo('Insert Ink'))}`)
  await page.evaluate("document.getElementById('undo').click()")
  await eventually('return (await queue.waitingEdits()).length === 0', 'one Undo took the shape back')
  await until(async () => (await pageSum(0)) === untouched, 'the page is drawn as it was')
})

test('#351: Table asks for rows and columns, makes equal cells in one edit, refuses more lines than one edit holds, and Cancel changes nothing', inBrave, async () => {
  await openEditable(STROKES)
  await insertFromMenu('table')
  await page.until("document.getElementById('table').open")
  assert.equal(await page.evaluate("document.activeElement.id"), 'table-rows')
  // More lines than one edit holds: refused in the dialog, which stays open, and nothing is kept.
  const most = EDIT_LIMITS.elements.most
  await page.evaluate(`document.getElementById('table-rows').value = '${most}'; document.getElementById('table-go').click()`)
  await page.until(`document.getElementById('table-notice').textContent === ${JSON.stringify(COPY.tableTooMany(most))}`)
  assert.equal(await page.evaluate("document.getElementById('table').open"), true)
  await page.evaluate("document.getElementById('table-rows').value = '2'; document.getElementById('table-columns').value = '3'; document.getElementById('table-go').click()")
  const { inserted } = await (async () => {
    await eventually('return (await queue.waitingEdits()).length === 1', 'the table is kept')
    const [edit] = await waitingEdits()
    return { edit, inserted: edit.change.insert }
  })()
  assert.equal(inserted.length, 3 + 4, 'a line for each edge of 2 by 3 cells')
  assert.equal(await page.evaluate("document.getElementById('table').open"), false)
  // Cancel keeps nothing.
  await insertFromMenu('table')
  await page.until("document.getElementById('table').open")
  await page.evaluate("document.getElementById('table-cancel').click()")
  await page.until("!document.getElementById('table').open")
  assert.equal((await waitingEdits()).length, 1)
})

test('#351: an insert of pen strokes, a shape or a table, is named Insert Ink and only a picture Insert Picture', () => {
  assert.equal(COPY.undo(COPY.editName(null, insertKind([{ kind: 'stroke' }]))), 'Undo Insert Ink')
  assert.equal(COPY.undo(COPY.editName(null, insertKind([{ kind: 'picture' }]))), 'Undo Insert Picture')
  assert.equal(COPY.editName(null, true), 'Insert Picture', 'a history kept before the kind was named')
})

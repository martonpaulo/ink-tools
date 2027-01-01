// Select, move and right-click on a page as in common editors (#898). In Node, the reader's elements and
// the tablet's form of a move; then the page in a real, headless Brave with a throwaway profile, on a copy of
// the build with test/fake-destination.js in place of destinations.js, as aim.test.mjs runs it: nothing
// connects anywhere. One test for each criterion of the issue, and the read-only note that says why nothing moves.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/select.test.mjs
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { CONNECTIONS, COPY } from '../copy.js'
import { connectionOver } from '../paired.js'
import { Reader } from '../reader.js'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
import { clearData, driveFakeCopy, leave, stateOf } from './driver.mjs'
import { sample, samples, WITH_WORDS, withRecord } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** A note of four pages whose first holds a text box and a picture, and one of two pages of strokes. */
const [AREAS, STROKES] = ['content', 'keywords-tablet']
/** A note whose first page holds three strokes one under the other: a line, a rectangle and an ellipse (#1010). */
const SHAPES = 'shapes-tablet'
/** Marquees on SHAPES, in page pixels: over the line and the rectangle, over the line alone, over the ellipse alone. */
const OVER_TWO = [{ x: 150, y: 250 }, { x: 750, y: 650 }]
const OVER_LINE = [{ x: 150, y: 250 }, { x: 750, y: 450 }]
const OVER_ELLIPSE = [{ x: 240, y: 1050 }, { x: 660, y: 1350 }]
const KINDS = ['stroke', 'picture', 'textBox']
/** How far a drag goes, in CSS pixels: well past the 4 that make a press a drag. */
const DRAG = { x: 60, y: 40 }
const STEPS = 6
/** The smallest view the renders draw (renders.mjs, SIZES), in CSS pixels at two device pixels each. */
const SMALLEST = { width: 320, height: 640, scale: 2 }
const WAIT = 20_000
const LOOK_AGAIN = 20

// MARK: The reader, in Node

test('every element of every sample comes from the reader with its number, its frame and its kind, and the frame is what a target names', needsBuild, () => {
  let named = 0
  for (const { name, bytes } of samples) {
    let pages
    try {
      ({ pages } = reader.open(bytes))
    } catch {
      continue
    }
    for (const page of pages.keys()) {
      let elements
      try {
        elements = reader.elements(page)
      } catch (error) {
        assert.equal(error.kind, 'damaged', `${name} page ${page + 1}`)
        continue
      }
      assert.equal(new Set(elements.map(({ number }) => number)).size, elements.length, `${name} page ${page + 1}: one number each`)
      for (const { number, frame, kind } of elements) {
        assert.ok(Number.isInteger(number) && number > 0, `${name}: ${number}`)
        assert.ok(KINDS.includes(kind), kind)
        const target = reader.target(page, [number])
        // A page with no id, or two elements with one box, has no target (#892).
        if (target) assert.deepEqual(target.elements, [frame], `${name} page ${page + 1} element ${number}`)
        named += 1
      }
    }
  }
  assert.ok(named > 500, `${named} elements`)
})

test('a click takes the topmost element under it, Shift adds or takes out, empty paper clears; Select All takes the page', needsBuild, () => {
  reader.open(sample(AREAS).bytes)
  const [text, picture] = reader.elements(0)
  const middle = ({ frame }) => ({ x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 })
  const click = (element, adding, selection) => reader.click({ page: 0, ...middle(element), tolerance: 8, adding, selection })
  const one = click(picture, false, { page: null, ids: [] })
  assert.deepEqual(one, { selection: { page: 0, ids: [picture.number] }, hit: picture.number })
  const both = click(text, true, one.selection)
  assert.deepEqual(both.selection, { page: 0, ids: [text.number, picture.number].sort((a, b) => a - b) })
  assert.deepEqual(click(text, true, both.selection).selection, one.selection)
  assert.deepEqual(reader.click({ page: 0, x: 1, y: 1, tolerance: 8, adding: false, selection: both.selection }),
    { selection: { page: null, ids: [] }, hit: null })
  assert.deepEqual(reader.selectAll(0), both.selection)
  assert.deepEqual(reader.selectAll(1), { page: null, ids: [] }, 'a page with nothing on it')
})

test('a marquee selects what it touches on its page, in any direction, and with Shift adds to the selection (#1010)', needsBuild, () => {
  reader.open(sample(SHAPES).bytes)
  const [line, rectangle, ellipse] = reader.elements(0).map(({ number }) => number)
  const none = { page: null, ids: [] }
  const marquee = ([from, to], adding, selection) => reader.rectangle({ page: 0, left: from.x, top: from.y, right: to.x, bottom: to.y, adding, selection })
  assert.deepEqual(marquee(OVER_TWO, false, none), { page: 0, ids: [line, rectangle] })
  assert.deepEqual(marquee([...OVER_TWO].reverse(), false, none), { page: 0, ids: [line, rectangle] }, 'drawn up and to the left')
  const one = marquee(OVER_ELLIPSE, false, none)
  assert.deepEqual(one, { page: 0, ids: [ellipse] })
  assert.deepEqual(marquee(OVER_LINE, true, one), { page: 0, ids: [line, ellipse] })
  assert.deepEqual(marquee(OVER_LINE, false, one), { page: 0, ids: [line] })
  // Inside the rectangle's box but away from its ink: nothing is touched, and the selection clears.
  assert.deepEqual(marquee([{ x: 350, y: 700 }, { x: 550, y: 800 }], false, one), none)
  assert.throws(() => reader.rectangle({ page: 0, left: 'not a number' }), (error) => error.kind === 'damaged')
})

test('Align and Distribute give each element its exact place, from the core, and too few elements give none (#336)', needsBuild, () => {
  reader.open(sample(SHAPES).bytes)
  const boxes = [
    { left: 100, top: 200, right: 300, bottom: 260 }, { left: 400, top: 500, right: 451, bottom: 905 }, { left: 600, top: 300, right: 700, bottom: 400 },
  ]
  const answer = reader.arrange({ boxes })
  assert.deepEqual(Object.keys(answer).sort(), ['bottom', 'center', 'horizontally', 'left', 'middle', 'right', 'top', 'vertically'])
  const placed = (name) => boxes.map((box, at) => ({ left: box.left + answer[name][at][0], top: box.top + answer[name][at][1] }))
  assert.deepEqual(placed('left').map(({ left }) => left), [100, 100, 100])
  assert.deepEqual(placed('center').map(({ left }) => left), [300, 374, 350])
  assert.deepEqual(placed('middle').map(({ top }) => top), [522, 350, 502])
  assert.deepEqual(placed('horizontally').map(({ left }) => left), [100, 424, 600])
  assert.deepEqual(placed('vertically').map(({ top }) => top), [200, 500, 330])
  const two = reader.arrange({ boxes: boxes.slice(0, 2) })
  assert.ok(Array.isArray(two.left))
  assert.equal(two.horizontally, null, 'two elements cannot be distributed')
  assert.equal(reader.arrange({ boxes: boxes.slice(0, 1) }).left, null, 'one element has nothing to align with')
})

test('the grid takes its step from the page\'s template, else the registry\'s, and the rulers count the page\'s millimeters (#336)', needsBuild, () => {
  // TemplateTests' note: a blank page, a 5 mm dot page and an 8 mm ruled page.
  reader.open(sample('templates').bytes)
  const registry = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../../../registry/items/notefile.json'), 'utf8'))
  const { defaultStepMillimeters } = registry.items.find(({ id }) => id === 'notefile.page-grid').values
  const grids = [0, 1, 2].map((page) => reader.grid(page))
  assert.deepEqual(grids.map(({ millimeters, fromTemplate }) => [millimeters, fromTemplate]), [[defaultStepMillimeters, false], [5, true], [8, true]])
  // 300 dots per inch: the Manta's 1920 pixels are 162.56 mm.
  for (const grid of grids) assert.ok(Math.abs(1920 / grid.pixelsPerMillimeter - 162.56) < 1e-9)
  assert.ok(Math.abs(grids[2].step - 8 * grids[2].pixelsPerMillimeter) < 1e-9)
  assert.throws(() => reader.grid(99), (error) => error.kind === 'damaged')
})

test('a drag snaps to another element and to the page, never moves another element, and Alt holds it off (#336)', needsBuild, () => {
  reader.open(sample(SHAPES).bytes)
  const [line, rectangle] = reader.elements(0)
  const { frame } = line
  const other = rectangle.frame
  // Moved to 3 pixels short of the rectangle's left side, the line's left side snaps onto it.
  const dx = other.left - frame.left - 3
  const asked = { page: 0, boxes: [frame], dx, dy: 0 }
  const snapped = reader.move({ ...asked, snap: { ids: [line.number], perPixel: 1 } })
  assert.equal(snapped.dx, other.left - frame.left)
  assert.equal(snapped.boxes.length, 1, 'only the dragged element has a new box')
  assert.ok(snapped.guides.some(({ vertical, at }) => vertical && at === other.left), JSON.stringify(snapped.guides))
  const free = reader.move(asked)
  assert.equal(free.dx, dx, 'with no snap asked, as with Alt held, the drag keeps its distance')
  assert.deepEqual(free.guides, [])
  assert.deepEqual(reader.elements(0)[1].frame, other, 'the other element stays where it is')
})

test('an aligned text box is drawn ahead where its own shift puts it (#336)', needsBuild, () => {
  reader.open(sample(AREAS).bytes)
  const [text] = reader.elements(0)
  const { unwritten } = reader.ahead([{ target: reader.target(0, [text.number]), effect: [[0, 300]] }])
  assert.deepEqual(unwritten, [])
  const middle = { x: (text.frame.left + text.frame.right) / 2, y: (text.frame.top + text.frame.bottom) / 2 + 300 }
  assert.equal(reader.click({ page: 0, ...middle, tolerance: 8, adding: false, selection: { page: null, ids: [] } }).hit, text.number)
})

test('a click finds an element where the edits ahead draw it, and never one they delete (#314)', needsBuild, () => {
  reader.open(sample(AREAS).bytes)
  const [text, picture] = reader.elements(0)
  const middle = ({ left, top, right, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2 })
  const hit = (point) => reader.click({ page: 0, ...point, tolerance: 8, adding: false, selection: { page: null, ids: [] } }).hit
  const by = 300
  const from = middle(text.frame)
  const to = { x: from.x, y: from.y + by }
  const { unwritten } = reader.ahead([{ target: reader.target(0, [text.number]), effect: [1, 0, 0, 1, 0, by] }])
  assert.deepEqual(unwritten, [])
  assert.equal(hit(from), null, 'nothing is drawn there any more')
  assert.equal(hit(to), text.number)
  // A move the page cannot draw leaves the picture where it is seen.
  const undrawn = reader.ahead([{ target: reader.target(0, [picture.number]), effect: [1, 0, 0, 1, 0, by] }])
  assert.equal(undrawn.unwritten.length, 1)
  assert.equal(hit(middle(picture.frame)), picture.number)
  reader.ahead([])
  assert.equal(hit(from), text.number)
  // Ink deleted ahead is not there to select.
  reader.open(sample(STROKES).bytes)
  const [stroke, ...others] = reader.elements(0)
  assert.deepEqual(reader.ahead([{ target: reader.target(0, [stroke.number]), effect: 'removed' }]).unwritten, [])
  assert.deepEqual(reader.selectAll(0).ids, others.map(({ number }) => number))
  reader.ahead([])
})

test('a page the tablet deleted a straight line or a geometry shape on can still be selected, the rest of it whole (#459)', needsBuild, () => {
  reader.open(sample('shapes-tablet').bytes)
  const shapes = reader.elements(0)
  assert.equal(shapes.length, 3, 'a line, a rectangle and an ellipse')
  assert.equal(reader.unselectable(0), null)
  for (const deleted of [0, 1]) {
    reader.open(withRecord('shapes-tablet', deleted, 'deleted'))
    const left = shapes.filter((_, at) => at !== deleted)
    assert.deepEqual(reader.elements(0), left)
    assert.deepEqual(reader.selectAll(0), { page: 0, ids: left.map(({ number }) => number) })
    assert.equal(reader.unselectable(0), null)
    assert.deepEqual(reader.unselectablePages(), [])
  }
})

test('a page whose elements cannot be read says why by the reader\'s cause, with the record\'s place and kind and no word of the note (#459)', needsBuild, () => {
  reader.open(withRecord('shapes-tablet', 1, 'broken'))
  assert.throws(() => reader.selectAll(0), (error) => error.kind === 'damaged')
  const why = { page: 0, cause: 'unreadableRecord', position: 2, kind: 'GEO_polygon' }
  assert.deepEqual(reader.unselectable(0), why)
  assert.deepEqual(reader.unselectablePages(), [why])
  assert.equal(COPY.selectFailure(why.cause, 0), 'Page 1 is Read-Only: Ink Pages cannot read one of its elements, so nothing on it can be selected. The file was not changed. To change this page, edit it on the tablet.')
  const checked = COPY.checked({ problem: null }, [why])
  assert.equal(checked, 'Check Note: nothing can be selected on page 1 (element 2, of kind GEO_polygon): Ink Pages cannot read that element.')
  // The note's name and its words are in neither.
  const { words } = reader.open(sample('shapes-tablet').bytes)
  for (const said of [checked, COPY.selectFailure(why.cause, 0)]) {
    assert.doesNotMatch(said, /shapes-tablet/)
    for (const word of words.flat().filter(Boolean)) assert.ok(!said.includes(word), word)
  }
  assert.equal(COPY.checked({ problem: null }, []), 'Check Note: no problem found.')
  assert.equal(COPY.checked({ problem: null }, null), 'Check Note: Ink Pages could not check what can be selected on each page.')
})

test('a move stops at each edge of its page and gives each new box', needsBuild, () => {
  const { pages } = reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  const { frame } = picture
  assert.deepEqual(reader.move({ page: 0, boxes: [frame], dx: 10, dy: -5 }),
    { dx: 10, dy: -5, boxes: [{ left: frame.left + 10, top: frame.top - 5, right: frame.right + 10, bottom: frame.bottom - 5 }], guides: [] })
  const far = reader.move({ page: 0, boxes: [frame], dx: -100_000, dy: 100_000 })
  assert.deepEqual([far.dx, far.dy], [-frame.left, pages[0].height - frame.bottom])
  assert.throws(() => reader.move({ page: 0, boxes: 'not boxes', dx: 0, dy: 0 }), (error) => error.kind === 'damaged')
})

test('a move with straight keeps the larger distance and sets the other to zero (#1012)', needsBuild, () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  const { frame } = picture
  const straight = (dx, dy) => { const { dx: x, dy: y } = reader.move({ page: 0, boxes: [frame], dx, dy, straight: true }); return [x, y] }
  assert.deepEqual(straight(30, -10), [30, 0])
  assert.deepEqual(straight(-10, 40), [0, 40])
  assert.deepEqual(straight(20, 20), [20, 0])
  assert.deepEqual(reader.move({ page: 0, boxes: [frame], dx: 30, dy: -10, straight: false }).dy, -10)
})

// MARK: Resize (#1011), in Node

const width = ({ left, right }) => right - left
const height = ({ top, bottom }) => bottom - top
/** A resize of the elements `ids` on page 0, whose boxes are `boxes`, by `handle` dragged to `x`, `y`. */
const resizeOf = (ids, boxes, handle, x, y, keepRatio = false) => reader.resize({ page: 0, ids, boxes, handle, x, y, keepRatio })

test('a corner keeps its opposite corner and an edge its opposite side, by the core\'s map (#1011)', needsBuild, () => {
  reader.open(sample(SHAPES).bytes)
  const [line, rectangle] = reader.elements(0)
  const ids = [line.number, rectangle.number]
  const boxes = [line.frame, rectangle.frame]
  const frame = { left: Math.min(...boxes.map((box) => box.left)), top: Math.min(...boxes.map((box) => box.top)), right: Math.max(...boxes.map((box) => box.right)), bottom: Math.max(...boxes.map((box) => box.bottom)) }
  const corner = resizeOf(ids, boxes, 'bottomRight', frame.right + width(frame), frame.bottom + height(frame))
  assert.equal(corner.refusal, null)
  const [a, b, c, d, tx, ty] = corner.matrix
  assert.deepEqual([b, c], [0, 0])
  assert.ok(Math.abs(a - 2) < 1e-9 && Math.abs(d - 2) < 1e-9, `${a} ${d}`)
  // The top-left corner stays: the map sends it onto itself.
  assert.ok(Math.abs(a * frame.left + tx - frame.left) < 1e-6 && Math.abs(d * frame.top + ty - frame.top) < 1e-6)
  assert.equal(corner.boxes.length, 2)
  assert.ok(Math.abs(width(corner.boxes[1]) - 2 * width(rectangle.frame)) <= 2, 'the rectangle doubles')
  const edge = resizeOf(ids, boxes, 'left', frame.left + width(frame) / 2, frame.top)
  assert.ok(Math.abs(edge.matrix[0] - 0.5) < 1e-9, `half as wide: ${edge.matrix}`)
  assert.equal(edge.matrix[3], 1, 'as high as before')
  assert.equal(edge.matrix[5], 0, 'nothing moves down')
  assert.ok(Math.abs(edge.matrix[0] * frame.right + edge.matrix[4] - frame.right) < 1e-6, 'the right side stays')
})

test('Shift on a corner keeps the proportions; a handle never folds the frame nor leaves the page (#1011)', needsBuild, () => {
  const { pages } = reader.open(sample(SHAPES).bytes)
  const [, rectangle] = reader.elements(0)
  const { frame } = rectangle
  const free = resizeOf([rectangle.number], [frame], 'bottomRight', frame.right + width(frame), frame.bottom)
  assert.notEqual(free.matrix[0], free.matrix[3], 'without Shift, only the width grows')
  const kept = resizeOf([rectangle.number], [frame], 'bottomRight', frame.right + width(frame), frame.bottom, true)
  assert.ok(Math.abs(kept.matrix[0] - kept.matrix[3]) < 1e-9 && kept.matrix[0] > 1, `${kept.matrix}`)
  const folded = resizeOf([rectangle.number], [frame], 'right', frame.left - 500, frame.top)
  assert.ok(width(folded.boxes[0]) > 0 && folded.matrix[0] > 0, 'past the opposite side, the frame keeps its smallest side')
  const off = resizeOf([rectangle.number], [frame], 'bottomRight', pages[0].width + 5_000, pages[0].height + 5_000)
  assert.ok(off.boxes[0].right <= pages[0].width && off.boxes[0].bottom <= pages[0].height, 'kept on the page')
  assert.throws(() => resizeOf([rectangle.number], [frame], 'middle', 0, 0), (error) => error.kind === 'damaged')
})

test('a selection with a picture is not resized: the core asks a new file for it (#1011)', needsBuild, () => {
  reader.open(sample(AREAS).bytes)
  const [text, picture] = reader.elements(0)
  const { frame } = picture
  assert.equal(resizeOf([picture.number], [frame], 'bottomRight', frame.right + 40, frame.bottom + 40).refusal, 'pictureWithoutFile')
  assert.equal(resizeOf([text.number], [text.frame], 'right', text.frame.right + 40, text.frame.top).refusal, null)
})

test('a step by a key or the menu keeps the proportions and the top-left corner, stops at the page and at the smallest side (#1018)', needsBuild, () => {
  const { pages } = reader.open(sample(SHAPES).bytes)
  const [, rectangle] = reader.elements(0)
  const { frame, number } = rectangle
  const stepOf = (step) => reader.resize({ page: 0, ids: [number], boxes: [frame], step })
  const longer = Math.max(width(frame), height(frame))
  for (const step of [20, -20]) {
    const { matrix, boxes: [box], refusal } = stepOf(step)
    assert.equal(refusal, null)
    const [a, b, c, d, tx, ty] = matrix
    assert.deepEqual([b, c], [0, 0])
    assert.ok(Math.abs(a - d) < 1e-9 && Math.abs(a - (longer + step) / longer) < 1e-9, `one ratio, the longer side by the step: ${matrix}`)
    assert.ok(Math.abs(a * frame.left + tx - frame.left) < 1e-6 && Math.abs(d * frame.top + ty - frame.top) < 1e-6, 'the top-left corner stays')
    assert.deepEqual([box.left, box.top], [frame.left, frame.top])
  }
  const least = stepOf(-100_000).boxes[0]
  assert.ok(Math.min(width(least), height(least)) >= 8 && width(least) < width(frame), `the smallest side: ${JSON.stringify(least)}`)
  assert.deepEqual(stepOf(-100_000).boxes, stepOf(-200_000).boxes, 'past the smallest side, nothing changes')
  const most = stepOf(pages[0].width)
  assert.ok(most === null || (most.boxes[0].right <= pages[0].width && most.boxes[0].bottom <= pages[0].height), 'kept on the page, or null')
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  assert.equal(reader.resize({ page: 0, ids: [picture.number], boxes: [picture.frame], step: 10 }).refusal, 'pictureWithoutFile')
})

test('the tablet writes a resize as one transformElements of the strokes and one modifyElements for each text box (#1011)', async () => {
  const asked = []
  const connection = connectionOver(async (request) => {
    asked.push(request)
    return { json: { status: 200, ok: true } }
  }, { get: async () => ({ off: false }) })
  const boxes = [{ left: 1, top: 2, right: 5, bottom: 8 }, { left: 10, top: 20, right: 30, bottom: 40 }, { left: 3, top: 4, right: 9, bottom: 9 }]
  const matrix = [2, 0, 0, 2, -1, -2]
  const note = { id: 'n', name: 'Plans', route: 'tablet', where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const aimed = { page: 1, elements: [7, 2, 5] }
  const sent = await connection.send({ key: 'k', base: '0'.repeat(64), note, aimed, effect: matrix, change: { resize: boxes, matrix, areas: [false, true, false] } })
  assert.deepEqual(sent, { applied: true })
  assert.deepEqual(asked[0].args.ops, [
    { op: 'transformElements', page: 1, nums: [5, 7], matrix },
    { op: 'modifyElements', page: 1, num: 2, rect: boxes[1] },
  ])
  // A resize with no map, or without an area for each element, is refused and nothing leaves.
  for (const change of [{ resize: boxes, matrix: [2, 0], areas: [false, true, false] }, { resize: boxes, matrix, areas: [false] }]) {
    assert.deepEqual(await connection.send({ key: 'k', base: '0'.repeat(64), note, aimed, change }), { refused: 'invalid' })
  }
  assert.equal(asked.length, 1)
})

test('the tablet splits a resize or a removal of more than 64 elements into calls of at most 64 numbers each', async () => {
  const asked = []
  const connection = connectionOver(async (request) => {
    asked.push(request)
    return { json: { status: 200, ok: true } }
  }, { get: async () => ({ off: false }) })
  const note = { id: 'n', name: 'Plans', route: 'tablet', where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const nums = Array.from({ length: 65 }, (_, at) => at + 1)
  const boxes = nums.map(() => ({ left: 1, top: 2, right: 5, bottom: 8 }))
  const matrix = [2, 0, 0, 2, -1, -2]
  const aimed = { page: 0, elements: nums }
  const resized = await connection.send({ key: 'k', base: '0'.repeat(64), note, aimed, effect: matrix, change: { resize: boxes, matrix, areas: nums.map(() => false) } })
  assert.deepEqual(resized, { applied: true })
  assert.deepEqual(asked[0].args.ops, [
    { op: 'transformElements', page: 0, nums: nums.slice(0, 64), matrix },
    { op: 'transformElements', page: 0, nums: [65], matrix },
  ])
  const removed = await connection.send({ key: 'k', base: '0'.repeat(64), note, aimed, effect: 'removed', change: { remove: boxes } })
  assert.deepEqual(removed, { applied: true })
  assert.deepEqual(asked[1].args.ops, [
    { op: 'deleteElements', page: 0, nums: nums.slice(0, 64) },
    { op: 'deleteElements', page: 0, nums: [65] },
  ])
})

test('the tablet writes a move made on a page as one modifyElements for each element, where the queue aimed it', async () => {
  const asked = []
  const connection = connectionOver(async (request) => {
    asked.push(request)
    return { json: { status: 200, ok: true } }
  }, { get: async () => ({ off: false }) })
  const boxes = [{ left: 1, top: 2, right: 3, bottom: 4 }, { left: 5, top: 6, right: 7, bottom: 8 }]
  const note = { id: 'n', name: 'Plans', route: 'tablet', where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const base = '0'.repeat(64)
  const sent = await connection.send({ key: 'k', base, note, aimed: { page: 2, elements: [9, 4] }, change: { move: boxes } })
  assert.deepEqual(sent, { applied: true })
  assert.deepEqual(asked[0].args.ops, [
    { op: 'modifyElements', page: 2, num: 9, rect: boxes[0] }, { op: 'modifyElements', page: 2, num: 4, rect: boxes[1] },
  ])
  assert.equal(asked[0].args.path, note.where)
  assert.equal(asked[0].base, base)
  // The Undo of a move already sent is one more move, as the queue sends it (#314).
  const undone = await connection.send({ key: 'u', base, note, aimed: { page: 2, elements: [9, 4] }, effect: [1, 0, 0, 1, -5, 0], change: { undoes: 'k', move: boxes } })
  assert.deepEqual(undone, { applied: true })
  assert.deepEqual(asked[1].args.ops, asked[0].args.ops)
  // A move with no aim, or a box for each element it does not have, is refused and nothing leaves.
  for (const aimed of [undefined, { page: 2, elements: [9] }]) {
    assert.deepEqual(await connection.send({ key: 'k', base, note, aimed, change: { move: boxes } }), { refused: 'invalid' })
  }
  assert.equal(asked.length, 2)
})

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]

test('a move of a picture sends its PNG with the new rectangle, and a selection of a picture and ink is one edit (#995)', async () => {
  const asked = []
  const connection = connectionOver(async (request) => {
    asked.push(request)
    return { json: { status: 200, ok: true } }
  }, { get: async () => ({ off: false }) })
  const boxes = [{ left: 1, top: 2, right: 3, bottom: 4 }, { left: 5, top: 6, right: 7, bottom: 8 }]
  const note = { id: 'n', name: 'Plans', route: 'tablet', where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const png = Uint8Array.from([...PNG_SIGNATURE, 0, 1, 2, 255])
  const aimed = { page: 0, elements: [3, 4], pictures: [png, null] }
  const sent = await connection.send({ key: 'k', base: '0'.repeat(64), note, aimed, change: { move: boxes } })
  assert.deepEqual(sent, { applied: true })
  assert.equal(asked.length, 1, 'one request for the picture and the ink')
  assert.deepEqual(asked[0].args.ops, [
    { op: 'modifyElements', page: 0, num: 3, rect: boxes[0], png: Buffer.from(png).toString('base64') },
    { op: 'modifyElements', page: 0, num: 4, rect: boxes[1] },
  ])
})

test('a picture over the size of one request is refused before it is sent, in its own sentence with one action (#995)', async () => {
  const asked = []
  const connection = connectionOver(async (request) => {
    asked.push(request)
    return { json: { status: 200, ok: true } }
  }, { get: async () => ({ off: false }) })
  const note = { id: 'n', name: 'Plans', route: 'tablet', where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const huge = new Uint8Array(1024 * 1024)
  const aimed = { page: 0, elements: [3], pictures: [huge] }
  const result = await connection.send({ key: 'k', base: '0'.repeat(64), note, aimed, change: { move: [{ left: 1, top: 2, right: 3, bottom: 4 }] } })
  assert.deepEqual(result, { refused: 'invalid', why: 'picture-too-large' })
  assert.equal(asked.length, 0, 'nothing left the computer')
  const sentence = CONNECTIONS.tablet.failures['picture-too-large']
  assert.match(sentence, /too large/)
  assert.equal(sentence.split('. ').length, 2, 'one sentence of cause and one action')
})

test('the reader gives the PNG of a picture and nothing for another element (#995)', needsBuild, () => {
  reader.open(sample(AREAS).bytes)
  const [text, picture] = reader.elements(0)
  assert.equal(picture.kind, 'picture')
  assert.deepEqual([...reader.picture(0, picture.number).slice(0, 4)], PNG_SIGNATURE)
  assert.equal(reader.picture(0, text.number).length, 0)
})

// MARK: The page, in Brave

let folder, copy, page

before(async () => {
  if (inBrave.skip) return
  ;({ folder, copy, page } = await driveFakeCopy(extension, 'ink-pages-select-', [AREAS, STROKES, SHAPES, WITH_WORDS].map(sample)))
})
after(() => leave(page, folder))

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')

/** Runs `body` in the page with the extension's modules at hand. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue, fake, editing] = await Promise.all(
    ['library', 'queue', 'destinations', 'editing'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)

/**
 * Opens `name` as a note of the stand-in connection, so it can be edited, with editing turned on or not, and
 * nothing waiting or applied from an earlier test. `held` makes the stand-in hold the note at an address and
 * write each move into it, as the tablet does, so the page reads the note again after each send (#992).
 */
async function openEditable(name, { on = true, held = false, route = 'fake' } = {}) {
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
  await inPage(`
    ${on ? 'await editing.turnOnEditing()' : ''}
    const bytes = new Uint8Array(await (await fetch('${name}.note')).arrayBuffer())
    await library.keepNote({ name: '${name}.note', copy: new Blob([bytes]), hash: '${sha256(sample(name).bytes)}', words: [], route: '${route}'${held ? ", where: '/Note/Tests/Moved.note'" : ''} })
    await fake.plan({ writes: ${held} })
    ${held ? 'await fake.hold(bytes)' : ''}`)
  await page.reload("document.querySelector('#kept .kept-note')")
  await page.evaluate("document.querySelector('#kept .kept-note').click()")
  await drawn(name)
}

/** Waits until note `name` is open with a page drawn: a drag before that finds no element. */
const drawn = (name) => page.until(`document.getElementById('name').textContent === '${name}.note'
  && [...document.querySelectorAll('.sheet > canvas')].some(({ width }) => width > 0)`)

/** No edit was kept or sent, and the element is still selected. */
async function nothingSent() {
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [])
  assert.equal(await boxes(0), 1, 'the element stays selected')
}

/** Opens the note of areas for editing, with the picture of its first page selected. */
async function openWithPictureSelected() {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openEditable(AREAS)
  await page.mouse(await pointOf(0, picture.frame))
  await page.until("document.querySelector('.chosen .box')")
}

/** Opens `name` from a file, as a note of this computer, whose edits leave only as a downloaded copy (#683). */
async function openFile(name) {
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(sample(name).file)
  await drawn(name)
}

/** The point of the view at the middle of box `frame` of page `at`, in page pixels, scrolled into view. */
async function pointOf(at, frame) {
  return page.evaluate(`(() => {
    const sheet = document.querySelectorAll('.sheet')[${at}]
    const [pageWidth, pageHeight] = ['--width', '--height'].map((name) => Number(sheet.parentElement.style.getPropertyValue(name)))
    const frame = ${JSON.stringify(frame)}
    const middle = () => {
      const box = sheet.getBoundingClientRect()
      return { x: box.left + (frame.left + frame.right) / 2 * box.width / pageWidth, y: box.top + (frame.top + frame.bottom) / 2 * box.height / pageHeight }
    }
    const pages = document.getElementById('pages')
    const { top } = pages.getBoundingClientRect()
    pages.scrollBy({ top: middle().y - top - pages.clientHeight / 2, behavior: 'instant' })
    return middle()
  })()`)
}

/**
 * The points of the view at the middle of each of `frames` of page `at`, with the middle of them all in the middle of
 * the view, so nothing scrolls between a press on one and a press on the next. Centered on one alone, another can fall
 * under the status line (#826), where a click selects nothing: a point outside the pages fails here, by its name.
 */
async function pointsOf(at, frames) {
  const side = (name, furthest) => furthest(...frames.map((frame) => frame[name]))
  const all = { left: side('left', Math.min), top: side('top', Math.min), right: side('right', Math.max), bottom: side('bottom', Math.max) }
  await pointOf(at, all)
  const points = await page.evaluate(`(() => {
    const sheet = document.querySelectorAll('.sheet')[${at}]
    const [pageWidth, pageHeight] = ['--width', '--height'].map((name) => Number(sheet.parentElement.style.getPropertyValue(name)))
    const box = sheet.getBoundingClientRect()
    return ${JSON.stringify(frames)}.map((frame) => {
      const x = box.left + (frame.left + frame.right) / 2 * box.width / pageWidth
      const y = box.top + (frame.top + frame.bottom) / 2 * box.height / pageHeight
      return { x, y, seen: document.elementFromPoint(x, y)?.closest('.page') === sheet.parentElement }
    })
  })()`)
  for (const [index, { seen }] of points.entries()) assert.ok(seen, `element ${index + 1} of ${frames.length} is in the view, under its click`)
  return points.map(({ x, y }) => ({ x, y }))
}

/** The page's pixels in one CSS pixel on page `at`. */
const perPixel = (at) => page.evaluate(`(() => {
  const sheet = document.querySelectorAll('.sheet')[${at}]
  return Number(sheet.parentElement.style.getPropertyValue('--width')) / sheet.getBoundingClientRect().width
})()`)

const boxes = (at) => page.evaluate(`document.querySelectorAll('.sheet')[${at}].querySelectorAll('.chosen .box').length`)
const said = () => page.evaluate("document.getElementById('selection-said').textContent")
const waiting = () => inPage('return (await queue.waitingEdits()).length')
const applied = () => inPage('return fake.order()')
const menuNames = () => page.evaluate("[...document.querySelectorAll('#edit-menu [role=menuitem]')].map((item) => item.firstElementChild.textContent)")
const menuOpen = () => page.evaluate("document.getElementById('edit-menu').matches(':popover-open')")
const focused = () => page.evaluate("document.activeElement.closest('[role=menuitem]')?.dataset.command ?? document.activeElement.id")
const through = (from, by) => Array.from({ length: STEPS }, (_, at) => ({ x: from.x + by.x * (at + 1) / STEPS, y: from.y + by.y * (at + 1) / STEPS }))

async function eventually(body, what) {
  const held = await inPage(`
    for (const end = Date.now() + ${WAIT}; Date.now() < end; await new Promise((r) => setTimeout(r, ${LOOK_AGAIN}))) {
      if (await (async () => { ${body} })()) return true
    }
    return false`)
  if (!held) assert.fail(`never: ${what}; the page: ${await stateOf(page)}`)
}

test('the tablet writes a removal made on a page as one deleteElements of the elements the queue aimed, lowest first (#883)', async () => {
  const asked = []
  const connection = connectionOver(async (request) => {
    asked.push(request)
    return { json: { status: 200, ok: true } }
  }, { get: async () => ({ off: false }) })
  const boxes = [{ left: 1, top: 2, right: 3, bottom: 4 }, { left: 5, top: 6, right: 7, bottom: 8 }]
  const note = { id: 'n', name: 'Plans', route: 'tablet', where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const base = '0'.repeat(64)
  const sent = await connection.send({ key: 'k', base, note, aimed: { page: 2, elements: [9, 4] }, effect: 'removed', change: { remove: boxes } })
  assert.deepEqual(sent, { applied: true })
  assert.deepEqual(asked[0].args.ops, [{ op: 'deleteElements', page: 2, nums: [4, 9] }])
  assert.equal(asked[0].args.path, note.where)
  // No aim, or a box for each element it does not have, is refused and nothing leaves.
  for (const aimed of [undefined, { page: 2, elements: [9] }]) {
    assert.deepEqual(await connection.send({ key: 'k', base, note, aimed, change: { remove: boxes } }), { refused: 'invalid' })
  }
  assert.equal(asked.length, 1)
})

test('a click on the page selects the element the reader names, and draws its frame over the paper with nothing else moving', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openEditable(AREAS)
  const layout = () => page.evaluate("JSON.stringify([...document.querySelectorAll('header *, .page, .sheet')].map((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return [x, y, width, height] }))")
  const point = await pointOf(0, picture.frame)
  const before = await layout()
  await page.mouse(point)
  await page.until("document.querySelector('.chosen .box')")
  assert.equal(await boxes(0), 1)
  assert.equal(await said(), COPY.selected(1, 0))
  // The frame drawn is the reader's frame, in shares of the page.
  const drawn = await page.evaluate("['left', 'top', 'width', 'height'].map((side) => parseFloat(document.querySelector('.chosen .box').style[side]))")
  const { width, height } = reader.open(sample(AREAS).bytes).pages[0]
  const { left, top, right, bottom } = picture.frame
  const shares = [left / width, top / height, (right - left) / width, (bottom - top) / height].map((part) => 100 * part)
  // The browser keeps a share to four decimals.
  for (const [at, part] of shares.entries()) assert.ok(Math.abs(drawn[at] - part) < 0.001, `${drawn} against ${shares}`)
  assert.equal(await layout(), before, 'nothing moved when the selection appeared')
  // A click on empty paper clears it, and nothing moves either.
  await page.mouse({ x: point.x, y: point.y - (await page.evaluate("document.querySelector('.chosen .box').getBoundingClientRect().height")) })
  await page.until("!document.querySelector('.chosen .box')")
  assert.equal(await said(), COPY.selected(0, null))
  assert.equal(await layout(), before, 'nothing moved when the selection went')
  assert.equal(await waiting(), 0, 'a click makes no edit')
})

test('a Shift-click right after a click adds to the selection that click made: the clicks are taken in order', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [text, picture] = reader.elements(0)
  await openEditable(AREAS)
  const [one, two] = await pointsOf(0, [text.frame, picture.frame])
  await page.mouse(one)
  await page.mouse(two, { shift: true })
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 2")
  assert.equal(await said(), COPY.selected(2, 0))
})

test('a drag shows the element moving and makes one edit when it ends, which the stand-in applies where the queue aimed it', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openEditable(AREAS)
  const point = await pointOf(0, picture.frame)
  const release = await page.mouse(point, { through: through(point, DRAG), hold: true })
  // While the pointer is down, the frame and the lifted ink follow it, and nothing is kept yet.
  await page.until("document.body.dataset.moving === '' && document.querySelector('.chosen .lift').style.transform.startsWith('translate(')")
  await page.until("document.querySelector('.chosen canvas.ink') && document.querySelector('.chosen canvas.hole')")
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [])
  await release()
  await eventually('return (await fake.order()).length === 1', 'one edit was applied')
  const per = await perPixel(0)
  const [dx, dy] = [Math.round(DRAG.x * per), Math.round(DRAG.y * per)]
  const [key] = await applied()
  const { aimed: { pictures, ...aimed }, ...sent } = await inPage(`return fake.sentOf('${key}')`)
  // The picture leaves with its own PNG, read from the kept copy (#995).
  assert.deepEqual(pictures.map(Object.values), [[...reader.picture(0, picture.number)]])
  assert.deepEqual({ ...sent, aimed }, {
    base: sha256(sample(AREAS).bytes), aimed: { page: 0, elements: [picture.number] },
    effect: [1, 0, 0, 1, dx, dy],
    change: { move: [{ left: picture.frame.left + dx, top: picture.frame.top + dy, right: picture.frame.right + dx, bottom: picture.frame.bottom + dy }] },
  })
  assert.equal(await page.evaluate("'moving' in document.body.dataset"), false)
  // Still one: the drag made one edit, not one for each step of the pointer.
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal((await applied()).length, 1)
})

// MARK: Align, Distribute and snapping (#336), in Brave

/** The text box and the picture of the first page of AREAS, both selected. */
async function openWithBothSelected() {
  reader.open(sample(AREAS).bytes)
  const [text, picture] = reader.elements(0)
  await openEditable(AREAS)
  const [one, two] = await pointsOf(0, [text.frame, picture.frame])
  await page.mouse(one)
  await page.mouse(two, { shift: true })
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 2")
  return { text, picture }
}

const command = (name, what) => page.evaluate(`document.querySelector('#edit-menu [data-command=${name}]').${what}`)

test('Align Left in the Edit menu makes one edit that puts each selected element at its own place (#336)', inBrave, async () => {
  const { text, picture } = await openWithBothSelected()
  // The menu learns what the core would do once the selection is drawn.
  await page.until("(document.getElementById('edit').click(), document.querySelector('#edit-menu [data-command=alignLeft]').getAttribute('aria-disabled') === 'false')")
  assert.equal(await command('distributeHorizontally', "getAttribute('aria-disabled')"), 'true', 'two elements cannot be distributed')
  assert.equal(await command('distributeVertically', "querySelector('.why').textContent"), COPY.distributeWhy)
  assert.equal(await command('distributeVertically', 'querySelector(".why").hidden'), false, 'the reason shows once, under the last')
  assert.equal(await command('distributeHorizontally', 'querySelector(".why").hidden'), true)
  await page.evaluate("document.querySelector('#edit-menu [data-command=alignLeft]').click()")
  await eventually('return (await fake.order()).length === 1', 'one edit was applied')
  const [key] = await applied()
  const sent = await inPage(`return fake.sentOf('${key}')`)
  const left = Math.min(text.frame.left, picture.frame.left)
  const shifts = [text, picture].map(({ frame }) => [left - frame.left, 0])
  assert.deepEqual(sent.effect, shifts)
  assert.deepEqual(sent.change.move, [text, picture].map(({ frame }, at) => moveOf(frame, [1, 0, 0, 1, ...shifts[at]])))
  assert.deepEqual(sent.change.move.map((box) => box.left), [left, left])
  await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Arrange'")
})

test('with one element selected Align is dimmed and says why; already in place, it sends nothing (#336)', inBrave, async () => {
  await openWithPictureSelected()
  await page.until("(document.getElementById('edit').click(), document.querySelector('#edit-menu [data-command=alignBottom] .why').textContent !== '')")
  assert.equal(await command('alignLeft', "getAttribute('aria-disabled')"), 'true')
  assert.equal(await command('alignBottom', "querySelector('.why').textContent"), COPY.alignWhy)
  assert.equal(await command('alignLeft', "getAttribute('aria-describedby')"), 'command-why-alignBottom')
  await page.evaluate("document.querySelector('#edit-menu [data-command=alignLeft]').click()")
  await page.press('Escape')
  await nothingSent()
})

test('a drag near another element snaps onto its side and shows the guide; with Alt held it does not snap (#336)', inBrave, async () => {
  for (const alt of [false, true]) {
    reader.open(sample(AREAS).bytes)
    const [text, picture] = reader.elements(0)
    await openEditable(AREAS)
    const per = await perPixel(0)
    const point = await pointOf(0, picture.frame)
    // To 3 page pixels short of the text box's left side, across only.
    const by = { x: (text.frame.left - picture.frame.left - 3) / per, y: 0 }
    const release = await page.mouse(point, { through: through(point, by), hold: true, alt })
    await page.until("document.body.dataset.moving === ''")
    if (!alt) await page.until("document.querySelector('.chosen .guides .guide.down')")
    else assert.equal(await page.evaluate("document.querySelectorAll('.chosen .guide').length"), 0)
    await release()
    await eventually('return (await fake.order()).length === 1', 'one edit was applied')
    const [key] = await applied()
    const { effect } = await inPage(`return fake.sentOf('${key}')`)
    assert.equal(effect[4], alt ? Math.round(by.x * per) : text.frame.left - picture.frame.left, alt ? 'Alt held' : 'snapped')
    assert.equal(await page.evaluate("document.querySelectorAll('.chosen .guide').length"), 0, 'no guide once the drag ended')
  }
})

test('Show Rulers and Show Grid draw them over every page in its own millimeters, and Hide takes them away (#336)', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const grid = reader.grid(0)
  await openEditable(AREAS)
  const open = "(document.getElementById('edit').click(), document.getElementById('edit-menu').matches(':popover-open'))"
  for (const name of ['rulers', 'grid']) {
    await page.until(open)
    assert.equal(await command(name, "firstElementChild.textContent"), COPY.aids[name](false))
    await page.evaluate(`document.querySelector('#edit-menu [data-command=${name}]').click()`)
  }
  await page.until("document.querySelectorAll('.sheet')[0].querySelector('.aids .grid') && document.querySelector('.aids .ruler.across span')")
  const layer = "document.querySelectorAll('.sheet')[0].querySelector('.aids')"
  assert.equal(await page.evaluate(`${layer}.style.getPropertyValue('--grid-x')`), `${100 * grid.step / 1920}%`)
  assert.equal(await page.evaluate(`${layer}.style.getPropertyValue('--mm-x')`), `${100 * grid.pixelsPerMillimeter / 1920}%`)
  // A number each 10 mm of the page's 162.56, but the one too near its edge, and its unit in the corner.
  assert.deepEqual(await page.evaluate(`[...${layer}.querySelectorAll('.ruler.across span')].map((label) => label.textContent)`),
    Array.from({ length: 15 }, (_, at) => String(10 * (at + 1))))
  assert.equal(await page.evaluate(`${layer}.querySelector('.corner').textContent`), COPY.rulerUnit)
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.gridSaid(true, grid))}`)
  assert.equal(await page.evaluate(`getComputedStyle(${layer}).pointerEvents`), 'none', 'a press goes through to the paper')
  for (const name of ['rulers', 'grid']) {
    await page.until(open)
    assert.equal(await command(name, "firstElementChild.textContent"), COPY.aids[name](true))
    await page.evaluate(`document.querySelector('#edit-menu [data-command=${name}]').click()`)
  }
  await page.until(`${layer}.childElementCount === 0`)
  assert.equal(await waiting(), 0, 'no edit was kept')
  assert.deepEqual(await applied(), [])
})

/** Waits until the stand-in applied `count` edits and the page shows the copy they left; resolves the last one's key, the copy's hash and its bytes. */
async function delivered(count) {
  await eventually(`const [note] = await library.listNotes()
    const waits = (await queue.waitingEdits()).length
    return waits === 0 && (await fake.order()).length === ${count} && !note.stale && document.getElementById('pages').dataset.copy === note.hash`, `${count} edits applied and read again`)
  const bytes = new Uint8Array(await inPage('return fake.held()'))
  return { key: (await applied()).at(-1), hash: sha256(bytes), bytes }
}
const moveOf = ({ left, top, right, bottom }, [, , , , dx, dy]) => ({ left: left + dx, top: top + dy, right: right + dx, bottom: bottom + dy })
const textBox = (bytes) => {
  reader.open(bytes)
  return reader.elements(0).find(({ kind }) => kind === 'textBox')
}

test('the element just moved is moved again from the same open page, and Undo moves it back on the tablet (#314)', inBrave, async () => {
  const start = textBox(sample(AREAS).bytes)
  await openEditable(AREAS, { held: true })
  const from = await pointOf(0, start.frame)
  await page.mouse(from, { through: through(from, DRAG) })
  const one = await delivered(1)
  const first = await inPage(`return fake.sentOf('${one.key}')`)
  const once = moveOf(start.frame, first.effect)
  assert.deepEqual(first.change, { move: [once] })
  assert.deepEqual(textBox(one.bytes).frame, once, 'the stand-in wrote the move')
  assert.equal(await boxes(0), 1, 'the element stays selected, whatever its number is now')

  const again = await pointOf(0, once)
  await page.mouse(again, { through: through(again, DRAG) })
  const two = await delivered(2)
  const second = await inPage(`return fake.sentOf('${two.key}')`)
  const twice = moveOf(once, second.effect)
  assert.equal(second.base, one.hash, 'made on the copy the first move left')
  assert.deepEqual(second.aimed, { page: 0, elements: [textBox(one.bytes).number] })
  assert.deepEqual(second.change, { move: [twice] })
  assert.deepEqual(textBox(two.bytes).frame, twice)

  // Undo of each sent move is a move back, never the whole note.
  for (const [at, place, undoes] of [[3, once, two.key], [4, start.frame, one.key]]) {
    await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Move'")
    await page.evaluate("document.getElementById('undo').click()")
    const back = await delivered(at)
    assert.deepEqual((await inPage(`return fake.sentOf('${back.key}')`)).change, { undoes, move: [place] })
    assert.deepEqual(textBox(back.bytes).frame, place)
  }
  assert.equal(await inPage('return fake.saves()'), 0)
  // Redo of a sent Undo is a move too.
  await page.evaluate("document.getElementById('redo').click()")
  assert.deepEqual(textBox((await delivered(5)).bytes).frame, once)
})

const greys = async (png) => ({ ...pngSize(Buffer.from(png)), pixels: greyPixels(Buffer.from(png)) })
/** The gray pixels of `frame` on page 0 of `bytes`, as drawn by the reader: what the text box shows, its text, size and style. */
async function drawnIn(bytes, { left, top, right, bottom }) {
  const { width } = reader.open(bytes).pages[0]
  const { pixels } = await reader.draw(0, greys)
  return Array.from({ length: bottom - top }, (_, row) => Buffer.from(pixels.subarray((top + row) * width + left, (top + row) * width + right)).toString('hex')).join('\n')
}

test('a text box: a press that moves less than 4 pixels selects it, a drag and the arrow keys move it, its text, size and style kept (#853)', inBrave, async () => {
  const start = textBox(sample(AREAS).bytes)
  const shows = await drawnIn(sample(AREAS).bytes, start.frame)
  assert.match(shows, /[0-e]/, 'the box shows text, not white paper alone')
  await openEditable(AREAS, { held: true })
  const from = await pointOf(0, start.frame)
  // Less than REACH of page.js: a click, which selects and keeps nothing.
  await page.mouse(from, { through: through(from, { x: 2, y: 2 }) })
  await page.until("document.querySelector('.chosen .box')")
  assert.equal(await boxes(0), 1)
  assert.equal(await page.evaluate("'moving' in document.body.dataset"), false)
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await waiting(), 0, 'a short press makes no edit')
  assert.deepEqual(await applied(), [])

  await page.mouse(from, { through: through(from, DRAG) })
  const one = await delivered(1)
  const dragged = moveOf(start.frame, (await inPage(`return fake.sentOf('${one.key}')`)).effect)
  assert.notDeepEqual(dragged, start.frame)
  assert.deepEqual(textBox(one.bytes).frame, dragged, 'the same size, where the drag left it')
  assert.equal(await drawnIn(one.bytes, dragged), shows, 'the same text in the same style')

  // The arrow keys take the core's step, which names no kind of element: the same on every element.
  const step = reader.step({ perPixel: await perPixel(0), shift: false })
  await page.press('ArrowRight')
  const two = await delivered(2)
  const nudged = moveOf(dragged, [1, 0, 0, 1, step, 0])
  assert.deepEqual((await inPage(`return fake.sentOf('${two.key}')`)).effect, [1, 0, 0, 1, step, 0])
  assert.deepEqual(textBox(two.bytes).frame, nudged)
  assert.equal(await drawnIn(two.bytes, nudged), shows)
})

test('a drag with Shift moves the selection across or down only, whichever is larger (#1012)', inBrave, async () => {
  const { frame } = textBox(sample(AREAS).bytes)
  await openEditable(AREAS, { held: true })
  await inPage('await fake.plan({ off: true, writes: true })')
  const from = await pointOf(0, frame)
  // Shift pressed after the press: DRAG is wider than it is tall, so the move is across and the other coordinate stays.
  await page.mouse(from, { through: through(from, DRAG), shift: 'moves' })
  await eventually('return (await queue.waitingEdits()).length === 1', 'the straight move waits')
  const [{ effect }] = await inPage('return queue.waitingEdits()')
  assert.ok(effect[4] !== 0, 'it moved across')
  assert.equal(effect[5], 0, 'it did not move down')
})

test('Shift held from the press drags what is selected along one line, and a Shift-click there takes it out (#1012)', inBrave, async () => {
  const { frame } = textBox(sample(AREAS).bytes)
  await openEditable(AREAS, { held: true })
  await inPage('await fake.plan({ off: true, writes: true })')
  const from = await pointOf(0, frame)
  await page.mouse(from)
  await page.until("document.querySelector('.chosen .box')")
  // A Shift-click with no move on what is selected still takes it out.
  await page.mouse(from, { shift: true })
  await page.until("!document.querySelector('.chosen .box')")
  await page.mouse(from)
  await page.until("document.querySelector('.chosen .box')")
  // Shift held from the press, as most people press it: it moves across, as DRAG is wider than it is tall.
  await page.mouse(from, { through: through(from, DRAG), shift: true })
  await eventually('return (await queue.waitingEdits()).length === 1', 'the straight move waits')
  const [{ effect }] = await inPage('return queue.waitingEdits()')
  assert.ok(effect[4] !== 0, 'it moved across')
  assert.equal(effect[5], 0, 'it did not move down')
})

test('an element moved twice before anything is sent ends where the second drag left it (#314)', inBrave, async () => {
  const start = textBox(sample(AREAS).bytes)
  await openEditable(AREAS, { held: true })
  await inPage('await fake.plan({ off: true, writes: true })')
  const from = await pointOf(0, start.frame)
  await page.mouse(from, { through: through(from, DRAG) })
  await eventually('return (await queue.waitingEdits()).length === 1', 'the first move waits')
  const [{ effect }] = await inPage('return queue.waitingEdits()')
  const again = await pointOf(0, moveOf(start.frame, effect))
  await page.mouse(again, { through: through(again, DRAG) })
  await eventually('return (await queue.waitingEdits()).length === 2', 'the second move waits')
  const [, { effect: next }] = await inPage('return queue.waitingEdits()')
  await inPage("await fake.plan({ writes: true }); await chrome.runtime.sendMessage({ call: 'send' })")
  const { bytes } = await delivered(2)
  assert.deepEqual(textBox(bytes).frame, moveOf(moveOf(start.frame, effect), next))
})

test('Redo of an edit that never left sends the target the page has now, after an earlier edit of the element was applied (#314)', inBrave, async () => {
  const start = textBox(sample(AREAS).bytes)
  await openEditable(AREAS, { held: true })
  await inPage('await fake.plan({ off: true, writes: true })')
  const from = await pointOf(0, start.frame)
  await page.mouse(from, { through: through(from, DRAG) })
  await eventually('return (await queue.waitingEdits()).length === 1', 'the first move waits')
  const [{ effect }] = await inPage('return queue.waitingEdits()')
  const again = await pointOf(0, moveOf(start.frame, effect))
  await page.mouse(again, { through: through(again, DRAG) })
  await eventually('return (await queue.waitingEdits()).length === 2', 'the second move waits')
  const [, { effect: next }] = await inPage('return queue.waitingEdits()')
  // Undo takes the second off the queue; the first is applied meanwhile, and the text box is where it left it.
  await page.until("document.getElementById('undo').getAttribute('aria-disabled') === 'false'")
  await page.evaluate("document.getElementById('undo').click()")
  await eventually('return (await queue.waitingEdits()).length === 1', 'Undo took the second move off the queue')
  await inPage("await fake.plan({ writes: true }); await chrome.runtime.sendMessage({ call: 'send' })")
  const one = await delivered(1)
  assert.deepEqual(textBox(one.bytes).frame, moveOf(start.frame, effect))
  // Redo makes the second move again, aimed at the text box where it is now.
  await page.until("/undone/.test(document.getElementById('undo-said').textContent)")
  await page.evaluate("document.getElementById('redo').click()")
  const two = await delivered(2)
  const sent = await inPage(`return fake.sentOf('${two.key}')`)
  assert.deepEqual(sent.aimed, { page: 0, elements: [textBox(one.bytes).number] })
  assert.deepEqual(textBox(two.bytes).frame, moveOf(moveOf(start.frame, effect), next))
  assert.equal(await page.evaluate("document.getElementById('refused').hidden"), true, 'nothing was refused')
})

test('a stroke is taken along its path and moved the same way', inBrave, async () => {
  reader.open(sample(STROKES).bytes)
  const [stroke] = reader.elements(0)
  const [{ points }] = reader.outlines(0, [stroke.number])
  const [x, y] = points[Math.floor(points.length / 2)]
  await openEditable(STROKES)
  const point = await pointOf(0, { left: x, top: y, right: x, bottom: y })
  await page.mouse(point, { through: through(point, DRAG) })
  await eventually('return (await fake.order()).length === 1', 'one edit was applied')
  const sent = await inPage(`return fake.sentOf((await fake.order())[0])`)
  assert.deepEqual(sent.aimed.elements.length, 1)
  assert.equal(sent.change.move.length, 1)
})

test('the arrow keys move the selection by the core\'s step, Shift by the larger one, and a run of presses is one edit (#996)', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openEditable(AREAS)
  const per = await perPixel(0)
  const small = reader.step({ perPixel: per, shift: false })
  const large = reader.step({ perPixel: per, shift: true })
  assert.equal(large, small * 10)
  await page.mouse(await pointOf(0, picture.frame))
  await page.until("document.querySelector('.chosen .box')")
  await page.press('ArrowRight')
  await page.press('ArrowRight')
  await page.press('ArrowDown', 'shift')
  await page.until("document.querySelector('.chosen .lift')")
  assert.equal(await waiting(), 0, 'nothing is kept while the presses go on')
  await eventually('return (await fake.order()).length === 1', 'one edit was applied')
  const [key] = await applied()
  const sent = await inPage(`return fake.sentOf('${key}')`)
  assert.deepEqual(sent.effect, [1, 0, 0, 1, 2 * small, large])
  await new Promise((resolve) => setTimeout(resolve, 1000))
  assert.equal((await applied()).length, 1, 'a run of presses made one edit')
})

test('a selection made while a send is on its way stays once the send ends before it is drawn (#1017)', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [start, picture] = reader.elements(0)
  await openEditable(AREAS, { held: true })
  const [from, other] = await pointsOf(0, [start.frame, picture.frame])
  // Force the order of the bug: the reader's question on where the picture is, which its drawing waits for, is held;
  // the copy the send leaves is opened only once it is held, and the question is let go only after that copy's
  // answer, so the page takes the new copy while the picture is not drawn yet.
  await page.evaluate(`(() => {
    const post = Worker.prototype.postMessage
    const steps = window.steps1017 = []
    let drawing = null
    let opening = null
    Worker.prototype.postMessage = function (message, ...rest) {
      const send = () => post.call(this, message, ...rest)
      if (message?.call === 'target' && !drawing && message.args[1]?.includes(${picture.number})) {
        steps.push('drawing held')
        drawing = send
        opening?.()
        return
      }
      if (message?.call === 'open' && !steps.includes('copy asked')) {
        steps.push('copy asked')
        opening = () => {
          opening = null
          this.addEventListener('message', function answered({ data }) {
            if (data?.id !== message.id) return
            this.removeEventListener('message', answered)
            // A task later: the page has had the new copy's answer, and a renewal reads what was drawn at once.
            setTimeout(() => { Worker.prototype.postMessage = post; steps.push('drawing let go'); drawing() })
          })
          send()
        }
        if (drawing) opening()
        return
      }
      return send()
    }
  })()`)
  await page.mouse(from, { through: through(from, DRAG) })
  // The click comes once the drag made its edit: before, the drag's own edit would ask where the picture is.
  await eventually('return (await queue.waitingEdits()).length + (await fake.order()).length > 0', 'the drag made its edit')
  assert.equal(await page.evaluate(`!!document.elementFromPoint(${other.x}, ${other.y})?.closest('.page')`), true, 'the picture is in the view, under the click')
  await page.mouse(other)
  await page.until("window.steps1017.includes('drawing let go')")
  await delivered(1)
  const steps = await page.evaluate('window.steps1017')
  assert.deepEqual([steps.length, steps.at(-1)], [3, 'drawing let go'], `the order of the bug was forced: ${steps}`)
  assert.equal(await boxes(0), 1, 'the picture is still selected after the send ended first')
  const shares = await page.evaluate("['left', 'top'].map((side) => parseFloat(document.querySelector('.chosen .box').style[side]))")
  const { width, height } = reader.open(sample(AREAS).bytes).pages[0]
  assert.deepEqual(shares.map((share) => Math.round(share * 100)), [picture.frame.left / width, picture.frame.top / height].map((part) => Math.round(part * 10_000)),
    'the selection is the picture, where it was')
})

test('Escape before a run of arrow presses ends sends nothing, and the arrows keep their keys with no selection (#996)', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openEditable(AREAS)
  await page.press('ArrowDown')
  await new Promise((resolve) => setTimeout(resolve, 900))
  assert.equal(await waiting(), 0, 'nothing selected, nothing moved')
  await page.mouse(await pointOf(0, picture.frame))
  await page.until("document.querySelector('.chosen .box')")
  await page.press('ArrowLeft')
  await page.press('Escape')
  await new Promise((resolve) => setTimeout(resolve, 900))
  await nothingSent()
})

test('in a field the arrow keys stay with the field, and the selection does not move (#996)', inBrave, async () => {
  await openWithPictureSelected()
  await page.evaluate("document.getElementById('query').focus()")
  assert.equal(await focused(), 'query')
  await page.press('ArrowDown')
  await new Promise((resolve) => setTimeout(resolve, 900))
  await nothingSent()
})

test('the Edit menu moves the selection in each direction (#996)', inBrave, async () => {
  await openWithPictureSelected()
  const small = reader.step({ perPixel: await perPixel(0), shift: false })
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  await page.evaluate("document.querySelector('#edit-menu [data-command=moveLeft]').click()")
  await eventually('return (await fake.order()).length === 1', 'one edit was applied')
  const [key] = await applied()
  assert.deepEqual((await inPage(`return fake.sentOf('${key}')`)).effect, [1, 0, 0, 1, -small, 0])
})

test('Escape during a drag sends nothing, and puts the selection back where it was', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openEditable(AREAS)
  const point = await pointOf(0, picture.frame)
  const release = await page.mouse(point, { through: through(point, DRAG), hold: true })
  await page.until("document.querySelector('.chosen .lift')?.style.transform.startsWith('translate(')")
  await page.press('Escape')
  await page.until("!('moving' in document.body.dataset) && !document.querySelector('.chosen .lift').style.transform")
  await release()
  await new Promise((resolve) => setTimeout(resolve, 300))
  await nothingSent()
  // A second Escape clears the selection.
  await page.press('Escape')
  await page.until("!document.querySelector('.chosen .box')")
})

/** A drag on page 0 from empty paper at `from` to `to`, in page pixels, with the page's own scroll; `hold` answers the release. */
async function marquee([from, to], options = {}) {
  const start = await pointOf(0, { left: from.x, top: from.y, right: from.x, bottom: from.y })
  const per = await perPixel(0)
  return page.mouse(start, { ...options, through: through(start, { x: (to.x - from.x) / per, y: (to.y - from.y) / per }) })
}

const marqueeShown = () => page.evaluate("Boolean(document.querySelector('.sheet .marquee'))")

// MARK: Resize (#1011), in Brave

/** The middle of handle `name` of the selection frame, in the view. */
const handleAt = (name) => page.evaluate(`(() => {
  const { x, y, width, height } = document.querySelector('.grips .handle[data-handle=${name}]').getBoundingClientRect()
  return { x: x + width / 2, y: y + height / 2 }
})()`)
/** The selected element's box as the page draws it, in page pixels of page 0. */
const drawnBox = () => page.evaluate(`(() => {
  const sheet = document.querySelectorAll('.sheet')[0]
  const [pageWidth, pageHeight] = ['--width', '--height'].map((name) => Number(sheet.parentElement.style.getPropertyValue(name)))
  const box = sheet.querySelector('.chosen .box').style
  const [left, top, width, height] = [box.left, box.top, box.width, box.height].map(parseFloat)
  return { left: left * pageWidth / 100, top: top * pageHeight / 100, right: (left + width) * pageWidth / 100, bottom: (top + height) * pageHeight / 100 }
})()`)
/** Opens SHAPES for editing with its rectangle selected; resolves the rectangle as the reader gives it. */
async function openWithRectangleSelected() {
  reader.open(sample(SHAPES).bytes)
  const [, rectangle] = reader.elements(0)
  await openEditable(SHAPES)
  await page.mouse(await pointOf(0, { ...rectangle.frame, bottom: rectangle.frame.top + 2 }))
  await page.until("document.querySelectorAll('.grips .handle').length === 8")
  return rectangle
}
const near = (one, other, what) => assert.ok(Math.abs(one - other) <= 2, `${what}: ${one} against ${other}`)

test('a drag on a corner and on an edge resizes the selection, and the tablet receives its new size (#1011)', inBrave, async () => {
  for (const [handle, by, grows] of [['bottomRight', { x: 40, y: 30 }, ['right', 'bottom']], ['left', { x: -30, y: 25 }, ['left']]]) {
    const { frame, number } = await openWithRectangleSelected()
    const per = await perPixel(0)
    const from = await handleAt(handle)
    const release = await page.mouse(from, { through: through(from, by), hold: true })
    await page.until(`document.body.dataset.resizing === '${handle}'`)
    assert.equal(await waiting(), 0, 'nothing is kept while the pointer is down')
    // While the pointer is down, the frame follows it, the lifted ink with it.
    const side = grows[0]
    const wanted = frame[side] + Math.round((side === 'left' || side === 'right' ? by.x : by.y) * per)
    for (const end = Date.now() + WAIT; Math.abs((await drawnBox())[side] - wanted) > 2 && Date.now() < end;) {
      await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN))
    }
    near((await drawnBox())[side], wanted, `drawn ${side} while the pointer is down`)
    await page.until("document.querySelector('.chosen canvas.ink')")
    await release()
    await eventually('return (await fake.order()).length === 1', 'one edit was applied')
    const sent = await inPage(`return fake.sentOf((await fake.order())[0])`)
    assert.deepEqual(sent.aimed, { page: 0, elements: [number] })
    const [box] = sent.change.resize
    const moved = { left: by.x, right: by.x, top: by.y, bottom: by.y }
    for (const side of ['left', 'top', 'right', 'bottom']) {
      near(box[side], frame[side] + (grows.includes(side) ? Math.round(moved[side] * per) : 0), `${handle} ${side}`)
    }
    assert.deepEqual(sent.change.matrix, sent.effect, 'the core\'s map, as the effect')
    assert.deepEqual(sent.change.areas, [false], 'a stroke')
    assert.equal(sent.effect[1] + sent.effect[2], 0, 'a resize turns nothing')
    await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Resize'")
  }
})

test('a thin selection dragged from inside moves, not resizes, and keeps its handles past its ends (#1035)', inBrave, async () => {
  reader.open(sample(STROKES).bytes)
  // A short line across the page, a few page pixels high.
  const line = reader.elements(0).find(({ frame: { left, top, right, bottom } }) => bottom - top < 8 && right - left > 20)
  await openEditable(STROKES)
  const point = await pointOf(0, line.frame)
  await page.mouse(point)
  await page.until("document.querySelectorAll('.grips .handle').length === 8")
  const [from, to] = [await handleAt('topLeft'), await handleAt('bottomRight')]
  assert.ok(to.y - from.y < 8, `the line is less than 8 CSS pixels high on screen: ${to.y - from.y}`)
  // Past its end, a handle still resizes it; Escape sends nothing.
  const past = { x: (await handleAt('right')).x + 6, y: point.y }
  const resizing = await page.mouse(past, { through: through(past, { x: 30, y: 0 }), hold: true })
  await page.until("'resizing' in document.body.dataset")
  await page.press('Escape')
  await page.until("!('resizing' in document.body.dataset)")
  await resizing()
  await nothingSent()
  // From its inside, it moves.
  const release = await page.mouse(point, { through: through(point, DRAG), hold: true })
  await page.until("document.body.dataset.moving === ''")
  assert.equal(await page.evaluate("'resizing' in document.body.dataset"), false, 'a press on its inside resizes nothing')
  await release()
  await eventually('return (await fake.order()).length === 1', 'one edit was applied')
  const sent = await inPage(`return fake.sentOf((await fake.order())[0])`)
  assert.deepEqual(sent.aimed, { page: 0, elements: [line.number] })
  assert.ok(sent.change.move, `a move, not ${Object.keys(sent.change)}`)
})

/** The rectangle of SHAPES resized by `step` page pixels, as the reader gives it to a key or the menu (#1018). */
function steppedRectangle(step) {
  reader.open(sample(SHAPES).bytes)
  const [, { number, frame }] = reader.elements(0)
  return reader.resize({ page: 0, ids: [number], boxes: [frame], step })
}

test('Make Larger and Make Smaller of the Edit menu resize the selection by one step, and the tablet receives its size (#1018)', inBrave, async () => {
  for (const [name, sign] of [['larger', 1], ['smaller', -1]]) {
    const { frame } = await openWithRectangleSelected()
    const small = reader.step({ perPixel: await perPixel(0), shift: false })
    await page.evaluate("document.getElementById('edit').click()")
    await page.until("document.getElementById('edit-menu').matches(':popover-open')")
    assert.equal(await page.evaluate(`document.querySelector('#edit-menu [data-command=${name}]').getAttribute('aria-disabled')`), 'false')
    await page.evaluate(`document.querySelector('#edit-menu [data-command=${name}]').click()`)
    await eventually('return (await fake.order()).length === 1', 'one edit was applied')
    const sent = await inPage(`return fake.sentOf((await fake.order())[0])`)
    const wanted = steppedRectangle(sign * small)
    assert.deepEqual(sent.change.resize, wanted.boxes, `${name}: the core's new size`)
    assert.deepEqual(sent.effect, wanted.matrix, 'the core\'s map, as the effect')
    const [box] = sent.change.resize
    assert.deepEqual([box.left, box.top], [frame.left, frame.top], 'the top-left corner stays')
    assert.ok(sign * (box.right - frame.right) > 0, `${name}: ${JSON.stringify(box)} against ${JSON.stringify(frame)}`)
    await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Resize'")
  }
})

test('Shift and Alt with the arrows resize the selection, a run of presses is one edit the tablet receives (#1018)', inBrave, async () => {
  const { frame } = await openWithRectangleSelected()
  const small = reader.step({ perPixel: await perPixel(0), shift: false })
  await page.press('ArrowUp', 'shift', 'alt')
  await page.press('ArrowRight', 'shift', 'alt')
  await page.press('ArrowUp', 'shift', 'alt')
  await page.press('ArrowLeft', 'shift', 'alt')
  await page.until("document.querySelector('.chosen .lift')")
  assert.equal(await waiting(), 0, 'nothing is kept while the presses go on')
  await eventually('return (await fake.order()).length === 1', 'one edit was applied')
  const sent = await inPage(`return fake.sentOf((await fake.order())[0])`)
  assert.deepEqual(sent.change.resize, steppedRectangle(2 * small).boxes, 'three steps larger and one smaller')
  assert.deepEqual([sent.change.resize[0].left, sent.change.resize[0].top], [frame.left, frame.top])
  await new Promise((resolve) => setTimeout(resolve, 1000))
  assert.equal((await applied()).length, 1, 'a run of presses made one edit')
  assert.equal(await said(), COPY.resized(1, 0))
})

test('a run of resize presses waits as one edit, and one Undo brings the earlier size back (#1018)', inBrave, async () => {
  const { frame } = await openWithRectangleSelected()
  await inPage('await fake.plan({ off: true })')
  for (let press = 0; press < 3; press++) await page.press('ArrowDown', 'shift', 'alt')
  await eventually('return (await queue.waitingEdits()).length === 1', 'one edit waits')
  await new Promise((resolve) => setTimeout(resolve, 1000))
  assert.equal(await waiting(), 1, 'a run of presses is one edit')
  const [{ change }] = await inPage('return queue.waitingEdits()')
  assert.ok(width(change.resize[0]) < width(frame), 'smaller')
  await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Resize'")
  await page.evaluate("document.getElementById('undo').click()")
  await eventually('return (await queue.waitingEdits()).length === 0', 'Undo took the edit off the queue')
  for (const end = Date.now() + WAIT; Math.abs((await drawnBox()).right - frame.right) > 2 && Date.now() < end;) {
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN))
  }
  const drawn = await drawnBox()
  for (const side of ['left', 'top', 'right', 'bottom']) near(drawn[side], frame[side], `back to its size: ${side}`)
  assert.deepEqual(await applied(), [], 'nothing was sent')
})

test('Escape before a run of resize presses ends sends nothing, and a field keeps Shift and Alt with the arrows (#1018)', inBrave, async () => {
  const { frame } = await openWithRectangleSelected()
  await page.press('ArrowUp', 'shift', 'alt')
  await page.press('Escape')
  await new Promise((resolve) => setTimeout(resolve, 900))
  await nothingSent()
  const drawn = await drawnBox()
  for (const side of ['left', 'top', 'right', 'bottom']) near(drawn[side], frame[side], `back where it was: ${side}`)
  await page.mouse(await pointOf(0, { ...frame, bottom: frame.top + 2 }))
  await page.until("document.querySelector('.chosen .box')")
  await page.evaluate("document.getElementById('query').focus()")
  await page.press('ArrowUp', 'shift', 'alt')
  await new Promise((resolve) => setTimeout(resolve, 900))
  await nothingSent()
})

test('a selection with a picture dims Make Larger and Make Smaller, saying why once under both, and its keys say it too (#1018)', inBrave, async () => {
  await openWithPictureSelected()
  await new Promise((resolve) => setTimeout(resolve, 300))
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  const entries = await page.evaluate(`['larger', 'smaller'].map((name) => {
    const item = document.querySelector('#edit-menu [data-command=' + name + ']')
    const why = item.querySelector('.why')
    return [item.getAttribute('aria-disabled'), why.hidden, item.getAttribute('aria-describedby') === 'command-why-smaller']
  })`)
  assert.deepEqual(entries, [['true', true, true], ['true', false, true]], 'the reason shows once, under the last, and describes both')
  assert.equal(await page.evaluate("document.getElementById('command-why-smaller').textContent"), COPY.resizeWhy)
  // The other entries say nothing more.
  assert.equal(await page.evaluate("document.querySelector('#edit-menu [data-command=cut]').getAttribute('aria-describedby')"), null)
  await page.press('Escape')
  await page.until("!document.getElementById('edit-menu').matches(':popover-open')")
  await page.press('ArrowUp', 'shift', 'alt')
  await barSaid(COPY.resizeRefused)
  await new Promise((resolve) => setTimeout(resolve, 900))
  await nothingSent()
  // With nothing selected both are dimmed and say nothing more.
  await page.press('Escape')
  await page.until("!document.querySelector('.chosen .box')")
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  assert.deepEqual(await page.evaluate("['larger', 'smaller'].map((name) => { const item = document.querySelector('#edit-menu [data-command=' + name + ']'); return [item.getAttribute('aria-disabled'), item.querySelector('.why').hidden] })"),
    [['true', true], ['true', true]])
  await page.press('Escape')
})

test('a stroke lifted at the smallest width leaves the template where it was, with no edge of its ink (#1019)', inBrave, async () => {
  reader.open(sample(SHAPES).bytes)
  const [, , ellipse] = reader.elements(0)
  const { frame } = ellipse
  // The smallest width the renders draw, where the page is scaled down most and its ink's edge spreads furthest.
  await page.resize(SMALLEST)
  try {
    await openEditable(SHAPES)
    // A press on the ellipse's left side, on its ink; the drag takes it to the right, clear of where it was. Alt holds
    // snapping off, so no guide is drawn over the place the picture measures (#336).
    const from = await pointOf(0, { ...frame, right: frame.left + 2 })
    const release = await page.mouse(from, { through: through(from, { x: 70, y: 0 }), hold: true, alt: true })
    try {
      await page.until("document.querySelector('.chosen canvas.hole') && document.querySelector('.chosen canvas.ink')")
      // The ellipse's ink has left its old place once its box is drawn wholly to the right of it.
      await page.until(`(() => {
        const sheet = document.querySelectorAll('.sheet')[0]
        const box = sheet.getBoundingClientRect()
        const per = box.width / Number(sheet.parentElement.style.getPropertyValue('--width'))
        return sheet.querySelector('.chosen .box').getBoundingClientRect().left - box.left > ${frame.right} * per + 2
      })()`)
      await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))')
      const places = () => page.evaluate(`(() => {
        const sheet = document.querySelectorAll('.sheet')[0]
        const box = sheet.getBoundingClientRect()
        const per = box.width / Number(sheet.parentElement.style.getPropertyValue('--width'))
        const frame = ${JSON.stringify(frame)}
        // Where the ellipse was, with a CSS pixel more on each side, and as large a place of bare template under it.
        const old = { left: box.left + frame.left * per - 1, top: box.top + frame.top * per - 1, right: box.left + frame.right * per + 1, bottom: box.top + frame.bottom * per + 1 }
        const below = old.bottom - old.top + 10
        return [old, { ...old, top: old.top + below, bottom: old.bottom + below }]
      })()`)
      // The view may still scroll after the drag: the picture counts once the places are the same before and after it.
      let [old, empty] = await places()
      let shot = await page.shot()
      for (let again = await places(); JSON.stringify(again) !== JSON.stringify([old, empty]); again = await places()) {
        ;[old, empty] = again
        shot = await page.shot()
      }
      const { width, height } = pngSize(shot)
      const grey = greyPixels(shot)
      // The darkest grey of a place, in the device pixels of the picture that it holds.
      const darkest = ({ left, top, right, bottom }) => {
        let least = 255
        const [x0, x1] = [Math.max(Math.floor(left * SMALLEST.scale), 0), Math.min(Math.ceil(right * SMALLEST.scale), width)]
        const [y0, y1] = [Math.max(Math.floor(top * SMALLEST.scale), 0), Math.min(Math.ceil(bottom * SMALLEST.scale), height)]
        assert.ok(x1 - x0 > 0 && y1 - y0 > 0, 'the place is in view')
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) least = Math.min(least, grey[y * width + x])
        }
        return least
      }
      assert.ok(darkest(old) >= darkest(empty), `no pixel darker than the template where the ellipse was: ${darkest(old)} against ${darkest(empty)}`)
    } finally {
      await page.press('Escape')
      await release()
    }
  } finally {
    await page.resize({ width: 1200, height: 800 })
  }
})

test('Shift on a corner keeps the proportions, and one Undo brings the earlier size back (#1011)', inBrave, async () => {
  const { frame } = await openWithRectangleSelected()
  await inPage('await fake.plan({ off: true })')
  const from = await handleAt('bottomRight')
  await page.mouse(from, { through: through(from, { x: 60, y: 5 }), shift: 'moves' })
  await eventually('return (await queue.waitingEdits()).length === 1', 'one edit waits')
  const [{ effect, change }] = await inPage('return queue.waitingEdits()')
  assert.ok(Math.abs(effect[0] - effect[3]) < 1e-9 && effect[0] > 1, `one ratio across and down: ${effect}`)
  const [box] = change.resize
  near((box.right - box.left) / (box.bottom - box.top), (frame.right - frame.left) / (frame.bottom - frame.top), 'the proportions')
  await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Resize'")
  await page.evaluate("document.getElementById('undo').click()")
  await eventually('return (await queue.waitingEdits()).length === 0', 'Undo took the edit off the queue')
  // The page draws the selection again once the queue said the edit left it.
  for (const end = Date.now() + WAIT; Math.abs((await drawnBox()).right - frame.right) > 2 && Date.now() < end;) {
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN))
  }
  const drawn = await drawnBox()
  for (const side of ['left', 'top', 'right', 'bottom']) near(drawn[side], frame[side], `back to its size: ${side}`)
  assert.deepEqual(await applied(), [], 'nothing was sent')
})

test('Escape during a resize sends nothing, and a selection with a picture shows no handle (#1011)', inBrave, async () => {
  const { frame } = await openWithRectangleSelected()
  const from = await handleAt('right')
  const release = await page.mouse(from, { through: through(from, DRAG), hold: true })
  await page.until("document.body.dataset.resizing === 'right'")
  await page.press('Escape')
  await page.until("!('resizing' in document.body.dataset)")
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [])
  const drawn = await drawnBox()
  for (const side of ['left', 'top', 'right', 'bottom']) near(drawn[side], frame[side], `back where it was: ${side}`)
  await release()
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await waiting(), 0, 'the release after Escape makes no edit')

  // The core refuses a picture's resize, so its selection shows no handle and nothing lifts for one.
  await openWithPictureSelected()
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await page.evaluate("document.querySelectorAll('.grips .handle').length"), 0)
})

test('a press inside a small selection moves it: its handles take only their own squares and outside the frame (#1011)', inBrave, async () => {
  const text = textBox(sample(AREAS).bytes)
  await openEditable(AREAS)
  await page.evaluate(`(() => {
    const zoom = document.getElementById('zoom')
    zoom.value = [...zoom.options].find(({ textContent }) => textContent === '25%').value
    zoom.dispatchEvent(new Event('change'))
  })()`)
  await page.until("document.getElementById('zoom').selectedOptions[0].textContent === '25%'")
  await drawn(AREAS)
  const middle = await pointOf(0, text.frame)
  await page.mouse(middle)
  await page.until("document.querySelectorAll('.grips .handle').length === 8")
  const [top, bottom] = [await handleAt('top'), await handleAt('bottom')]
  assert.ok(bottom.y - top.y < 24, `a frame smaller than two hit areas: ${bottom.y - top.y}`)
  await page.mouse(middle, { through: through(middle, DRAG) })
  await eventually('return (await fake.order()).length === 1', 'one edit was applied')
  const sent = await inPage(`return fake.sentOf((await fake.order())[0])`)
  assert.ok(sent.change.move, `a move, not a resize: ${JSON.stringify(sent.change)}`)
  // The visible square of a handle still resizes.
  const corner = await handleAt('bottomRight')
  await page.mouse(corner, { through: through(corner, { x: 20, y: 0 }) })
  await eventually('return (await fake.order()).length === 2', 'a second edit was applied')
  assert.ok((await inPage(`return fake.sentOf((await fake.order())[1])`)).change.resize, 'a resize')
})

test('a handle over the paper\'s edge shows and takes a press only where it is not cut (#1011)', inBrave, async () => {
  const { pages } = reader.open(sample(SHAPES).bytes)
  await openWithRectangleSelected()
  // The edits wait, so the frame stays where each resize put it.
  await inPage('await fake.plan({ off: true })')
  const waitingWith = async (count) => eventually(`return (await queue.waitingEdits()).length === ${count}`, `${count} edits wait`)
  // Pulled past the page's right edge, the frame stops at it, and its right handles sit on it.
  const from = await handleAt('right')
  const edge = await page.evaluate("document.querySelector('.sheet').getBoundingClientRect().right")
  await page.mouse(from, { through: through(from, { x: edge + 40 - from.x, y: 0 }) })
  await waitingWith(1)
  const [{ change: { resize: [box] } }] = await inPage('return queue.waitingEdits()')
  assert.equal(box.right, pages[0].width, 'kept on the page')
  await page.until(`(() => {
    const handle = document.querySelector('.grips .handle[data-handle=right]')
    if (!handle) return false
    const { x, width } = handle.getBoundingClientRect()
    return Math.abs(x + width / 2 - ${edge}) < 2
  })()`)
  const handle = await handleAt('right')
  // Shown: a press just past the paper's edge, on the handle's square, starts a resize.
  const press = { x: edge + 2, y: handle.y }
  await page.mouse(press, { through: through(press, { x: -20, y: 0 }) })
  await waitingWith(2)
  // Cut: further out, where the handle's press area is not drawn, nothing starts.
  const out = { x: edge + 11, y: handle.y }
  await page.mouse(out, { through: through(out, { x: -20, y: 0 }) })
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await waiting(), 2, 'no edit from where nothing shows')
})

test('a drag on empty paper draws a rectangle and selects the two of three elements it touches (#1010)', inBrave, async () => {
  await openEditable(SHAPES)
  const release = await marquee(OVER_TWO, { hold: true })
  await page.until("document.querySelector('.sheet .marquee') && document.body.dataset.marking === ''")
  assert.equal(await boxes(0), 0, 'nothing is selected before the release')
  await release()
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 2")
  assert.equal(await said(), COPY.selected(2, 0))
  assert.equal(await marqueeShown(), false, 'the rectangle goes with the release')
  assert.equal(await page.evaluate("'marking' in document.body.dataset"), false)
  assert.equal(await waiting(), 0, 'a selection makes no edit')
})

test('a drag on empty paper with Shift adds what it touches, and Escape during one keeps the selection as it was (#1010)', inBrave, async () => {
  await openEditable(SHAPES)
  await marquee(OVER_ELLIPSE)
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 1")
  const before = await page.evaluate("document.querySelector('.chosen .box').getAttribute('style')")
  // Escape while the button is still down: no rectangle, and the ellipse alone stays selected.
  const release = await marquee(OVER_TWO, { hold: true })
  await page.until("document.querySelector('.sheet .marquee')")
  await page.press('Escape')
  await page.until("!document.querySelector('.sheet .marquee') && !('marking' in document.body.dataset)")
  await release()
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await boxes(0), 1)
  assert.equal(await page.evaluate("document.querySelector('.chosen .box').getAttribute('style')"), before, 'the same element')
  assert.equal(await said(), COPY.selected(1, 0))
  // Shift adds the line to the ellipse.
  await marquee(OVER_LINE, { shift: true })
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 2")
  assert.equal(await said(), COPY.selected(2, 0))
  // Without Shift, the same drag replaces it.
  await marquee(OVER_LINE)
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 1")
  assert.notEqual(await page.evaluate("document.querySelector('.chosen .box').getAttribute('style')"), before)
})

/** Holds the reader's next `click` question, as a slow reader would; `window.letClickGo()` sends it. */
const holdClick = () => page.evaluate(`(() => {
  const post = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (message, ...rest) {
    if (message?.call !== 'click') return post.call(this, message, ...rest)
    Worker.prototype.postMessage = post
    window.letClickGo = () => post.call(this, message, ...rest)
  }
})()`)

/** Selects the ellipse, then presses, on empty paper by default, with the reader's answer held; `cancel` ends the press, and the answer comes. */
async function cancelledBeforeAnswer(cancel, pressOn = () => OVER_TWO) {
  await openEditable(SHAPES)
  await marquee(OVER_ELLIPSE)
  await page.until("document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === 1")
  const before = await page.evaluate("document.querySelector('.chosen .box').getAttribute('style')")
  await holdClick()
  const release = await marquee(pressOn(), { hold: true })
  await page.until('Boolean(window.letClickGo)')
  await cancel()
  await page.evaluate('window.letClickGo()')
  await new Promise((resolve) => setTimeout(resolve, 400))
  await release()
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await boxes(0), 1, 'the earlier selection is kept')
  assert.equal(await page.evaluate("document.querySelector('.chosen .box').getAttribute('style')"), before, 'the same element')
  assert.equal(await marqueeShown(), false)
  assert.equal(await page.evaluate("'marking' in document.body.dataset"), false)
}

test('a press cancelled by the browser before the reader answers keeps the selection (#1020)', inBrave, async () => {
  await cancelledBeforeAnswer(() => page.evaluate(`document.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true }))`))
})

test('Escape before the reader answers a press keeps the selection (#1020)', inBrave, async () => {
  await cancelledBeforeAnswer(() => page.press('Escape'))
})

test('Escape before the reader answers a press on another element keeps the selection (#1020)', inBrave, async () => {
  /** A press that stays on the middle of the line, the first element of the page. */
  const onLine = () => {
    const { left, top, right, bottom } = reader.elements(0)[0].frame
    const at = { x: (left + right) / 2, y: (top + bottom) / 2 }
    return [at, at]
  }
  reader.open(sample(SHAPES).bytes)
  await cancelledBeforeAnswer(() => page.press('Escape'), onLine)
})

test('the resize cursor goes when a resize ends without a mouse move (#1020)', inBrave, async () => {
  await openWithRectangleSelected()
  const from = await handleAt('right')
  const release = await page.mouse(from, { through: through(from, DRAG), hold: true })
  await page.until("document.body.dataset.resizing === 'right'")
  await release()
  await page.until("!('resizing' in document.body.dataset)")
  await new Promise((resolve) => setTimeout(resolve, 300))
  await page.press('Escape')
  await page.until("!document.querySelector('.chosen .box')")
  assert.equal(await page.evaluate("document.querySelectorAll('[data-handle]').length"), 0, 'no handle and no handle cursor')
})

test('the first drag shows the notice before the first edit, and Cancel keeps none', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openEditable(AREAS, { on: false })
  const point = await pointOf(0, picture.frame)
  await page.mouse(point, { through: through(point, DRAG) })
  await page.until("document.getElementById('editing').open")
  await page.press('Escape')
  await page.until("!document.getElementById('editing').open")
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [])
})

test('a note of this computer is edited: a drag keeps one edit, and the line says it is not downloaded (#683)', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openFile(AREAS)
  await inPage('await editing.turnOnEditing()')
  assert.doesNotMatch(await page.evaluate("document.getElementById('place').textContent"), /Read-Only/)
  const point = await pointOf(0, picture.frame)
  await page.mouse(point, { through: through(point, DRAG) })
  await eventually('return (await queue.waitingEdits()).length === 1', 'the drag keeps one edit')
  await page.until(`document.getElementById('sync-word').textContent === ${JSON.stringify(COPY.sync({ is: 'waiting', count: 1, download: true }))}`)
})

test('a command uses the page of the selection, not the page in view', inBrave, async () => {
  reader.open(sample(STROKES).bytes)
  const first = reader.elements(0)
  const [{ points }] = reader.outlines(0, [first[0].number])
  const [x, y] = points[Math.floor(points.length / 2)]
  await openEditable(STROKES)
  await page.mouse(await pointOf(0, { left: x, top: y, right: x, bottom: y }))
  await page.until("document.querySelector('.chosen .box')")
  // The second page comes into view and becomes the current one; the selection stays on the first.
  await page.evaluate("document.getElementById('list').children[1].firstElementChild.click()")
  await page.until("document.getElementById('place').textContent.startsWith('Page 2 of 2')")
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  await page.evaluate("document.querySelector('#edit-menu [data-command=selectAll]').click()")
  await page.until(`document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === ${first.length}`)
  assert.equal(await boxes(1), 0)
  assert.equal(await said(), COPY.selected(first.length, 0))
  // With nothing selected, Select All takes the page in view.
  await page.press('Escape')
  await page.until("!document.querySelector('.chosen .box')")
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('a', 'control')
  await page.until(`document.querySelectorAll('.sheet')[1].querySelectorAll('.chosen .box').length === ${reader.elements(1).length}`)
})

test('the context menu holds the commands of the bar, and works by keyboard', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [, picture] = reader.elements(0)
  await openEditable(AREAS)
  // The bar's Edit opens the menu, as a menu button.
  assert.deepEqual(await page.evaluate("['aria-haspopup', 'aria-controls'].map((name) => document.getElementById('edit').getAttribute(name))"), ['menu', 'edit-menu'])
  await page.evaluate("document.getElementById('edit').focus()")
  await page.press('Enter')
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  const fromBar = await menuNames()
  assert.equal(await page.evaluate("document.getElementById('edit').getAttribute('aria-expanded')"), 'true')
  assert.equal(await focused(), 'selectAll')
  await page.press('Escape')
  await page.until("!document.getElementById('edit-menu').matches(':popover-open')")
  assert.equal(await focused(), 'edit', 'the focus goes back to Edit')

  // A right click on the picture selects it and opens the same menu there.
  const point = await pointOf(0, picture.frame)
  await page.mouse(point, { button: 'right' })
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  assert.deepEqual(await menuNames(), fromBar)
  assert.deepEqual(fromBar, Object.values(COPY.commands))
  assert.equal(await boxes(0), 1)
  assert.equal(await page.evaluate("document.getElementById('edit-menu').getAttribute('role')"), 'menu')
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#edit-menu > *')].map((item) => [item.getAttribute('role'), item.getAttribute('aria-keyshortcuts')])"),
    [['menuitem', 'Control+X Meta+X'], ['menuitem', 'Control+C Meta+C'], ['menuitem', null], ['menuitem', 'Delete Backspace'],
      // Duplicate, above, and Convert to Text have no keys (#335, #342).
      ['menuitem', null], ...['Left', 'Right', 'Up', 'Down'].map((name) => ['menuitem', `Arrow${name} Shift+Arrow${name}`]),
      ['menuitem', 'Shift+Alt+ArrowUp Shift+Alt+ArrowRight'], ['menuitem', 'Shift+Alt+ArrowDown Shift+Alt+ArrowLeft'],
      // Align and Distribute have no keys (#336).
      ...Array.from({ length: 8 }, () => ['menuitem', null]), ['menuitem', 'Control+A Meta+A'],
      // Nor do the rulers and the grid.
      ['menuitem', null], ['menuitem', null], ['menuitem', 'Escape']])
  // The arrows go round, Home and End go to the ends.
  const commands = Object.keys(COPY.commands)
  assert.deepEqual(commands, ['cut', 'copy', 'duplicate', 'delete', 'convertText', 'moveLeft', 'moveRight', 'moveUp', 'moveDown', 'larger', 'smaller', 'alignLeft', 'alignCenter',
    'alignRight', 'alignTop', 'alignMiddle', 'alignBottom', 'distributeHorizontally', 'distributeVertically', 'selectAll', 'rulers', 'grid', 'deselect'])
  assert.equal(await focused(), 'cut', 'with something selected the first command is Cut')
  await page.press('ArrowUp')
  assert.equal(await focused(), 'deselect')
  await page.press('ArrowDown')
  assert.equal(await focused(), 'cut')
  await page.press('End')
  assert.equal(await focused(), 'deselect')
  await page.press('Home')
  assert.equal(await focused(), 'cut')
  // Enter runs a command and closes the menu: the last one, Deselect.
  await page.press('End')
  await page.press('Enter')
  await page.until("!document.getElementById('edit-menu').matches(':popover-open') && !document.querySelector('.chosen .box')")

  // The keyboard's menu key and Shift+F10 open it from the pages, and Escape gives the focus back to them.
  for (const keys of [['ContextMenu'], ['F10', 'shift']]) {
    await page.evaluate("document.getElementById('pages').focus()")
    await page.press(...keys)
    await page.until("document.getElementById('edit-menu').matches(':popover-open')")
    assert.equal(await focused(), 'selectAll', keys.join('+'))
    assert.equal(await page.evaluate("document.querySelector('#edit-menu [data-command=deselect]').getAttribute('aria-disabled')"), 'true')
    await page.press('Escape')
    await page.until("!document.getElementById('edit-menu').matches(':popover-open')")
    assert.equal(await focused(), 'pages')
    assert.equal(await menuOpen(), false)
  }
  assert.equal(await waiting(), 0, 'no command made an edit')
})

test('a drag on empty paper selects nothing, moves nothing and leaves Find working', inBrave, async () => {
  await openEditable(AREAS)
  const point = await page.evaluate("(() => { const { left, top } = document.querySelector('.sheet').getBoundingClientRect(); return { x: left + 20, y: top + 20 } })()")
  await page.mouse(point, { through: through(point, DRAG) })
  assert.equal(await boxes(0), 0)
  assert.equal(await page.evaluate("'moving' in document.body.dataset"), false)
  assert.equal(await waiting(), 0)
  await page.press('f', 'control')
  assert.equal(await page.evaluate("document.activeElement.id"), 'query')
})

// MARK: Delete, Backspace and Cut (#883)

/** The keys of each command, as the platform's shortcut: Delete and Backspace, and Control with X. */
const REMOVING = [['Delete'], ['Backspace']]
/** A checksum of the first page's pixels as the page shows them: an expression for the page. */
const PAGE_SUM = `(() => {
  const canvas = document.querySelector('.sheet > canvas')
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
  let sum = 2166136261
  for (let at = 0; at < data.length; at += 4) sum = Math.imul(sum ^ data[at], 16777619)
  return sum >>> 0
})()`
const strokes = (bytes) => {
  reader.open(bytes)
  return reader.elements(0).filter(({ kind }) => kind === 'stroke').map(({ number }) => number)
}
/** The point of the view on a stroke of the note as `bytes` hold it: the middle of its path. */
async function onStroke(bytes, number) {
  reader.open(bytes)
  const [{ points }] = reader.outlines(0, [number])
  const [x, y] = points[Math.floor(points.length / 2)]
  return pointOf(0, { left: x, top: y, right: x, bottom: y })
}
/** Selects strokes `numbers` of page 1, the first by a click and each other with Shift. */
async function selectStrokes(bytes, numbers) {
  for (const [at, number] of numbers.entries()) {
    await page.mouse(await onStroke(bytes, number), { shift: at > 0 })
    // The reader answers a press after the mouse is up: the next press waits for the selection it makes.
    await page.until(`document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === ${at + 1}`)
  }
  await page.evaluate("document.getElementById('pages').focus()")
}
/** What the stand-in was asked for the edit `key`: its aim and its change, without the base. */
const sentWithout = async (key) => {
  const { base, ...sent } = await inPage(`return fake.sentOf('${key}')`)
  return sent
}
const clipboardTypes = () => page.evaluate('(async () => (await navigator.clipboard.read()).flatMap(({ types }) => types))()')
/** The bar's sentence, once it is `sentence`. */
const barSaid = (sentence) => page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(sentence)}`)
/** Lets the page's clipboard take pictures, and counts what it is asked to write: `globalThis.writes`. */
async function watchClipboard(fails = false) {
  await page.brave.send('Browser.grantPermissions', {
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: `chrome-extension://${new URL(page.url).host}`,
  })
  await page.evaluate(`(() => {
    const real = navigator.clipboard.write.bind(navigator.clipboard)
    globalThis.writes = []
    navigator.clipboard.write = async (items) => {
      // What the queue held when the clipboard was asked: Cut writes first.
      const waiting = (await (await import('./queue.js')).waitingEdits()).length
      globalThis.writes.push(waiting)
      if (${fails}) throw new DOMException('no', 'NotAllowedError')
      return real(items)
    }
  })()`)
}

for (const [key] of REMOVING) {
  test(`${key} removes the selection as one edit that the page draws at once, and the tablet's copy lacks those elements`, inBrave, async () => {
    const start = sample(STROKES).bytes
    const [, second, , , , , seventh] = strokes(start)
    await openEditable(STROKES, { held: true })
    const untouched = await page.evaluate(PAGE_SUM)
    await selectStrokes(start, [second, seventh])
    await page.press(key)
    await page.until(`${PAGE_SUM} !== ${untouched}`)
    // The page draws the removal while the edit is made, and clears the selection once it is kept, then says so:
    // the selection is read after the sentence, never between the two (CI run 52182311818 met it there).
    await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.removed(2, 0))}`)
    assert.equal(await boxes(0), 0, 'nothing stays selected')
    const one = await delivered(1)
    const sent = await sentWithout(one.key)
    assert.deepEqual(sent.aimed, { page: 0, elements: [second, seventh] })
    assert.equal(sent.effect, 'removed')
    assert.equal(sent.change.remove.length, 2)
    assert.equal(strokes(one.bytes).length, strokes(start).length - 2, 'the stand-in wrote the removal with the shared writer')
    assert.equal(await waiting(), 0)
    // A second removal, on the copy the first one left.
    const left = strokes(one.bytes)
    await selectStrokes(one.bytes, [left[2]])
    await page.press(key)
    assert.equal(strokes((await delivered(2)).bytes).length, strokes(start).length - 3)
  })
}

test('Edit › Cut puts a picture of the selection on the clipboard before it removes it, and Control+X does the same', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first, second] = strokes(start)
  await openEditable(STROKES, { held: true })
  await watchClipboard()
  await selectStrokes(start, [first, second])
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  assert.equal(await page.evaluate("document.querySelector('#edit-menu [data-command=cut]').getAttribute('aria-disabled')"), 'false')
  await page.evaluate("document.querySelector('#edit-menu [data-command=cut]').click()")
  const one = await delivered(1)
  assert.deepEqual(await page.evaluate('globalThis.writes'), [0], 'the clipboard was asked while no edit was kept')
  // The picture, the same as HTML marked with Ink Pages' own clipping (#881, #327), and the words recognized in it.
  reader.open(start)
  const words = reader.clipping(0, [first, second]).text
  assert.deepEqual((await clipboardTypes()).sort(), ['image/png', 'text/html', ...(words ? ['text/plain'] : [])])
  const size = await page.evaluate(`(async () => {
    const [item] = await navigator.clipboard.read()
    const picture = await createImageBitmap(await item.getType('image/png'))
    return [picture.width, picture.height]
  })()`)
  assert.ok(size.every((side) => side > 0), `a picture of ${size}`)
  assert.deepEqual((await sentWithout(one.key)).aimed.elements, [first, second])

  const left = strokes(one.bytes)
  await selectStrokes(one.bytes, [left[0]])
  await page.press('x', 'control')
  const two = await delivered(2)
  assert.deepEqual((await page.evaluate('globalThis.writes')), [0, 0])
  assert.equal(strokes(two.bytes).length, strokes(start).length - 3)
})

// MARK: Copy and Paste of ink (#327)

/** The clipboard's HTML as Ink Pages wrote it, unsanitized, as a paste in the page reads it. */
const clipboardHtml = () => page.evaluate(`(async () => {
  const [item] = await navigator.clipboard.read({ unsanitized: ['text/html'] })
  return item.getType('text/html').then((blob) => blob.text())
})()`)
/** The reader's clipping that `html` holds. */
const clippingOf = (html) => page.evaluate(`JSON.parse(new DOMParser().parseFromString(${JSON.stringify(html)}, 'text/html')
  .querySelector('[data-ink-pages]').getAttribute('data-ink-pages'))`)
/** Pastes `html` as the system's paste does, on the pages. */
const pasteHtml = (html) => page.evaluate(`(() => {
  const data = new DataTransfer()
  data.setData('text/html', ${JSON.stringify(html)})
  document.getElementById('pages').focus()
  document.getElementById('pages').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
})()`)
/** HTML marked as Ink Pages' own, with `clipping` in it. */
const markedHtml = (clipping) => `<img data-ink-pages="${JSON.stringify(clipping).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" alt="">`
/** The one offset that moves every point of `from` onto `to`, each a list of strokes; fails when there is none. */
function offsetOf(from, to) {
  assert.equal(to.length, from.length)
  const [dx, dy] = [to[0].points[0][0] - from[0].points[0][0], to[0].points[0][1] - from[0].points[0][1]]
  for (const [at, stroke] of from.entries()) {
    assert.deepEqual(to[at], { ...stroke, points: stroke.points.map(([x, y]) => [x + dx, y + dy]) }, 'the layout is kept')
  }
  return { dx, dy }
}

test('the reader\'s clipping holds the strokes of a selection where the page shows them, and its words (#327)', needsBuild, () => {
  const start = sample(STROKES).bytes
  const [first, second] = strokes(start)
  reader.open(start)
  const clipping = reader.clipping(0, [first, second])
  assert.deepEqual(clipping.held, [])
  assert.deepEqual(clipping.elements.map(({ kind }) => kind), ['stroke', 'stroke'])
  const [one] = reader.outlines(0, [first])
  assert.ok(clipping.elements[0].points.length >= 2 && clipping.elements[0].points.length <= one.points.length)
  assert.equal(typeof clipping.text, 'string')
  // A text box keeps its text and its size; a shape is held, never left out unnamed; a number not on the page is a
  // failure.
  reader.open(sample(AREAS).bytes)
  const [text, picture] = reader.elements(0)
  const areas = reader.clipping(0, [text.number, picture.number])
  assert.deepEqual([areas.held, areas.elements.map(({ kind }) => kind)], [[], ['text', 'picture']])
  const [typed] = areas.elements
  assert.deepEqual(Object.keys(typed).sort(), ['fontSize', 'kind', 'rect', 'text'])
  assert.ok(typed.text.length > 0 && Number.isInteger(typed.fontSize), 'the text box\'s own text and size')
  assert.deepEqual(typed.rect, text.frame)
  reader.open(sample(SHAPES).bytes)
  const shapes = reader.clipping(0, reader.selectAll(0).ids)
  assert.deepEqual([shapes.held, shapes.elements], [['shape'], []])
  reader.open(sample(AREAS).bytes)
  assert.throws(() => reader.clipping(0, [9999]), { kind: 'damaged' })
  // A paste lands in the middle of the page seen, its layout kept, and one wider than the safe area lands nowhere.
  const seen = [{ page: 0, seen: { left: 0, top: 0, right: 1920, bottom: 2560 }, area: 1 }]
  const pasted = reader.paste({ seen, elements: clipping.elements })
  assert.equal(pasted.page, 0)
  offsetOf(clipping.elements, pasted.elements)
  const wide = [{ kind: 'stroke', points: [[0, 10], [1900, 10]], penColor: 0, thickness: 400 }]
  assert.equal(reader.paste({ seen, elements: wide }), null)
})

test('Edit › Copy and Control+C put the selection on the clipboard and remove nothing; a paste of it is one edit that keeps its layout (#327)', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first, second] = strokes(start)
  await openEditable(STROKES, { held: true })
  await watchClipboard()
  await selectStrokes(start, [first, second])
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  assert.equal(await page.evaluate("document.querySelector('#edit-menu [data-command=copy]').getAttribute('aria-disabled')"), 'false')
  await page.evaluate("document.querySelector('#edit-menu [data-command=copy]').click()")
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.copied(2, 0))}`)
  assert.deepEqual(await page.evaluate('globalThis.writes'), [0])
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [], 'Copy removes nothing')
  assert.equal(await boxes(0), 2, 'the selection stays')
  const html = await clipboardHtml()
  reader.open(start)
  const clipping = reader.clipping(0, [first, second])
  assert.deepEqual(await clippingOf(html), clipping, 'the clipboard holds the reader\'s clipping')

  await pasteHtml(html)
  const one = await delivered(1)
  const sent = await sentWithout(one.key)
  assert.deepEqual(sent.aimed, { page: 0, elements: [] }, 'an insert names its page alone')
  assert.ok(sent.effect == null, 'an insert has no effect')
  offsetOf(clipping.elements, sent.change.insert)
  assert.equal(strokes(one.bytes).length, strokes(start).length + 2, 'the stand-in wrote both strokes with the shared writer')
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.pasted(2, 0))}`)
  assert.equal(await boxes(0), 2, 'what was pasted is selected')

  // Control+C copies too, and still removes nothing.
  const left = strokes(one.bytes)
  await selectStrokes(one.bytes, [left[0]])
  await page.press('c', 'control')
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.copied(1, 0))}`)
  assert.deepEqual(await page.evaluate('globalThis.writes'), [0, 0])
  assert.equal((await applied()).length, 1)
})

test('a duplicate has the kinds, tones and order of the original, one step beside it, and a page with no room gives none (#335)', needsBuild, () => {
  const start = sample(STROKES).bytes
  reader.open(start)
  const { elements } = reader.clipping(0, strokes(start))
  let [from, last] = [elements, null]
  for (const at of [1, 2, 3]) {
    const copy = reader.duplicate({ page: 0, elements: from, last })
    assert.equal(copy.page, 0)
    assert.deepEqual(offsetOf(elements, copy.elements), { dx: last ? last.dx * at : copy.last.dx, dy: last ? last.dy * at : copy.last.dy })
    ;[from, last] = [copy.elements, copy.last]
  }
  reader.open(sample(AREAS).bytes)
  const areas = reader.clipping(0, reader.elements(0).map(({ number }) => number)).elements
  const { elements: copied, last: { dx, dy } } = reader.duplicate({ page: 0, elements: areas, last: null })
  assert.deepEqual(copied, areas.map((element) => (element.kind === 'stroke'
    ? { ...element, points: element.points.map(([x, y]) => [x + dx, y + dy]) }
    : { ...element, rect: { left: element.rect.left + dx, top: element.rect.top + dy, right: element.rect.right + dx, bottom: element.rect.bottom + dy } })))
  const whole = [{ kind: 'stroke', points: [[128, 0], [1792, 2444]], penColor: 0, thickness: 400 }]
  assert.equal(reader.duplicate({ page: 0, elements: whole, last: null }), null)
})

test('Edit › Duplicate three times in a row puts three copies at equal distances, each one edit and selected (#335)', inBrave, async () => {
  const start = sample(STROKES).bytes
  const picked = strokes(start).slice(0, 2)
  reader.open(start)
  const { elements } = reader.clipping(0, picked)
  await openEditable(STROKES, { held: true })
  await selectStrokes(start, picked)
  let step = null
  for (const at of [1, 2, 3]) {
    await page.evaluate("document.getElementById('selection-said').textContent = ''")
    await page.evaluate("document.getElementById('edit').click()")
    await page.until("document.getElementById('edit-menu').matches(':popover-open')")
    await page.evaluate("document.querySelector('#edit-menu [data-command=duplicate]').click()")
    await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.duplicated(2, 0))}`)
    const one = await delivered(at)
    const moved = offsetOf(elements, (await sentWithout(one.key)).change.insert)
    step ??= moved
    assert.ok(step.dx !== 0 || step.dy !== 0, 'the copy is beside the original')
    assert.deepEqual(moved, { dx: step.dx * at, dy: step.dy * at })
    assert.equal(strokes(one.bytes).length, strokes(start).length + 2 * at)
    assert.equal(await boxes(0), 2, 'the copy is selected')
  }
})

test('a Cut pasted with the next page in view lands there, and in a note of another connection too (#327, #881)', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first] = strokes(start)
  await openEditable(STROKES, { held: true })
  await watchClipboard()
  await selectStrokes(start, [first])
  await page.press('x', 'control')
  await delivered(1)
  const html = await clipboardHtml()
  const clipping = await clippingOf(html)
  // Page 2 fills more of the view once page 1's top is 0.3 of the way down it.
  await page.evaluate(`(() => {
    const pages = document.getElementById('pages')
    const second = document.querySelectorAll('.sheet')[1]
    pages.scrollTo({ top: pages.scrollTop + second.getBoundingClientRect().top - pages.getBoundingClientRect().top - 0.3 * pages.clientHeight, behavior: 'instant' })
  })()`)
  await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))')
  await pasteHtml(html)
  const two = await delivered(2)
  const sent = await sentWithout(two.key)
  assert.deepEqual(sent.aimed, { page: 1, elements: [] })
  offsetOf(clipping.elements, sent.change.insert)
  await page.until("document.querySelectorAll('.sheet')[1].querySelectorAll('.chosen .box').length === 1")

  // A note of this computer is another connection: the same clipping is one edit there, kept for its copy.
  await openFile(STROKES)
  await inPage('await editing.turnOnEditing()')
  await pasteHtml(html)
  await eventually('return (await queue.waitingEdits()).length === 1', 'the paste is kept on the note of this computer')
  const [edit] = await inPage('return queue.waitingEdits()')
  assert.deepEqual(edit.target.elements, [])
  offsetOf(clipping.elements, edit.change.insert)
})

test('a paste of a shape alone names it, and one larger than the safe area is refused; nothing changes (#327)', inBrave, async () => {
  await openEditable(STROKES, { held: true })
  const untouched = await page.evaluate(PAGE_SUM)
  const wide = { kind: 'stroke', points: [[0, 10], [1900, 10]], penColor: 0, thickness: 400 }
  for (const [clipping, sentence] of [
    [{ elements: [], held: ['shape'], text: '' }, COPY.pasteHeld(['shape'], false)],
    [{ elements: [wide], held: [], text: '' }, COPY.pasteTooLarge],
    [{ elements: 'none' }, COPY.pasteCut],
  ]) {
    await page.evaluate("document.getElementById('bar-notice').textContent = ''")
    await pasteHtml(markedHtml(clipping))
    await barSaid(sentence)
  }
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [])
  assert.equal(await page.evaluate(PAGE_SUM), untouched)
})

test('a Copy clears the bar\'s last sentence; a text box pasted stays text, and shapes alone are only a picture (#327)', inBrave, async () => {
  const start = sample(AREAS).bytes
  reader.open(start)
  const [text] = reader.elements(0)
  await openEditable(AREAS, { held: true })
  await watchClipboard()
  await pasteHtml(markedHtml({ elements: 'none' }))
  await barSaid(COPY.pasteCut)
  // A Copy of the text box replaces the refusal in the bar with nothing: its paste writes it.
  await page.mouse(await pointOf(0, text.frame))
  await page.until("document.querySelectorAll('.chosen .box').length === 1")
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('c', 'control')
  await barSaid('')
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.copied(1, 0))}`)
  const html = await clipboardHtml()
  const clipping = await clippingOf(html)
  assert.deepEqual(clipping, reader.clipping(0, [text.number]), 'the clipboard holds the text box with its text')
  await pasteHtml(html)
  const one = await delivered(1)
  const sent = await sentWithout(one.key)
  assert.deepEqual(sent.aimed, { page: 0, elements: [] })
  const [pasted] = sent.change.insert
  assert.deepEqual({ ...pasted, rect: clipping.elements[0].rect }, clipping.elements[0], 'the same text at the same size')
  reader.open(one.bytes)
  const boxes = reader.elements(0).filter(({ kind }) => kind === 'textBox')
  assert.deepEqual(boxes.map(({ frame }) => frame), [text.frame, pasted.rect], 'the stand-in wrote it with the shared writer')
  assert.equal(await waiting(), 0)

  // Shapes alone: the bar says they are a picture for other apps only.
  await openEditable(SHAPES)
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('a', 'control')
  await page.until("document.querySelectorAll('.chosen .box').length > 0")
  await page.press('c', 'control')
  await barSaid(COPY.copiedAsPicture(['shape']))
})

test('Edit › Delete is a command too, and runs on the selection of its page', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first] = strokes(start)
  await openEditable(STROKES, { held: true })
  await selectStrokes(start, [first])
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  await page.evaluate("document.querySelector('#edit-menu [data-command=delete]').click()")
  assert.equal(strokes((await delivered(1)).bytes).length, strokes(start).length - 1)
  // With nothing selected the commands cannot run.
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  const disabled = await page.evaluate("['cut', 'copy', 'delete'].map((name) => document.querySelector(`#edit-menu [data-command=${name}]`).getAttribute('aria-disabled'))")
  assert.deepEqual(disabled, ['true', 'true', 'true'])
})

test('a removal whose edit is not kept says nothing was removed, and the selection stays (#1004)', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first, second] = strokes(start)
  // Editing is off: the notice opens, and Cancel keeps no edit.
  await openEditable(STROKES, { on: false, held: true })
  await selectStrokes(start, [first, second])
  await page.press('Delete')
  await page.until("document.getElementById('editing').open")
  await page.press('Escape')
  await page.until("!document.getElementById('editing').open")
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await waiting(), 0)
  assert.notEqual(await said(), COPY.removed(2, 0))
  assert.equal(await boxes(0), 2, 'the selection stays')
})

test('a Cut whose clipboard fails removes nothing, and says so in one sentence', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first] = strokes(start)
  await openEditable(STROKES, { held: true })
  await watchClipboard(true)
  await selectStrokes(start, [first])
  await page.press('x', 'control')
  await barSaid(COPY.cutFailed)
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.deepEqual(await page.evaluate('globalThis.writes'), [0])
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [])
  assert.equal(await boxes(0), 1, 'the selection stays')
  // Delete needs no clipboard, so it still works.
  await page.press('Delete')
  assert.equal(strokes((await delivered(1)).bytes).length, strokes(start).length - 1)
})

test('nothing is removed while the person types in a field or picks in a list', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first] = strokes(start)
  await openEditable(STROKES, { held: true })
  await watchClipboard()
  await selectStrokes(start, [first])
  for (const focus of ["document.getElementById('query').focus()", "document.querySelector('#list button').focus()", "document.getElementById('zoom').focus()"]) {
    await page.evaluate(focus)
    for (const [key, ...held] of [['Delete'], ['Backspace'], ['x', 'control']]) await page.press(key, ...held)
  }
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [])
  assert.deepEqual(await page.evaluate('globalThis.writes'), [])
  assert.equal(await boxes(0), 1)
})

test('a read-only note says why Delete and Cut remove nothing', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first] = strokes(start)
  await openEditable(STROKES, { route: 'gone' })
  await watchClipboard()
  await selectStrokes(start, [first])
  await page.press('Delete')
  await barSaid(COPY.readOnlyHere)
  assert.deepEqual(await page.evaluate('globalThis.writes'), [])
  assert.equal(await waiting(), 0)
})

test('what the shared writer refuses to delete stays refused with its reason, and Cut copies nothing first', inBrave, async () => {
  reader.open(sample(AREAS).bytes)
  const [text, picture] = reader.elements(0)
  await openEditable(AREAS, { held: true })
  await watchClipboard()
  for (const element of [picture, text]) {
    await page.mouse(await pointOf(0, element.frame))
    await page.until(`document.querySelector('.chosen .box') && document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.selected(1, 0))}`)
    await page.evaluate("document.getElementById('pages').focus()")
    for (const [key, ...held] of [['Delete'], ['x', 'control']]) {
      await page.evaluate("document.getElementById('bar-notice').textContent = ''")
      await page.press(key, ...held)
      await barSaid(COPY.deleteRefused)
    }
    await page.press('Escape')
    await page.until("!document.querySelector('.chosen .box')")
  }
  assert.deepEqual(await page.evaluate('globalThis.writes'), [])
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [])
})

test('one Undo restores every element of one removal in the same place and order, and Redo removes them again', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [, second, third, , , , seventh] = strokes(start)
  await openEditable(STROKES, { held: true })
  const before = { sum: await page.evaluate(PAGE_SUM), elements: (reader.open(start), reader.elements(0)) }
  await selectStrokes(start, [second, seventh, third])
  await page.press('Delete')
  const one = await delivered(1)
  await page.until("document.getElementById('undo').getAttribute('aria-disabled') === 'false'")
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('z', 'control')
  await eventually(`return (await fake.saves()) === 1`, 'the backup was put back once')
  const now = new Uint8Array(await inPage('return fake.held()'))
  assert.equal(sha256(now), sha256(start), 'every byte of the note as it was')
  assert.deepEqual((reader.open(now), reader.elements(0)), before.elements, 'the same elements in the same order')
  await page.until(`${PAGE_SUM} === ${before.sum}`)
  // Redo takes the same elements away again, once Undo has ended: a key pressed during it is not a second step.
  await page.until("/undone/.test(document.getElementById('undo-said').textContent)")
  await page.press('z', 'control', 'shift')
  // The note is put back as the removal left it: the same elements gone, and no second send.
  await eventually('return (await fake.saves()) === 2', 'the removal was put back once more')
  const again = new Uint8Array(await inPage('return fake.held()'))
  assert.equal(sha256(again), sha256(one.bytes))
  assert.deepEqual(strokes(again), strokes(one.bytes))
  assert.deepEqual((await sentWithout(one.key)).aimed.elements, [second, third, seventh])
  assert.equal(await inPage('return fake.sends()'), 1)
})

test('a click on a page whose elements cannot be read says why, and Check Note names the record by its place and kind (#459)', inBrave, async () => {
  reader.open(sample('shapes-tablet').bytes)
  const polygon = reader.elements(0)[1]
  const file = path.join(folder, 'Unreadable shapes.note')
  fs.writeFileSync(file, withRecord('shapes-tablet', 1, 'broken'))
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(file)
  await page.until(`document.getElementById('name').textContent === 'Unreadable shapes.note'
    && [...document.querySelectorAll('.sheet > canvas')].some(({ width }) => width > 0)`)
  await page.mouse(await pointOf(0, polygon.frame))
  await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.selectFailure('unreadableRecord', 0))}`)
  assert.equal(await page.evaluate("document.querySelectorAll('.chosen .box').length"), 0, 'nothing is selected')
  await page.evaluate("document.getElementById('check').click()")
  await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.checked({ problem: null }, [{ page: 0, cause: 'unreadableRecord', position: 2, kind: 'GEO_polygon' }]))}`)
})

// MARK: Convert to Text (#342)

test('the reader converts a selection into one text box at its place, under it when the ink stays, from its words (#342)', needsBuild, () => {
  const start = sample(STROKES).bytes
  const [first, second] = strokes(start)
  reader.open(start)
  const frames = reader.elements(0).filter(({ number }) => number === first || number === second).map(({ frame }) => frame)
  const frame = { left: Math.min(...frames.map(({ left }) => left)), top: Math.min(...frames.map(({ top }) => top)) }
  const found = reader.convert({ page: 0, ids: [first, second] })
  assert.equal(found.text, reader.clipping(0, [first, second]).text, 'the words the tablet recognized inside')
  assert.equal(found.recognized, found.text !== '')
  const { element } = found
  assert.deepEqual(Object.keys(element).sort(), ['fontSize', 'kind', 'rect', 'text'])
  assert.equal(element.kind, 'text')
  assert.ok([36, 40, 44, 48, 52, 68, 72, 86].includes(element.fontSize), `${element.fontSize} is a size of the Note app`)
  assert.deepEqual([element.rect.left, element.rect.top], [frame.left, frame.top], 'at the selection\'s top-left')
  // The corrected text is the box's, and more lines make it taller; kept ink puts it under the selection.
  const corrected = reader.convert({ page: 0, ids: [first, second], text: 'Corrected words' })
  assert.equal(corrected.element.text, 'Corrected words')
  const longer = reader.convert({ page: 0, ids: [first, second], text: 'Corrected words\nand a second line\nand a third' })
  assert.ok(longer.element.rect.bottom - longer.element.rect.top > corrected.element.rect.bottom - corrected.element.rect.top)
  const bottom = Math.max(...frames.map((one) => one.bottom))
  const kept = reader.convert({ page: 0, ids: [first, second], text: 'Corrected words', keepInk: true })
  assert.equal(kept.element.rect.top, bottom + 16)
  // The words the tablet recognized, at the Note app's size nearest their height, and a box that breaks none of them.
  reader.open(sample(WITH_WORDS).bytes)
  const words = reader.convert({ page: 0, ids: reader.selectAll(0).ids })
  assert.ok(words.recognized && words.text.includes('\n'), 'one line per recognized line')
  const one = reader.convert({ page: 0, ids: reader.selectAll(0).ids.slice(0, 1), text: 'Baseline' })
  assert.ok(one.element.rect.bottom - one.element.rect.top < 2 * one.element.fontSize, 'one word stays on one line')
  // A selection with no recognized word gives an empty text and says so; a number not on the page is a failure.
  reader.open(sample(SHAPES).bytes)
  const none = reader.convert({ page: 0, ids: reader.selectAll(0).ids })
  assert.deepEqual([none.text, none.recognized, none.element.fontSize], ['', false, 72])
  assert.throws(() => reader.convert({ page: 0, ids: [9999] }), { kind: 'damaged' })
})

test('the shared writer writes a Convert to Text that replaces the ink in one copy: the strokes gone, the text box in (#342)', needsBuild, () => {
  const start = sample(STROKES).bytes
  const [first, second] = strokes(start)
  reader.open(start)
  const { element } = reader.convert({ page: 0, ids: [first, second], text: 'Typed' })
  const target = reader.target(0, [first, second])
  const { bytes, refused } = reader.copy([{ target, effect: 'removed', insert: [element] }])
  assert.deepEqual(refused, [])
  assert.equal(strokes(bytes).length, strokes(start).length - 2)
  assert.equal(textBox(bytes)?.frame.left, element.rect.left, 'the text box where the reader put it')
  // A text box on another kind of edit is not written.
  reader.open(start)
  const moved = reader.copy([{ target, effect: [1, 0, 0, 1, 10, 0], insert: [element] }])
  assert.equal(moved.refused.length, 1)
})

test('the tablet writes a Convert to Text that replaces the ink as one deleteElements, then one insertElements (#342)', async () => {
  const asked = []
  const connection = connectionOver(async (request) => {
    asked.push(request)
    return { json: { status: 200, ok: true } }
  }, { get: async () => ({ off: false }) })
  const boxes = [{ left: 1, top: 2, right: 3, bottom: 4 }, { left: 5, top: 6, right: 7, bottom: 8 }]
  const typed = { kind: 'text', rect: { left: 1, top: 2, right: 300, bottom: 62 }, text: 'Typed', fontSize: 40 }
  const note = { id: 'n', name: 'Plans', route: 'tablet', where: '/storage/emulated/0/Note/Tests/Plans.note' }
  const base = '0'.repeat(64)
  const change = { remove: boxes, insert: [typed] }
  const sent = await connection.send({ key: 'k', base, note, aimed: { page: 2, elements: [9, 4] }, effect: 'removed', change })
  assert.deepEqual(sent, { applied: true })
  assert.deepEqual(asked[0].args.ops, [{ op: 'deleteElements', page: 2, nums: [4, 9] }, { op: 'insertElements', page: 2, elements: [typed] }])
  // An aim that names other elements than it removes is refused, and nothing leaves.
  assert.deepEqual(await connection.send({ key: 'k', base, note, aimed: { page: 2, elements: [9] }, change }), { refused: 'invalid' })
  assert.equal(asked.length, 1)
})

/** Opens Edit › Convert to Text… on the selection, and resolves once its dialog shows. */
async function openConvert() {
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  await page.evaluate("document.querySelector('#edit-menu [data-command=convertText]').click()")
  await page.until("document.getElementById('convert').open && document.activeElement.id === 'convert-text'")
}

test('Convert to Text shows the recognized words to correct, changes nothing before Convert, and replaces the ink with one edit Undo takes back (#342)', inBrave, async () => {
  const start = sample(WITH_WORDS).bytes
  reader.open(start)
  const all = reader.selectAll(0).ids
  const found = reader.convert({ page: 0, ids: all })
  assert.ok(found.recognized && found.text.length > 0, 'the sample\'s handwriting has recognized words')
  await openEditable(WITH_WORDS, { held: true })
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('a', 'control')
  await page.until(`document.querySelectorAll('.sheet')[0].querySelectorAll('.chosen .box').length === ${all.length}`)
  await openConvert()
  assert.equal(await page.evaluate("document.getElementById('convert-text').value"), found.text)
  assert.equal(await page.evaluate("document.getElementById('convert-detail').textContent"), COPY.convertFound)
  assert.equal(await page.evaluate("document.getElementById('convert-replace').checked"), true, 'Replace is the default')
  // An empty text is refused in the dialog; Cancel changes nothing.
  await page.evaluate("document.getElementById('convert-text').value = '  '; document.getElementById('convert-go').click()")
  await page.until(`document.getElementById('convert-notice').textContent === ${JSON.stringify(COPY.convertEmpty)}`)
  assert.equal(await page.evaluate("document.getElementById('convert').open"), true)
  await page.evaluate("document.getElementById('convert-cancel').click()")
  assert.equal(await waiting(), 0)
  assert.deepEqual(await applied(), [], 'Cancel sends nothing')

  await openConvert()
  await page.evaluate("document.getElementById('convert-text').value = 'Corrected words'; document.getElementById('convert-go').click()")
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.converted(0, true))}`)
  assert.equal(await page.evaluate("document.getElementById('convert').open"), false)
  const one = await delivered(1)
  const sent = await sentWithout(one.key)
  assert.deepEqual(sent.aimed, { page: 0, elements: all })
  assert.equal(sent.effect, 'removed')
  assert.equal(sent.change.remove.length, all.length)
  assert.deepEqual(sent.change.insert.map(({ kind, text }) => [kind, text]), [['text', 'Corrected words']])
  assert.equal(strokes(one.bytes).length, 0, 'the ink is gone')
  assert.ok(textBox(one.bytes), 'the text box is in')
  assert.equal(await boxes(0), 1, 'the text box is selected')
  await page.until(`document.getElementById('undo').getAttribute('aria-label') === ${JSON.stringify(COPY.undo('Convert to Text'))}`)

  // One Undo brings the handwriting back: the note's own bytes.
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('z', 'control')
  await eventually('return (await fake.saves()) === 1', 'the backup was put back once')
  assert.equal(sha256(new Uint8Array(await inPage('return fake.held()'))), sha256(start))
})

test('Convert to Text that keeps the ink puts the text box under it, and a selection with no recognized word says so (#342)', inBrave, async () => {
  const start = sample(STROKES).bytes
  const [first] = strokes(start)
  await openEditable(STROKES, { held: true })
  await selectStrokes(start, [first])
  await openConvert()
  await page.evaluate("document.getElementById('convert-keep').click(); document.getElementById('convert-text').value = 'Kept'; document.getElementById('convert-go').click()")
  await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.converted(0, false))}`)
  const one = await delivered(1)
  const sent = await sentWithout(one.key)
  assert.deepEqual(sent.aimed, { page: 0, elements: [] }, 'an insert alone names its page')
  assert.equal(strokes(one.bytes).length, strokes(start).length, 'the ink stays')
  reader.open(start)
  const [stroke] = reader.elements(0).filter(({ number }) => number === first)
  assert.equal(textBox(one.bytes).frame.top, stroke.frame.bottom + 16, 'under the ink')

  await openEditable(SHAPES)
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('a', 'control')
  await page.until("document.querySelector('.chosen .box')")
  await openConvert()
  assert.equal(await page.evaluate("document.getElementById('convert-detail').textContent"), COPY.convertNone)
  assert.equal(await page.evaluate("document.getElementById('convert-text').value"), '')
  await page.press('Escape')
  await page.until("!document.getElementById('convert').open")
  assert.equal(await waiting(), 0)
})

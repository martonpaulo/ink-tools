// What an edit is aimed at (#892): the reader's target and aim on the sample notes in Node, then the queue
// in a real, headless Brave, which keeps an edit's target until it is sent and aims it only then, on the note's
// copy as it is at that moment. The queue's Brave is a copy of the build with test/fake-destination.js in
// place of destinations.js, as storage.test.mjs runs it; nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/aim.test.mjs
// Pages added, removed and moved between the edit and the send are in Tests/InkPagesKitTests/EditTargetTests.swift.
// Last, a second edit of the same selection (#893): it starts from where the first left it, with the first
// waiting, being sent and refused; the sum itself is in Tests/InkPagesKitTests/EditPlaceTests.swift.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { Reader } from '../reader.js'
import { drive } from './driver.mjs'
import { sample, samples } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** The note an edit is made on, and a note that has none of its pages. */
const [MADE, OTHER] = ['content', 'templates']
/** The most element numbers looked for on a page. */
const NUMBERS = 64
const NOWHERE = { left: 0, top: 0, right: 1, bottom: 1 }
const WAIT = 20_000
const LOOK_AGAIN = 20
const REMOVE = { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }

/** The numbers of the elements the reader can name on page `page` of the open note. */
const numbersOn = (page) => Array.from({ length: NUMBERS }, (_, at) => at + 1).filter((number) => reader.target(page, [number]))

test('every page and element of every sample is aimed back at itself', needsBuild, () => {
  let named = 0
  for (const { name, bytes } of samples) {
    const { pages } = reader.open(bytes)
    for (const page of pages.keys()) {
      const target = reader.target(page, [])
      if (!target) continue
      const numbers = numbersOn(page)
      named += numbers.length
      assert.deepEqual(reader.aim(reader.target(page, numbers)), { page, elements: numbers }, `${name} page ${page + 1}`)
      assert.deepEqual(reader.aim(reader.target(page, numbers.toReversed())), { page, elements: numbers.toReversed() })
    }
    assert.deepEqual(reader.target(pages.length, []), { page: null, elements: [] }, `${name}: after the last page`)
    assert.deepEqual(reader.aim({ page: null, elements: [] }), { page: pages.length, elements: [] })
  }
  assert.ok(named > 100, `${named} elements named`)
})

test('a target is the page id and the boxes, and a page with no id has none', needsBuild, () => {
  reader.open(sample(MADE).bytes)
  const [number] = numbersOn(0)
  const target = reader.target(0, [number])
  assert.match(target.page, /^P\d+/)
  assert.deepEqual(Object.keys(target.elements[0]).sort(), ['bottom', 'left', 'right', 'top'])
  reader.open(sample('test-a5x-20220011-old-pen-ids').bytes)
  assert.equal(reader.target(0, []), null, 'a page with no PAGEID')
  assert.throws(() => reader.aim('not a target'), (error) => error.kind === 'damaged')
})

test('a target aimed at a note that has not its page or its element is missing, never another one', needsBuild, () => {
  reader.open(sample(MADE).bytes)
  const target = reader.target(0, numbersOn(0))
  reader.open(sample(OTHER).bytes)
  assert.deepEqual(reader.aim(target), { missing: 'page' })
  reader.open(sample(MADE).bytes)
  assert.deepEqual(reader.aim({ page: target.page, elements: [...target.elements, NOWHERE] }), { missing: 'element' })
  assert.deepEqual(reader.aim({ page: null, elements: [NOWHERE] }), { missing: 'element' })
})

// MARK: The queue, in Brave

let folder, copy, page

before(async () => {
  if (inBrave.skip) return
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-aim-'))
  copy = path.join(folder, 'extension')
  fs.cpSync(extension, copy, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'fake-destination.js'), path.join(copy, 'destinations.js'))
  for (const name of [MADE, OTHER]) fs.copyFileSync(sample(name).file, path.join(copy, `${name}.note`))
  page = await drive(copy)
})
after(async () => {
  await page?.brave.finish()
  if (folder) fs.rmSync(folder, REMOVE)
})

/** Runs `body` in the page with the extension's modules and the samples' bytes at hand. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue, store, fake] = await Promise.all(
    ['library', 'queue', 'store', 'destinations'].map((name) => import(\`./\${name}.js\`)))
  // Editing is on here: editing.test.mjs tests the notice before it (#927).
  await (await import('./editing.js')).turnOnEditing()
  const HASH = ${JSON.stringify(hashes())}
  const bytesOf = async (name) => new Uint8Array(await (await fetch(name + '.note')).arrayBuffer())
  const keepCopy = async (name, as) => library.keepNote({
    name: as, copy: new Blob([await bytesOf(name)]), hash: HASH[name], words: [], route: 'fake' })
  const editOf = async (key) => (await queue.waitingEdits()).find((edit) => edit.key === key)
  ${body}
})()`)

const hashes = () => Object.fromEntries([MADE, OTHER].map((name) => [name, sha256(sample(name).bytes)]))
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')

/** Waits until `body`, run in the page, resolves true. */
async function eventually(body, what) {
  const held = await inPage(`
    for (const end = Date.now() + ${WAIT}; Date.now() < end; await new Promise((r) => setTimeout(r, ${LOOK_AGAIN}))) {
      if (await (async () => { ${body} })()) return true
    }
    return false`)
  assert.ok(held, `never: ${what}`)
}

/** Saves an edit of a new kept copy of MADE, on `target`, and resolves its key; `before` runs first. */
const saveOn = (as, target, key = null, before = '') => inPage(`
  ${before}
  const note = await keepCopy('${MADE}', ${JSON.stringify(as)})
  return queue.saveEdit({ note, base: HASH['${MADE}'], target: ${JSON.stringify(target)}, change: { kind: 'test' } }${key ? `, ${JSON.stringify(key)}` : ''})`)

test('an edit keeps its target until it is sent, and reaches its own page and elements', inBrave, async () => {
  reader.open(sample(MADE).bytes)
  const numbers = numbersOn(0).toReversed()
  assert.ok(numbers.length > 0, 'the page has elements')
  const target = reader.target(0, numbers)
  const key = await saveOn('Aimed.note', target)
  await eventually(`return (await fake.applied())['${key}'] === 1`, 'the edit was sent')
  assert.deepEqual(await inPage(`return fake.sentOf('${key}')`), { base: hashes()[MADE], aimed: { page: 0, elements: numbers }, change: { kind: 'test' } })
})

test('an edit whose page is gone by the send is not sent, and says the page is missing', inBrave, async () => {
  const key = 'gone-page'
  reader.open(sample(MADE).bytes)
  // The send is held out of reach while the note's copy is replaced by one that has none of its pages.
  await saveOn('Replaced.note', reader.target(2, []), key, `await fake.plan({ at: '${key}', lost: true })`)
  await eventually(`return (await editOf('${key}'))?.state === 'sending'`, 'the send was tried')
  await inPage(`
    const { note } = await editOf('${key}')
    const other = await bytesOf('${OTHER}')
    await store.transaction(['notes'], 'readwrite', async ({ notes }) => {
      const kept = await store.answer(notes.get(note))
      await store.answer(notes.put({ ...kept, copy: new Blob([other]), hash: HASH['${OTHER}'] }))
    })
    await fake.plan({})
    await chrome.runtime.sendMessage({ call: 'send' })`)
  await eventually(`return (await editOf('${key}'))?.state === 'refused'`, 'the edit was refused')
  assert.equal((await inPage(`return editOf('${key}')`)).reason, 'missing-page')
  assert.equal(await inPage(`return (await fake.applied())['${key}'] ?? 0`), 0, 'nothing was sent')
})

test('an edit whose element is gone is not sent, and says the element is missing', inBrave, async () => {
  reader.open(sample(MADE).bytes)
  const { page: id } = reader.target(0, [])
  const key = await saveOn('Element.note', { page: id, elements: [NOWHERE] })
  await eventually(`return (await editOf('${key}'))?.state === 'refused'`, 'the edit was refused')
  assert.equal((await inPage(`return editOf('${key}')`)).reason, 'missing-element')
  assert.equal(await inPage(`return (await fake.applied())['${key}'] ?? 0`), 0, 'nothing was sent')
})

test('a target that is not one is never kept', inBrave, async () => {
  const kinds = await inPage(`
    const note = await keepCopy('${MADE}', 'Refused.note')
    const tries = [{ page: 7, elements: [] }, { page: 'P1', elements: [{ left: 0 }] }, { page: 'P1' }, { page: 'P1', elements: [], extra: 1 }]
    return Promise.all(tries.map((target) => chrome.runtime.sendMessage({ call: 'keep', edit: { key: crypto.randomUUID(), note, base: 'base', target, change: {} } })
      .then((reply) => reply.failure ?? 'kept')))`)
  assert.deepEqual(kinds, ['invalid', 'invalid', 'invalid', 'invalid'])
})

test('an effect that is not one, or one with no target, is never kept', inBrave, async () => {
  reader.open(sample(MADE).bytes)
  const target = reader.target(0, [])
  const kinds = await inPage(`
    const note = await keepCopy('${MADE}', 'Effect.note')
    const tries = [[${JSON.stringify(target)}, [1, 0, 0, 1, 5]], [${JSON.stringify(target)}, 'moved'], [${JSON.stringify(target)}, [1, 0, 0, 1, 5, 'x']], [undefined, 'removed']]
    return Promise.all(tries.map(([target, effect]) => chrome.runtime.sendMessage({ call: 'keep', edit: { key: crypto.randomUUID(), note, base: 'base', target, effect, change: {} } })
      .then((reply) => reply.failure ?? 'kept')))`)
  assert.deepEqual(kinds, ['invalid', 'invalid', 'invalid', 'invalid'])
})

// MARK: A second edit of the same selection (#893)

/** A map in the helper's order that only shifts by `dx`, `dy`, and a box shifted so. */
const shift = (dx, dy) => [1, 0, 0, 1, dx, dy]
const shifted = ({ left, top, right, bottom }, dx, dy) => ({ left: left + dx, top: top + dy, right: right + dx, bottom: bottom + dy })
/** The first edit: a move of 30, 40 pixels. The change is in the stand-in's own form. */
const FIRST = (box) => ({ effect: shift(30, 40), change: { kind: 'move', to: shifted(box, 30, 40) } })
/** The second edit of each kind, made from `now`, the box where the edits ahead left the element, as a command makes it. */
const SECOND = {
  move: (now) => ({ effect: shift(5, -7), change: { kind: 'move', to: shifted(now, 5, -7) } }),
  // Twice as large, from the top left corner, which stays.
  resize: (now) => ({
    effect: [2, 0, 0, 2, -now.left, -now.top],
    change: { kind: 'resize', to: { ...now, right: 2 * now.right - now.left, bottom: 2 * now.bottom - now.top } },
  }),
  delete: () => ({ effect: 'removed', change: { kind: 'delete' } }),
}
/** How the first edit stands when the second is made: kept and waiting, being sent, or refused once sent. */
const FIRST_STATES = ['waiting', 'sending', 'refused']

/** Keeps an edit of `note` on `target` with its effect and change; resolves its key. */
const saveWith = (note, target, { effect, change }) => inPage(`return queue.saveEdit(${JSON.stringify({ note, base: hashes()[MADE], target, effect, change })})`)

/** Where the element of `target` is now, as a command reads it: the kept copy with the note's edits ahead applied. */
const placedNow = async (note, target) => reader.placed(target, await inPage(`return queue.editsAhead(${JSON.stringify(note)})`))

for (const kind of Object.keys(SECOND)) {
  for (const first of FIRST_STATES) {
    test(`a ${kind} after a move ${first} starts from where the move left the element`, inBrave, async () => {
      reader.open(sample(MADE).bytes)
      const [number, other] = numbersOn(0)
      const [target, untouched] = [reader.target(0, [number]), reader.target(0, [other])]
      const [box] = target.elements
      // A note of its own, with no edit of an earlier test ahead of these.
      const note = await inPage(`
        await store.transaction(['edits'], 'readwrite', ({ edits }) => store.answer(edits.clear()))
        await fake.plan({ off: true })
        return keepCopy('${MADE}', 'Second ${kind} ${first}.note')`)
      const key = 'first-' + crypto.randomUUID()
      if (first === 'sending') await inPage(`await fake.plan({ at: '${key}', lost: true })`)
      await inPage(`return queue.saveEdit(${JSON.stringify({ note, base: hashes()[MADE], target, ...FIRST(box) })}, '${key}')`)
      if (first === 'sending') {
        await inPage(`await chrome.runtime.sendMessage({ call: 'send' })`)
        await eventually(`return (await editOf('${key}'))?.state === 'sending'`, 'the first edit is being sent')
      }
      // The command reads the element where the first edit, still on its way, puts it.
      const [now] = await placedNow(note, target)
      assert.deepEqual(now, shifted(box, 30, 40), 'the second edit starts from the moved box')
      const second = SECOND[kind](now)
      const next = await saveWith(note, target, second)
      assert.deepEqual(await placedNow(note, target), [second.change.to ?? null], 'both edits add up before they are sent')

      if (first === 'refused') {
        // An edit of another element, made before the refusal: the refused move never touched it.
        const apart = await saveWith(note, untouched, FIRST(untouched.elements[0]))
        await inPage(`
          await fake.plan({ at: '${key}', refuse: 'invalid' })
          await chrome.runtime.sendMessage({ call: 'send' })`)
        await eventually(`return (await editOf('${next}'))?.state === 'refused'`, 'the second edit went with the first')
        const [refused, withIt, waiting] = await inPage(`return Promise.all(['${key}', '${next}', '${apart}'].map(editOf))`)
        assert.deepEqual([refused.state, refused.reason], ['refused', 'invalid'])
        assert.deepEqual([withIt.state, withIt.reason], ['refused', 'refused-before'], 'it says it went with the refused one')
        assert.deepEqual([waiting.state, waiting.reason], ['waiting', null], 'an edit of another element is not refused')
        const sent = await inPage(`return fake.applied()`)
        assert.deepEqual([key, next, apart].filter((one) => sent[one]), [], 'nothing was sent')
        assert.deepEqual(await placedNow(note, target), [box], 'a command made now starts from where the element still is')
        return
      }
      await inPage(`
        await fake.plan({})
        await chrome.runtime.sendMessage({ call: 'send' })`)
      await eventually(`return (await fake.applied())['${next}'] === 1`, 'the second edit was sent')
      const [one, two] = await inPage(`return Promise.all(['${key}', '${next}'].map(fake.sentOf))`)
      assert.deepEqual(await inPage(`return (await fake.order()).slice(-2)`), [key, next], 'in the order they were made')
      assert.deepEqual(two.aimed, one.aimed, 'both are aimed at the same element of the kept copy')
      assert.deepEqual(two.change, second.change, 'the second one carries the place the first one left')
    })
  }
}

test('nothing left this computer', inBrave, () => {
  assert.deepEqual(page.requests.filter((url) => !url.startsWith('chrome-extension://')), [])
})

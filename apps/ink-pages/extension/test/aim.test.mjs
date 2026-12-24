// What an edit is aimed at (#892): the reader's target and aim on the sample notes in Node, then the queue
// in a real, headless Brave, which keeps an edit's target until it is sent and aims it only then, on the note's
// copy as it is at that moment. The queue's Brave is a copy of the build with test/fake-destination.js in
// place of destinations.js, as storage.test.mjs runs it; nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/aim.test.mjs
// Pages added, removed and moved between the edit and the send are in Tests/InkPagesKitTests/EditTargetTests.swift.
// Then a second edit of the same selection (#893): it starts from where the first left it, with the first
// waiting, being sent and refused; the sum itself is in Tests/InkPagesKitTests/EditPlaceTests.swift.
// Last, an edit sent with no note open on the far side (#878): the shared writer makes it on the closed note, or it
// waits and leaves once.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { Reader } from '../reader.js'
import { driveFakeCopy, leave } from './driver.mjs'
import { sample, samples } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const needsBuild = { skip: !extension && 'no build: make extension' }
const inBrave = { skip: needsBuild.skip || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** The note an edit is made on, and a note that has none of its pages. */
const [MADE, OTHER] = ['content', 'templates']
/** The synthetic note of another model than the Manta, written only as a copy (#923). */
const NOMAD = 'nomad'
/** The most element numbers looked for on a page. */
const NUMBERS = 64
const NOWHERE = { left: 0, top: 0, right: 1, bottom: 1 }
const WAIT = 20_000
const LOOK_AGAIN = 20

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

// MARK: The shared writer, with no note open on the far side (#878)

const SHIFT = 20
/** The helper's request that moves the one element of `target`, its size kept: an edit the writer can make. */
const moved = ({ elements: [box] }) => ({ path: '/Note/Closed.note', ops: [{
  op: 'modifyElements', page: 0, num: 1,
  rect: { left: box.left + SHIFT, top: box.top + SHIFT, right: box.right + SHIFT, bottom: box.bottom + SHIFT } }] })
/** One it cannot make. */
const turned = { path: '/Note/Closed.note', ops: [{ op: 'transformElements', page: 0, nums: [1], matrix: [0, 1, -1, 0, 0, 0] }] }
/** The target of an element of MADE that the writer moves, and the note it writes. */
function writable() {
  reader.open(sample(MADE).bytes)
  for (const number of numbersOn(0)) {
    const target = reader.target(0, [number])
    const bytes = reader.written(target, moved(target))
    if (bytes.length > 0) return { target, bytes: bytes.slice() }
  }
  return assert.fail('the writer moves no element of the sample')
}

test('the shared writer makes a waiting edit on the copy, and gives no bytes for one it cannot make', needsBuild, () => {
  const { target, bytes } = writable()
  assert.equal(reader.written(target, turned).length, 0, 'a turn')
  assert.equal(reader.written({ page: 'P0', elements: target.elements }, moved(target)).length, 0, 'a page that is gone')
  assert.notEqual(sha256(bytes), hashes()[MADE])
  reader.open(bytes)
  assert.deepEqual(reader.aim(target), { missing: 'element' }, 'the element left its place')
})

// MARK: The queue, in Brave

let folder, copy, page

before(async () => {
  if (inBrave.skip) return
  ;({ folder, copy, page } = await driveFakeCopy(extension, 'ink-pages-aim-', [MADE, OTHER, NOMAD].map(sample)))
})
after(() => leave(page, folder))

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

const hashes = () => Object.fromEntries([MADE, OTHER, NOMAD].map((name) => [name, sha256(sample(name).bytes)]))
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
  const { aimed: { pictures, ...aimed }, ...sent } = await inPage(`return fake.sentOf('${key}')`)
  assert.deepEqual({ ...sent, aimed }, { base: hashes()[MADE], aimed: { page: 0, elements: numbers }, change: { kind: 'test' } })
  // Each picture leaves with its PNG from the kept copy, and any other element with none (#995).
  assert.deepEqual(pictures.map((png) => Object.values(png ?? {})), numbers.map((number) => [...reader.picture(0, number)]))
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
        // An edit of another element, made before the refusal: the refused move never touched it, so it leaves (#314).
        const apart = await saveWith(note, untouched, FIRST(untouched.elements[0]))
        await inPage(`
          await fake.plan({ at: '${key}', refuse: 'invalid' })
          await chrome.runtime.sendMessage({ call: 'send' })`)
        await eventually(`return (await editOf('${next}'))?.state === 'refused'`, 'the second edit went with the first')
        await eventually(`return (await fake.applied())['${apart}'] === 1`, 'the edit of another element was sent')
        const [refused, withIt, gone] = await inPage(`return Promise.all(['${key}', '${next}', '${apart}'].map(editOf))`)
        assert.deepEqual([refused.state, refused.reason], ['refused', 'invalid'])
        assert.deepEqual([withIt.state, withIt.reason], ['refused', 'refused-before'], 'it says it went with the refused one')
        assert.equal(gone, null, 'an edit of another element is not refused, and a refusal stops it not')
        const sent = await inPage(`return fake.applied()`)
        assert.deepEqual([key, next].filter((one) => sent[one]), [], 'neither refused edit was sent')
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

// Last, as the note the far side holds from here on checks every edit's base.

/** Keeps a copy with an address there and one edit of it, sent while the far side has no note open (#878). */
const saveClosed = (as, target, change) => inPage(`
  await fake.hold(await bytesOf('${MADE}'))
  await fake.plan({ closed: true })
  // The tests before left a kept copy with these bytes, with no address and with refused edits.
  await store.transaction(['notes', 'edits'], 'readwrite', async ({ notes, edits }) => {
    await store.answer(edits.clear())
    await store.answer(notes.clear())
  })
  const note = await library.keepNote({ name: '${as}', copy: new Blob([await bytesOf('${MADE}')]), hash: HASH['${MADE}'],
    words: [], route: 'fake', where: '/Note/${as}' })
  return queue.saveEdit(${JSON.stringify({ base: hashes()[MADE], target, change }).replace('{', '{ note, ')})`)

test('an edit the writer can make reaches a note that is closed there', inBrave, async () => {
  const { target, bytes } = writable()
  const key = await saveClosed('Closed.note', target, moved(target))
  await eventually(`return !(await editOf('${key}'))`, 'the edit left the queue')
  assert.equal(sha256(Uint8Array.from(await inPage('return fake.held()'))), sha256(bytes), 'the note there is the one written')
  assert.equal(await inPage('return fake.saves()'), 1, 'saved once')
  assert.equal(await inPage(`return (await fake.applied())['${key}'] ?? 0`), 0, 'not also sent as an edit')
})

test('a move made on a page reaches a note that is closed there, as the request the tablet would get (#878)', inBrave, async () => {
  const { target, bytes } = writable()
  const saves = await inPage('return fake.saves()')
  // The page's own form of a move: each element's new box (`connection.js`), not the helper's request.
  const key = await saveClosed('Moved.note', target, { move: moved(target).ops.map(({ rect }) => rect) })
  await eventually(`return !(await editOf('${key}'))`, 'the move left the queue')
  assert.equal(sha256(Uint8Array.from(await inPage('return fake.held()'))), sha256(bytes), 'the note there is the one written')
  assert.equal(await inPage('return fake.saves()'), saves + 1, 'saved once, as a whole note')
})

test('an edit the writer cannot make waits for an open note, says so, and is sent once', inBrave, async () => {
  const { target } = writable()
  const [saves, sends] = await inPage('return Promise.all([fake.saves(), fake.sends()])')
  const key = await saveClosed('Waits.note', target, turned)
  await eventually(`return (await editOf('${key}'))?.reason === 'no-note-open'`, 'the edit waits for an open note')
  await inPage(`await chrome.runtime.sendMessage({ call: 'send' })`)
  await eventually(`return await fake.sends() >= ${sends + 2} && (await editOf('${key}'))?.state === 'waiting'`, 'asked again, it still waits')
  const state = await inPage(`
    const { syncOf, syncState } = await import('./sync.js')
    const { edits, events } = await syncOf((await editOf('${key}')).note)
    return syncState(edits, events)`)
  assert.deepEqual([state.is, state.count, state.edit?.key], ['waiting', 1, key])
  assert.equal(await inPage('return fake.saves()'), saves, 'nothing was written')
  await inPage(`
    await fake.plan({})
    await chrome.runtime.sendMessage({ call: 'send' })
    await chrome.runtime.sendMessage({ call: 'send' })`)
  await eventually(`return !(await editOf('${key}'))`, 'the edit left the queue')
  assert.equal(await inPage(`return (await fake.applied())['${key}']`), 1, 'sent once')
})

test('an edit of a note of another model is never sent: it waits, as one written only into a copy (#923)', inBrave, async () => {
  reader.open(sample(NOMAD).bytes)
  const target = reader.target(0, [1])
  const change = { path: '/Note/Nomad.note', ops: [{ op: 'deleteElements', page: 0, nums: [1] }] }
  const [saves, sends] = await inPage('return Promise.all([fake.saves(), fake.sends()])')
  const key = await inPage(`
    await fake.plan({})
    await store.transaction(['notes', 'edits'], 'readwrite', async ({ notes, edits }) => {
      await store.answer(edits.clear())
      await store.answer(notes.clear())
    })
    const note = await library.keepNote({ name: 'Nomad.note', copy: new Blob([await bytesOf('${NOMAD}')]), hash: HASH['${NOMAD}'],
      words: [], route: 'fake', where: '/Note/Nomad.note' })
    return queue.saveEdit(${JSON.stringify({ base: hashes()[NOMAD], target, effect: 'removed', change }).replace('{', '{ note, ')})`)
  await eventually(`return (await editOf('${key}'))?.reason === 'copyOnly'`, 'the edit waits as one written only into a copy')
  await inPage(`
    await chrome.runtime.sendMessage({ call: 'send' })
    await chrome.runtime.sendMessage({ call: 'send' })`)
  const edit = await inPage(`return editOf('${key}')`)
  assert.deepEqual([edit?.state, edit?.reason], ['waiting', 'copyOnly'], 'asked again, it still waits')
  assert.deepEqual(await inPage('return Promise.all([fake.saves(), fake.sends()])'), [saves, sends], 'nothing was sent or saved')
  assert.equal(await inPage(`return (await fake.applied())['${key}'] ?? 0`), 0)
  const state = await inPage(`
    const { syncOf, syncState } = await import('./sync.js')
    const { edits, events } = await syncOf((await editOf('${key}')).note)
    return syncState(edits, events)`)
  assert.deepEqual([state.is, state.edit?.key], ['waiting', key])
})

test('a reader that cannot open keeps its note\'s edit waiting, and the other notes\' edits still go (#923)', inBrave, async () => {
  const { sent, left, keys } = await inPage(`
    await store.transaction(['notes', 'edits'], 'readwrite', async ({ notes, edits }) => {
      await store.answer(edits.clear())
      await store.answer(notes.clear())
    })
    const ids = []
    const keys = []
    for (const name of ['One.note', 'Two.note']) {
      const note = await library.keepNote({ name, copy: new Blob([name]), hash: name, words: [], route: 'fake', where: '/Note/' + name })
      ids.push(note)
      // Kept without the worker, which would send it before this page's round.
      keys.push(await queue.keep({ key: crypto.randomUUID(), note, base: HASH['${NOMAD}'], change: { path: '/Note/' + name, ops: [] } }))
    }
    const sent = []
    const connection = {
      on: async () => true,
      send: async ({ key }) => { sent.push(key); return { applied: true } },
      read: async () => ({ bytes: new ArrayBuffer(4) }),
    }
    const closed = async ({ id }) => { if (id === ids[0]) throw new TypeError('Failed to fetch'); return false }
    await queue.sendWaiting({ fake: connection }, null, async () => [], null, null, closed)
    return { sent, keys, left: (await queue.waitingEdits()).map(({ key, state, reason }) => [key, state, reason]) }`)
  assert.deepEqual(sent, [keys[1]])
  assert.deepEqual(left, [[keys[0], 'waiting', null]])
})

test('nothing left this computer', inBrave, () => {
  assert.deepEqual(page.requests.filter((url) => !url.startsWith('chrome-extension://')), [])
})

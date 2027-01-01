// The two copies of a note changed on both sides, side by side (#909), in a real, headless Brave against the stand-in
// connection of fake-destination.js, so nothing leaves the computer. The words of each kind of change are checked in
// Node against the core's `PageDifference.Kind`.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/compare.test.mjs
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { COPY } from '../copy.js'
import { settleBlock } from '../library.js'
import { Reader } from '../reader.js'
import { clearData, driveFakeCopy, leave, openCopied } from './driver.mjs'
import { sample } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 180_000 }
const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** A sample with ink the shared writer deletes (download.test.mjs), and one of its strokes on the first page. */
const INK = 'erase-n5-20260016-all-mechanisms'
const DELETED = 12
const WHERE = 'Note/Tests/Sample.note'
const ROUTE = 'fake'
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')

test('each kind of change the core names, and each refusal of a page taken, has its words (#909)', () => {
  const root = path.join(import.meta.dirname, '../../NoteFormat/Sources/NoteFormat')
  const kinds = /enum Kind: [^{]*\{([\s\S]*?)\n {4}\}/.exec(fs.readFileSync(path.join(root, 'NoteComparison.swift'), 'utf8'))?.[1]
  assert.ok(kinds, 'NoteComparison.swift has no enum Kind')
  const names = [...kinds.matchAll(/^\s*case (\w+)$/gm)].map(([, name]) => name)
  assert.ok(names.includes('onlyFirst') && names.includes('words'), names.join(', '))
  assert.deepEqual(Object.keys(COPY.changeKinds).sort(), [...names].sort())
  for (const name of names) assert.doesNotMatch(COPY.changes([name], 'tablet'), /^Changed$|undefined/)
  const refusals = /enum PageTransferRefusal: [^{]*\{([\s\S]*?)\n\}/.exec(fs.readFileSync(path.join(root, 'NoteWriterTransfer.swift'), 'utf8'))?.[1]
  assert.deepEqual(Object.keys(COPY.compareRefusals).sort(), [...refusals.matchAll(/^\s*case (\w+)$/gm)].map(([, name]) => name).sort())
  for (const refusal of Object.keys(COPY.compareRefusals)) assert.match(COPY.compareRefused(refusal), /Nothing changed/)
})

test('each choice refuses the edits it would lose or send twice, in one read of the queue (#1054)', () => {
  const ids = { edited: 'mine', place: 'theirs' }
  const edit = (note, state) => ({ note, state })
  assert.equal(settleBlock('yours', ids, [edit('mine', 'refused'), edit('theirs', 'waiting')]), 'waiting')
  assert.equal(settleBlock('page', ids, [edit('theirs', 'waiting')]), 'waiting')
  assert.equal(settleBlock('theirs', ids, [edit('theirs', 'waiting')]), null, 'the other side keeps its edits')
  assert.equal(settleBlock('both', ids, [edit('theirs', 'waiting')]), null, 'Keep Both drops nothing')
  assert.equal(settleBlock('yours', ids, [edit('mine', 'refused'), edit('theirs', 'refused')]), null, 'a refused edit waits for nothing')
  assert.equal(settleBlock('yours', ids, [edit('mine', 'sending')]), 'sending')
  assert.equal(settleBlock('both', ids, [edit('mine', 'unknown')]), 'doubt')
  assert.equal(settleBlock('both', ids, [edit('theirs', 'sending')]), null, 'the other copy stays the note there')
  assert.equal(settleBlock('theirs', ids, [edit('theirs', 'unknown')]), 'doubt')
})

let folder, page
before(async () => {
  if (inBrave.skip) return
  ({ folder, page } = await driveFakeCopy(extension, 'ink-pages-compare-', [sample(INK)]))
})
after(() => leave(page, folder))

const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue, store, fake] = await Promise.all(['library', 'queue', 'store', 'destinations'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)

/**
 * A note of the stand-in changed on both sides: yours with a removal of one stroke refused `changed`, and the other
 * side's with a copy of the first page added at its end, which the stand-in holds. Resolves the ids and the bytes.
 */
async function twoCopies() {
  await clearData(page)
  await openCopied(page, folder, INK)
  await page.until('Boolean(localStorage.lastNote)')
  const { bytes } = sample(INK)
  const { pages } = reader.open(bytes)
  const { bytes: theirs } = reader.takePage(bytes, bytes, 0, pages.length)
  reader.open(bytes)
  const target = reader.target(0, [DELETED])
  const { bytes: mine } = reader.copy([{ target, effect: 'removed' }])
  const ids = await inPage(`
    const [{ id }] = await library.listNotes()
    const kept = await library.noteOf(id)
    await store.transaction(['notes'], 'readwrite', ({ notes }) => store.answer(notes.put({ ...kept, route: '${ROUTE}', where: '${WHERE}' })))
    await (await import('./editing.js')).turnOnEditing()
    const theirs = new Uint8Array(${JSON.stringify([...theirs])})
    await fake.plan({ writes: true })
    await fake.hold(theirs)
    const other = await library.keepBeside(id, { copy: new Blob([theirs]), hash: '${sha256(theirs)}', words: [] })
    await store.transaction(['edits'], 'readwrite', ({ edits }) => store.answer(edits.add({ key: crypto.randomUUID(), note: id, base: kept.hash,
      target: ${JSON.stringify(target)}, effect: 'removed', change: { remove: ${JSON.stringify(target.elements)} }, made: Date.now(),
      state: 'refused', backup: null, reason: 'changed' })))
    localStorage.removeItem('lastNote')
    return { edited: id, place: other }`)
  await page.reload("document.body.dataset.view === 'start' && document.querySelectorAll('#kept .compare').length === 2")
  return { ...ids, bytes, theirs, mine, pages: pages.length }
}

/** What the library holds of both copies, the stand-in's note and the waiting edits. */
const state = () => inPage(`
  const notes = await library.listNotes()
  const edits = await queue.waitingEdits()
  return { notes: notes.map(({ id, name, route, where, hash, conflict }) => ({ id, name, route, where: where ?? null, hash, conflict: conflict ?? null })),
    edits: edits.map(({ note, state, reason }) => ({ note, state, reason })), held: [...await fake.held()] }`)

const rows = "[...document.querySelectorAll('#compare-list li')].map((row) => ({ kinds: row.querySelector('.kinds').textContent, add: row.querySelector('button')?.getAttribute('aria-label') ?? null, figures: [...row.querySelectorAll('figure')].map((one) => one.querySelector('img')?.alt ?? one.textContent) }))"

/** Presses the button `id` of a choice, then waits until the first screen says `sentence`; resolves the state then. */
async function choose(id, sentence) {
  await page.evaluate(`document.getElementById('${id}').click()`)
  await page.until(`!document.getElementById('compare').open && document.getElementById('start-notice').textContent === ${JSON.stringify(sentence)}`)
  return state()
}

async function openComparison() {
  await page.evaluate("document.querySelector('#kept .compare').click()")
  await page.until("document.getElementById('compare').open && !document.getElementById('keep-yours').disabled")
}

test('only the pages that differ show, side by side, with their kinds in words; Close and Escape change nothing', inBrave, async () => {
  const copies = await twoCopies()
  const before = await state()
  assert.equal(before.notes.length, 2)
  await openComparison()
  assert.equal(await page.evaluate("document.getElementById('compare-state').textContent"), COPY.compareCount(2))
  assert.deepEqual(await page.evaluate(rows), [
    { kinds: COPY.changes(['ink'], ROUTE), add: COPY.addPageOf(0, ROUTE), figures: [COPY.comparedPage(0, true, ROUTE), COPY.comparedPage(0, false, ROUTE)] },
    { kinds: COPY.changes(['onlySecond'], ROUTE), add: null, figures: [COPY.notIn(true, ROUTE), COPY.comparedPage(copies.pages, false, ROUTE)] },
  ])
  // Each page there is drawn, and the focus starts on Close, which changes nothing.
  await page.until("[...document.querySelectorAll('#compare-list img')].every((one) => one.complete && one.naturalWidth > 0)")
  assert.equal(await page.evaluate("document.activeElement.id"), 'compare-close')
  assert.equal(await page.evaluate("document.getElementById('compare-yours-detail').textContent"), COPY.compareYoursDetail(1))
  // A button's name starts with the words it shows, so a person who says them reaches it.
  const names = await page.evaluate("[...document.querySelectorAll('#compare button, #kept .compare')].map((one) => [one.textContent, one.getAttribute('aria-label') ?? one.textContent])")
  for (const [words, name] of names) assert.ok(name.toLowerCase().startsWith(words.replace('…', '').toLowerCase()), `${name} starts with ${words}`)
  await page.evaluate("document.getElementById('compare-close').click()")
  await page.until("!document.getElementById('compare').open")
  assert.deepEqual(await state(), before)
  await openComparison()
  await page.press('Escape')
  await page.until("!document.getElementById('compare').open")
  assert.deepEqual(await state(), before)
})

test('Add as New Page puts a page of your copy after its own page there, and no page that was there changes', inBrave, async () => {
  const copies = await twoCopies()
  await openComparison()
  await page.evaluate("document.querySelector('#compare-list li button').click()")
  await page.until(`document.getElementById('compare-notice').textContent === ${JSON.stringify(COPY.pageAdded(0, 1, ROUTE))}`)
  const now = await state()
  const held = new Uint8Array(now.held)
  // The note there holds every page it held, each with its bytes, and one new page, the first page of your copy.
  assert.deepEqual(reader.compare(copies.theirs, held), [{ first: null, second: 1, kinds: ['onlySecond'] }])
  assert.deepEqual(reader.compare(copies.mine, held).filter(({ first }) => first === 0), [{ first: 0, second: 0, kinds: ['ink'] }])
  assert.equal(now.notes.find(({ id }) => id === copies.place).hash, sha256(held), 'the library keeps the copy there')
  assert.equal(now.notes.length, 2, 'both copies stay')
  await page.until(`document.getElementById('compare-state').textContent === ${JSON.stringify(COPY.compareCount(3))}`)
  await page.evaluate("document.getElementById('compare-close').click()")
})

test('Keep This Copy asks first; your copy then replaces the note there with your edits, and the other stays as a version', inBrave, async () => {
  const copies = await twoCopies()
  const before = await state()
  await openComparison()
  await page.evaluate("document.getElementById('keep-yours').click()")
  await page.until("document.getElementById('keep-copy').open")
  assert.equal(await page.evaluate("document.getElementById('keep-copy-title').textContent"), COPY.keepYoursTitle(`${INK}.note`, ROUTE))
  assert.equal(await page.evaluate("document.activeElement.id"), 'keep-copy-cancel')
  await page.evaluate("document.getElementById('keep-copy-cancel').click()")
  await page.until("!document.getElementById('keep-copy').open")
  assert.deepEqual(await state(), before, 'Cancel changes nothing')
  await page.evaluate("document.getElementById('keep-yours').click()")
  await page.until("document.getElementById('keep-copy').open")
  const now = await choose('keep-copy-go', COPY.keptYours(`${INK}.note`, ROUTE))
  assert.deepEqual(Buffer.from(now.held), Buffer.from(copies.mine), 'the note there is your copy with your edit')
  assert.deepEqual(now.notes, [{ id: copies.edited, name: `${INK}.note`, route: ROUTE, where: WHERE, hash: sha256(copies.mine), conflict: null }])
  assert.deepEqual(now.edits, [], 'the edit is in the note')
  const versions = await inPage(`return (await library.backupsOf('${copies.edited}')).map(({ hash }) => hash)`)
  assert.ok(versions.includes(sha256(copies.theirs)), 'the copy that was there is a version')
  assert.equal(await page.evaluate("document.querySelectorAll('#kept .compare').length"), 0)
})

test('Keep This Copy of the other side takes your copy out of the list, kept with your edits as a version', inBrave, async () => {
  const copies = await twoCopies()
  await openComparison()
  await page.evaluate("document.getElementById('keep-theirs').click()")
  await page.until("document.getElementById('keep-copy').open")
  const now = await choose('keep-copy-go', COPY.keptTheirs(`${INK}.note`, ROUTE))
  assert.deepEqual(Buffer.from(now.held), Buffer.from(copies.theirs), 'nothing was sent')
  assert.deepEqual(now.notes.map(({ id, conflict }) => ({ id, conflict })), [{ id: copies.place, conflict: null }])
  assert.deepEqual(now.edits, [])
  const versions = await inPage(`return (await library.backupsOf('${copies.place}')).map(({ hash }) => hash)`)
  assert.deepEqual(versions, [sha256(copies.mine)])
})

test('Keep Both makes your copy a note of this computer with its edit waiting, and the other the note there', inBrave, async () => {
  const copies = await twoCopies()
  await openComparison()
  const now = await choose('compare-both', COPY.keptBoth(`${INK}.note`, ROUTE))
  assert.deepEqual(Buffer.from(now.held), Buffer.from(copies.theirs), 'nothing was sent')
  const mine = now.notes.find(({ id }) => id === copies.edited)
  const theirs = now.notes.find(({ id }) => id === copies.place)
  assert.deepEqual(mine, { id: copies.edited, name: COPY.copyName(`${INK}.note`), route: 'computer', where: null, hash: sha256(copies.bytes), conflict: null })
  assert.deepEqual({ ...theirs, id: null }, { id: null, name: `${INK}.note`, route: ROUTE, where: WHERE, hash: sha256(copies.theirs), conflict: null })
  assert.deepEqual(now.edits, [{ note: copies.edited, state: 'waiting', reason: null }])
  assert.match(await page.evaluate("document.getElementById('kept').innerText"), /1 edit not downloaded/)
})

/** Adds an edit of `note` in `state` to the queue, as the queue keeps it. */
const addEdit = (note, state, target, base) => inPage(`
  await store.transaction(['edits'], 'readwrite', ({ edits }) => store.answer(edits.add({ key: crypto.randomUUID(), note: '${note}', base: '${base}',
    target: ${JSON.stringify(target)}, effect: 'removed', change: { remove: ${JSON.stringify(target.elements)} }, made: Date.now(),
    state: '${state}', backup: null, reason: null })))`)

test('an edit of the other side\'s copy that waits, or one on its way, stops every choice that would lose or resend it (#1054)', inBrave, async () => {
  const copies = await twoCopies()
  reader.open(copies.bytes)
  const target = reader.target(0, [DELETED])
  for (const [kind, choice, sentence] of [
    ['waiting', 'keep-yours', COPY.compareFailure('waiting', { name: `${INK}.note`, route: ROUTE })],
    ['sending', 'keep-yours', COPY.compareFailure('sending', { name: `${INK}.note`, route: ROUTE })],
  ]) {
    await addEdit(copies.place, kind, target, sha256(copies.theirs))
    const before = await state()
    await openComparison()
    await page.evaluate(`document.getElementById('${choice}').click()`)
    await page.until("document.getElementById('keep-copy').open")
    await page.evaluate("document.getElementById('keep-copy-go').click()")
    await page.until(`document.getElementById('compare-notice').textContent === ${JSON.stringify(sentence)}`)
    const now = await state()
    assert.deepEqual(Buffer.from(now.held), Buffer.from(copies.theirs), 'nothing was sent')
    assert.deepEqual(now.edits, before.edits, 'no edit was deleted')
    assert.equal(now.notes.length, 2, 'both copies stay')
    await page.evaluate("document.getElementById('compare-close').click()")
    await inPage("await store.transaction(['edits'], 'readwrite', ({ edits }) => store.answer(edits.clear()))")
  }
})

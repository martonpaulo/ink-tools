// Each edit drawn at once and sent in the background, a refused one taken back with its reason and Try Again,
// and Undo and Redo on waiting and on sent edits (#314), with the backups Undo needs kept (#890). In a real,
// headless Brave with a throwaway profile; the extension under test is a copy of the build whose destinations.js
// is test/fake-destination.js, a stand-in tablet that holds a copy of a public sample note and writes each
// applied edit with the core's own writer.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/drawn.test.mjs
// The time from an edit to its drawing is printed; INK_PAGES_PERF_TESTS=1 also holds it under 100 ms, as the
// search tests do: other tests in other Braves at the same time slow it down.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { REFUSED } from '../connection.js'
import { connectionOver } from '../paired.js'
import { Reader } from '../reader.js'
import { clearData, drive } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const options = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer', timeout: 120_000 }
const REMOVE = { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }
const MB = 1024 * 1024
/** The bound of #314's first criterion, in ms. */
const AT_ONCE = 100
const measured = process.env.INK_PAGES_PERF_TESTS === '1'
/** The public Manta sample whose ink strokes the writer can delete (ElementChangeTests), and two of its strokes. */
const INK = 'erase-n5-20260016-all-mechanisms'
const [FIRST, SECOND] = [12, 9]
/** Another sample, to open instead of the first. */
const OTHER = 'pages54-tablet'
const WHERE = '/storage/emulated/0/Note/Tests/Drawn.note'
const shift = (dx, dy) => [1, 0, 0, 1, dx, dy]

const reader = extension && new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
/** The targets of strokes FIRST and SECOND on page 0 of the sample, as an edit made on the page keeps them. */
const targets = () => {
  reader.open(sample(INK).bytes)
  return { first: reader.target(0, [FIRST]), second: reader.target(0, [SECOND]) }
}

let folder, page

/** A copy of the build in a folder of its own, with the stand-in in place of destinations.js, open in Brave. */
async function standIn() {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-drawn-'))
  const copy = path.join(folder, 'extension')
  fs.cpSync(extension, copy, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'fake-destination.js'), path.join(copy, 'destinations.js'))
  // Its drawings are compared pixel by pixel, and the graphics card smooths a picture in its own way.
  return drive(copy, { software: true })
}

before(async () => {
  if (!options.skip) page = await standIn()
})
after(() => Promise.resolve(page?.brave.finish()).finally(() => folder && fs.rmSync(folder, REMOVE)))

/** Runs `body` in the page with the extension's modules at hand, the page's own as `view`, and gives back its value. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, queue, store, fake, view, copy] = await Promise.all(['library', 'queue', 'store', 'destinations', 'page', 'copy']
    .map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)

/** A checksum of the first page's pixels as the page shows them, in `box` or whole. */
const PIXELS = `((box) => {
  const canvas = document.querySelector('#pages .page canvas')
  if (!canvas || canvas.width === 0) return null
  const { left = 0, top = 0, right = canvas.width, bottom = canvas.height } = box ?? {}
  const data = canvas.getContext('2d').getImageData(left, top, right - left, bottom - top).data
  let sum = 2166136261
  for (let at = 0; at < data.length; at += 4) sum = Math.imul(sum ^ data[at], 16777619)
  return sum >>> 0
})`
const pixels = (box) => page.evaluate(`${PIXELS}(${JSON.stringify(box ?? null)})`)

/** Waits until the first page shows pixels other than `than`, whole. */
async function changed(than) {
  await page.until(`${PIXELS}() !== null && ${PIXELS}() !== ${than}`)
  return pixels()
}

/**
 * A fresh profile's data, editing on, and the sample opened on the stand-in, which holds its bytes: as a note
 * opened from the tablet. Resolves the kept note's id and hash.
 */
async function opened(plan = {}, file = sample(INK).file) {
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(file)
  await page.until(`document.getElementById('name').textContent === '${INK}.note' && Boolean(localStorage.lastNote)`)
  const note = await inPage(`
    await (await import('./editing.js')).turnOnEditing()
    const { id } = JSON.parse(localStorage.lastNote)
    const kept = await library.noteOf(id)
    await store.transaction(['notes'], 'readwrite', ({ notes }) => store.answer(notes.put({ ...kept, route: 'fake', where: ${JSON.stringify(WHERE)} })))
    await fake.plan(${JSON.stringify(plan)})
    await fake.hold(new Uint8Array(await kept.copy.arrayBuffer()))
    return { id, hash: kept.hash }`)
  await page.reload(`document.getElementById('name').textContent === '${INK}.note'`)
  await page.until(`${PIXELS}() !== null`)
  return note
}

/** Makes an edit through the page's one door, and resolves once it is kept: its key, or the kind of its failure. */
const edit = (made, key) => inPage(`globalThis.made = view.edit(${JSON.stringify(made)}, ${JSON.stringify(key)})
  .then((kept) => kept, (error) => error.kind ?? error.message)
  return globalThis.made`)
const sendNow = () => inPage("await chrome.runtime.sendMessage({ call: 'send' })")
const queued = () => inPage('return (await queue.waitingEdits()).map(({ key, state, reason }) => ({ key, state, reason }))')
const held = () => inPage('return fake.held()')
const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex')
const sha256 = (bytes) => crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  .then((digest) => Buffer.from(digest).toString('hex'))

/** Waits until the queue holds no edit and the open note's copy is read again after its last send. */
const delivered = () => inPage(`for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((wake) => setTimeout(wake, 20))) {
    const { id } = JSON.parse(localStorage.lastNote)
    if ((await queue.waitingEdits()).length === 0 && !(await library.noteOf(id)).stale) return
  }
  throw new Error('the edits were not sent')`)

/** Waits until the page shows the note's kept copy whose SHA-256 is `hash`, read again after a send (#992). */
const showing = (hash) => page.until(`document.getElementById('pages').dataset.copy === '${hash}'`)

/** Deletes `target` of the note as `opened` left it, and waits until the page shows the copy the send left: its hash. */
async function deleteAndSend(note, target, key) {
  const untouched = await pixels()
  await edit({ note: note.id, base: note.hash, target, effect: 'removed', change: { kind: 'delete' } }, key)
  await changed(untouched)
  await delivered()
  const now = await sha256(await held())
  await showing(now)
  return now
}

test('an edit is drawn within 100 ms, before any connection answers (#314)', options, async () => {
  const { first } = targets()
  // The stand-in is away: nothing it could answer reaches the page.
  const note = await opened({ off: true })
  const before = await pixels(first.elements[0])
  const took = await page.evaluate(`(async () => {
    const view = await import('./page.js')
    const sum = ${PIXELS}
    const start = performance.now()
    globalThis.made = view.edit(${JSON.stringify({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { kind: 'delete' } })}, 'at-once')
    for (; performance.now() - start < 5000; await new Promise((wake) => setTimeout(wake, 1))) {
      if (sum(${JSON.stringify(first.elements[0])}) !== ${before}) return performance.now() - start
    }
    return null
  })()`)
  assert.ok(took !== null, 'the edit was never drawn')
  console.log(`Brave: a deleted stroke drawn in ${took.toFixed(1)} ms, with the connection away`)
  if (measured) assert.ok(took < AT_ONCE, `drawn in ${took.toFixed(1)} ms`)
  assert.equal(await page.evaluate('globalThis.made'), 'at-once')
  assert.deepEqual(await queued(), [{ key: 'at-once', state: 'waiting', reason: null }])
})

// The page list keeps its place when a page is drawn again (#826): the chosen row, the list's scroll and the small
// page's size stay within one pixel while the edited page and its small picture are drawn again.
test('the page list keeps its place when an edit draws a page again (#826)', options, async () => {
  const { first } = targets()
  const note = await opened({ off: true })
  const THUMB = `(() => {
    const canvas = document.querySelector('#list canvas')
    if (!canvas || canvas.width === 0) return null
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    let sum = 2166136261
    for (let at = 0; at < data.length; at += 4) sum = Math.imul(sum ^ data[at], 16777619)
    return sum >>> 0
  })()`
  await page.until(`!document.getElementById('side').hidden && ${THUMB} !== null`)
  const place = () => page.evaluate(`(() => {
    const side = document.getElementById('side')
    const chosen = side.querySelector('#list [aria-current]').getBoundingClientRect()
    return { scroll: side.scrollTop, row: chosen.top, height: chosen.height }
  })()`)
  const [before, shown, small] = [await place(), await pixels(), await page.evaluate(THUMB)]
  assert.equal(await edit({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { kind: 'delete' } }, 'drawn-again'), 'drawn-again')
  await changed(shown)
  await page.until(`${THUMB} !== null && ${THUMB} !== ${small}`)
  const after = await place()
  for (const part of ['scroll', 'row', 'height']) {
    assert.ok(Math.abs(after[part] - before[part]) <= 1, `the list's ${part} went from ${before[part]} to ${after[part]}`)
  }
})

test('a refused edit leaves the page as it was, with its reason and Try Again (#314)', options, async () => {
  const { first } = targets()
  const note = await opened({ writes: true, at: 'refused', refuse: REFUSED.invalid, why: 'pen-down' })
  const before = await pixels()
  await edit({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { kind: 'delete' } }, 'refused')
  await page.until("!document.getElementById('refused').hidden")
  await page.until(`${PIXELS}() === ${before}`)
  const said = await inPage(`const [edit] = await queue.waitingEdits()
    return { sentence: copy.COPY.editFailure(edit, { name: '${INK}.note', route: 'fake' }), shown: document.getElementById('refused-notice').textContent,
      button: document.getElementById('retry').textContent, role: document.getElementById('refused-notice').getAttribute('role') }`)
  assert.equal(said.shown, said.sentence)
  assert.match(said.shown, /pen|nothing changed/i)
  assert.equal(said.button, 'Try Again')
  assert.equal(said.role, 'alert')

  // Try Again sends the same edit again, and the page draws it once more.
  await inPage(`await fake.plan({ writes: true })`)
  await page.evaluate("document.getElementById('retry').focus(); document.getElementById('retry').click()")
  await page.until("document.getElementById('refused').hidden")
  assert.equal(await page.evaluate('document.activeElement.id'), 'pages', 'the keyboard goes on from the pages')
  const after = await changed(before)
  assert.notEqual(after, before)
  await delivered()
  await showing(await sha256(await held()))
  assert.deepEqual(await queued(), [])
})

test('the drawing before and after the send is the same, for each kind of edit (#314)', options, async () => {
  const { first, second } = targets()
  const note = await opened({ off: true, writes: true })
  const untouched = await pixels()

  // A deletion of ink: drawn from the writer before the send, then from the tablet's copy after it.
  await edit({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { kind: 'delete' } }, 'delete')
  const drawn = await changed(untouched)
  await inPage(`await fake.plan({ writes: true })`)
  await sendNow()
  const sent = await sha256(await held())
  assert.notEqual(sent, note.hash, 'the stand-in wrote the edit')
  await showing(sent)
  assert.equal(await pixels(), drawn, 'the same drawing after the send')

  // A move, which the writer does not make yet (#911): the page says so on that page instead of drawing it.
  await inPage(`await fake.plan({ off: true, writes: true })`)
  const now = await inPage(`return (await library.noteOf(${JSON.stringify(note.id)})).hash`)
  await edit({ note: note.id, base: now, target: second, effect: shift(30, 40), change: { kind: 'move' } }, 'move')
  await page.until(`document.querySelector('#pages .page h2').textContent.includes(${JSON.stringify((await import('../copy.js')).COPY.notShownYet)})`)
  assert.equal(await pixels(), drawn)
})

test('Undo and Redo work on a waiting edit and on a sent one, by key and by button (#314)', options, async () => {
  const { first } = targets()
  const note = await opened({ off: true, writes: true })
  const untouched = await pixels()
  const buttons = () => page.evaluate("['undo', 'redo'].map((id) => [document.getElementById(id).getAttribute('aria-disabled'), document.getElementById(id).getAttribute('aria-label')])")
  assert.deepEqual((await buttons()).map(([disabled]) => disabled), ['true', 'true'])

  // Waiting: Undo takes it off the queue, Redo keeps it again; neither is sent.
  await edit({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { kind: 'delete' } }, 'waiting')
  const drawn = await changed(untouched)
  await page.until("document.getElementById('undo').getAttribute('aria-disabled') === 'false'")
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('z', 'control')
  await page.until(`${PIXELS}() === ${untouched}`)
  assert.deepEqual(await queued(), [])
  assert.match(await page.evaluate("document.getElementById('undo-said').textContent"), /undone/)
  await page.press('z', 'control', 'shift')
  await page.until(`${PIXELS}() === ${drawn}`)
  assert.equal((await queued()).length, 1)

  // Sent: Undo puts back the backup kept before the send, on the note the edit left, and Redo the edit again.
  await inPage(`await fake.plan({ writes: true })`)
  await sendNow()
  const sent = await sha256(await held())
  await showing(sent)
  await page.evaluate("document.getElementById('undo').click()")
  await page.until(`${PIXELS}() === ${untouched}`)
  assert.equal(await sha256(await held()), note.hash, 'the tablet has the note as it was before the edit')
  await page.evaluate("document.getElementById('redo').click()")
  await page.until(`${PIXELS}() === ${drawn}`)
  assert.equal(await sha256(await held()), sent)
  // The bar follows the send, so it changes after the tablet has the note.
  await page.until("document.getElementById('undo').getAttribute('aria-disabled') === 'false'")
  const [undo, redo] = await buttons()
  assert.deepEqual(undo, ['false', 'Undo Delete'])
  assert.equal(redo[0], 'true')
})

test('Undo after a change made on the tablet never removes what was written there (#314)', options, async () => {
  const { first, second } = targets()
  const note = await opened({ writes: true })
  await deleteAndSend(note, first, 'edit')

  // On the tablet, the person erases another stroke after the edit arrived.
  reader.open(new Uint8Array(await held()))
  const theirs = [...reader.copy([{ target: second, effect: 'removed' }]).bytes]
  await inPage(`await fake.hold(${JSON.stringify(theirs)})`)
  await page.evaluate("document.getElementById('undo').click()")
  await page.until("!document.getElementById('refused').hidden")
  assert.deepEqual(await held(), theirs, 'the tablet keeps its own stroke erased, and the edit')
  // Both copies stay: the edited one and the tablet's newer one, beside it (#360, #889).
  const notes = await inPage('return (await library.listNotes()).map(({ conflict }) => conflict?.side ?? null)')
  assert.equal(notes.length, 2, await page.evaluate("document.getElementById('refused-notice').textContent"))
  // Undo offers the edit again: the note still has it.
  assert.equal(await page.evaluate("document.getElementById('undo').getAttribute('aria-disabled')"), 'false')
})

test('why Undo changed nothing stays over an older refusal, and leaves with its note (#314)', options, async () => {
  const { first, second } = targets()
  const note = await opened({ writes: true })
  const now = await deleteAndSend(note, first, 'sent')
  // A later edit is refused, so its reason shows; then a waiting edit of the note keeps Undo from a sent one.
  await inPage(`await fake.plan({ writes: true, at: 'refused', refuse: REFUSED, why: 'pen-down' })`.replace('REFUSED', `'${REFUSED.invalid}'`))
  await edit({ note: note.id, base: now, target: second, effect: 'removed', change: { kind: 'delete' } }, 'refused')
  await page.until("!document.getElementById('refused').hidden")
  await inPage(`await fake.plan({ off: true })
    await queue.saveEdit({ note: ${JSON.stringify(note.id)}, base: ${JSON.stringify(now)}, change: {} }, 'ahead')`)
  const notice = "document.getElementById('refused-notice').textContent"
  const refusal = await page.evaluate(notice)
  await page.until("document.getElementById('undo').getAttribute('aria-disabled') === 'false'")
  await page.evaluate("document.getElementById('undo').click()")
  const said = (await import('../copy.js')).COPY.undoWaits({ step: 'Undo' })
  await page.until(`${notice} === ${JSON.stringify(said)}`)
  // Anything that reads the queue again leaves it there: closing it is what brings the refusal back.
  await inPage(`await queue.saveEdit({ note: ${JSON.stringify(note.id)}, base: ${JSON.stringify(now)}, change: {} }, 'later')
    await new Promise((wake) => setTimeout(wake, 500))`)
  assert.equal(await page.evaluate(notice), said)
  await page.evaluate("document.getElementById('refused-close').click()")
  await page.until(`${notice} === ${JSON.stringify(refusal)}`)

  // Said again, it leaves when another note opens.
  await page.evaluate("document.getElementById('undo').click()")
  await page.until(`${notice} === ${JSON.stringify(said)}`)
  await page.choose(sample(OTHER).file)
  await page.until(`document.getElementById('name').textContent === '${OTHER}.note'`)
  await page.until("document.getElementById('refused').hidden")
})

test('a refused edit counts as waiting nowhere and stops no later edit of the note (#314)', options, async () => {
  const { first, second } = targets()
  const note = await opened({ writes: true, at: 'first', refuse: REFUSED.invalid, why: 'pen-down' })
  await edit({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { kind: 'delete' } }, 'first')
  await page.until("!document.getElementById('refused').hidden")
  const counts = await inPage(`return { row: (await library.listNotes())[0].edits, settings: (await library.space()).edits }`)
  assert.deepEqual(counts, { row: 0, settings: 0 })
  const now = await inPage(`return (await library.noteOf(${JSON.stringify(note.id)})).hash`)
  await edit({ note: note.id, base: now, target: second, effect: 'removed', change: { kind: 'delete' } }, 'second')
  assert.equal(await page.evaluate('globalThis.made'), 'second')
  for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((wake) => setTimeout(wake, 50))) {
    if (!(await queued()).some(({ key }) => key === 'second')) break
  }
  assert.deepEqual((await queued()).map(({ key, state }) => [key, state]), [['first', 'refused']])
  assert.equal((await inPage("return fake.applied()")).second, 1)
})

test('the backups an open history needs stay when the space fills (#890)', options, async () => {
  const { first, second } = targets()
  const note = await opened({ writes: true })
  const now = await deleteAndSend(note, first, 'one')
  await edit({ note: note.id, base: now, target: second, effect: 'removed', change: { kind: 'delete' } }, 'two')
  await delivered()
  await delivered()
  await showing(await sha256(await held()))
  const result = await inPage(`
    const history = await import('./history.js')
    const needed = [...await history.heldBackups()]
    // 594 MB of backups of three other notes, over the 500 MB of all backups together.
    const keep = (name) => library.keepNote({ name, copy: new Blob([new Uint8Array([0])]), hash: 'start of ' + name, words: [[]] })
    const others = await Promise.all(['X.note', 'Y.note', 'Z.note'].map(keep))
    for (const [at, id] of [others[0], others[0], others[0], others[1], others[1], others[2]].entries()) {
      await store.transaction(['notes'], 'readwrite', async ({ notes }) => {
        const kept = await store.answer(notes.get(id))
        await store.answer(notes.put({ ...kept, copy: new Blob([new Uint8Array(${99 * MB}).fill(at + 1)]), hash: id + '#' + at, size: ${99 * MB} }))
      })
      await library.backUpNote(id)
    }
    const left = new Set((await library.backupsOf(${JSON.stringify(note.id)})).map(({ id }) => id))
    const total = (await library.space()).backupsBytes
    return { needed, kept: needed.filter((id) => left.has(id)), total }`)
  assert.equal(result.needed.length, 2, 'one backup for each edit Undo can take back')
  assert.deepEqual(result.kept, result.needed)
  assert.ok(result.total <= 500 * MB + 2 * sample(INK).bytes.length, `the rest keeps the limit: ${result.total}`)
})

test('every backup of a note is in one place, whatever connection made it (#890)', options, async () => {
  const { first } = targets()
  const note = await opened({ writes: true })
  await inPage(`await library.backUpNote(${JSON.stringify(note.id)})`)
  await edit({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { kind: 'delete' } }, 'sent')
  await delivered()
  await showing(await sha256(await held()))
  const all = await inPage(`return { of: (await library.backupsOf(${JSON.stringify(note.id)})).length,
    folders: new Set((await store.transaction(['backups'], 'readonly', ({ backups }) => store.answer(backups.getAll()))).map(({ note }) => note)).size }`)
  assert.deepEqual(all, { of: 1, folders: 1 }, 'the page and the send kept the same copy once, under the note')
})

test('a refusal that wrote part of an edit is not read as one that wrote nothing (#314)', async () => {
  const answer = { status: 422, ok: false, refusal: 'save-failed', written: 1 }
  const tablet = connectionOver(async () => ({ json: answer }), { get: async () => ({ host: '127.0.0.1', port: 53318 }) })
  const change = { path: '/storage/emulated/0/Note/Tests/A.note', ops: [] }
  assert.deepEqual(await tablet.send({ key: 'k', base: 'b'.repeat(64), change }), { refused: REFUSED.invalid, why: 'save-failed', partly: true })
  answer.written = 0
  assert.deepEqual(await tablet.send({ key: 'k', base: 'b'.repeat(64), change }), { refused: REFUSED.invalid, why: 'save-failed' })
})

test('after a renewed copy of the open note, Find and the page read the words of that copy, not the old ones (#314)', options, async () => {
  const [before, after] = [sample(WITH_WORDS), sample('templates')]
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(before.file)
  await page.until(`document.getElementById('name').textContent === '${WITH_WORDS}.note' && Boolean(localStorage.lastNote)`)
  const lines = () => page.evaluate("[...document.querySelectorAll('#pages .sheet .unseen p')].map((line) => line.textContent)")
  const find = async (text) => {
    await page.evaluate(`(() => { const box = document.getElementById('query'); box.value = ''; box.dispatchEvent(new Event('input')) })()`)
    await page.evaluate(`(() => { const box = document.getElementById('query'); box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event('input')) })()`)
    await page.until("document.getElementById('count').textContent !== ''")
    return page.evaluate("document.querySelectorAll('#results li').length")
  }
  assert.ok((await lines()).includes('decoration'))
  assert.ok(await find('decoration') > 0, 'the old copy has the word')

  // The connection's copy after an edit is another note with other words: it is kept, then the page follows it.
  const hash = sha256Of(after.bytes)
  await inPage(`const { id } = JSON.parse(localStorage.lastNote)
    const kept = await library.noteOf(id)
    const empty = [[], [], []]
    await library.renewCopy(id, { from: kept.hash, copy: new Blob([new Uint8Array(${JSON.stringify([...after.bytes])})]), hash: ${JSON.stringify(hash)}, words: empty })
    await (await import('./undo.js')).follow()`)
  await showing(hash)
  assert.deepEqual(await lines(), [], 'the page holds the words of the new copy')
  assert.equal(await find('decoration'), 0, 'Find does not find a word the new copy lacks')
  assert.match(await page.evaluate("document.getElementById('count').textContent"), /No recognized words|No results/)
})

test('an edit made on the copy a renewal just replaced is not kept, and one made on the new copy is (#314)', options, async () => {
  const { first, second } = targets()
  const note = await opened({ writes: true })
  const renewed = 'f'.repeat(64)
  // The copy is renewed, as the queue does after a send, an instant before the page's edit reaches the worker.
  await inPage(`const kept = await library.noteOf(${JSON.stringify(note.id)})
    await library.renewCopy(${JSON.stringify(note.id)}, { from: kept.hash, copy: kept.copy, hash: ${JSON.stringify(renewed)}, words: [] })`)
  assert.equal(await edit({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { kind: 'delete' } }, 'old'), 'copyChanged')
  assert.deepEqual(await queued(), [], 'nothing was kept on the old copy')
  assert.equal(await edit({ note: note.id, base: renewed, target: second, effect: 'removed', change: { kind: 'delete' } }, 'new'), 'new')
  assert.deepEqual((await queued()).map(({ key }) => key), ['new'])
})

/** Waits until the queue holds no edit. */
const emptied = () => inPage(`for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((wake) => setTimeout(wake, 20))) {
    if ((await queue.waitingEdits()).length === 0) return true
  }
  return false`)

test('a removal and an inserted picture made on a page reach a note that is closed on the tablet, written whole (#878, #264)', options, async () => {
  const { first } = targets()
  const note = await opened({ closed: true })
  assert.equal(await edit({ note: note.id, base: note.hash, target: first, effect: 'removed', change: { remove: first.elements } }, 'removal'), 'removal')
  await sendNow()
  assert.equal(await emptied(), true, 'the removal left the queue')
  assert.equal(await inPage('return fake.saves()'), 1, 'saved once, as a whole note')
  reader.open(Uint8Array.from(await held()))
  assert.deepEqual(reader.aim(first), { missing: 'element' }, 'the stroke is gone from the note there')
  const pictures = reader.elements(0).filter(({ kind }) => kind === 'picture').length
  // A picture, as the page inserts it: its box and its PNG in the Manta's greys.
  const png = Buffer.from(reader.toned(new Uint8Array(40 * 30 * 4).fill(128), 40, 30)).toString('base64')
  const kept = await inPage(`return library.noteOf(${JSON.stringify(note.id)})`)
  const insert = [{ kind: 'picture', rect: { left: 400, top: 400, right: 440, bottom: 430 }, png }]
  assert.equal(await edit({ note: note.id, base: kept.hash, target: reader.target(0, []), effect: null, change: { insert } }, 'insert'), 'insert')
  await sendNow()
  assert.equal(await emptied(), true, 'the insert left the queue')
  assert.equal(await inPage('return fake.saves()'), 2)
  reader.open(Uint8Array.from(await held()))
  assert.equal(reader.elements(0).filter(({ kind }) => kind === 'picture').length, pictures + 1, 'the note there holds the picture')
})

test('an Undo pressed while another Undo runs is kept and runs after it, never dropped in silence (#965, rule 8)', options, async () => {
  const { first, second } = targets()
  const note = await opened({ off: true })
  for (const [target, key] of [[first, 'one'], [second, 'two']]) {
    assert.equal(await edit({ note: note.id, base: note.hash, target, effect: 'removed', change: { remove: target.elements } }, key), key)
  }
  await page.until("document.getElementById('undo').getAttribute('aria-disabled') === 'false'")
  // Two presses at once: the second comes while the step of the first still runs.
  await page.evaluate("document.getElementById('undo').click(); document.getElementById('undo').click()")
  assert.equal(await emptied(), true, 'both edits were taken off the queue')
  await page.until("document.getElementById('redo').getAttribute('aria-disabled') === 'false'")
})

test('an edit made on a copy that two renewals replaced is not kept either (#314)', options, async () => {
  const { first } = targets()
  const note = await opened({ writes: true })
  const renewals = ['e'.repeat(64), 'f'.repeat(64)]
  await inPage(`const id = ${JSON.stringify(note.id)}
    for (const hash of ${JSON.stringify(renewals)}) {
      const kept = await library.noteOf(id)
      await library.renewCopy(id, { from: kept.hash, copy: kept.copy, hash, words: [] })
    }`)
  for (const [base, key] of [[note.hash, 'oldest'], [renewals[0], 'older']]) {
    assert.equal(await edit({ note: note.id, base, target: first, effect: 'removed', change: { remove: first.elements } }, key), 'copyChanged', key)
  }
  assert.deepEqual(await queued(), [], 'nothing was kept on an old copy')
})

/** A box no element of a page has, and a sample with none of INK's pages. */
/** The sample with `edits` written in by the reader's writer, each one aimed at page 0 of the copy before it. */
function writtenOn(bytes, ...edits) {
  for (const { elements = [], ...edit } of edits) {
    reader.open(bytes)
    const copy = reader.copy([{ target: reader.target(0, elements), effect: null, ...edit }])
    assert.deepEqual(copy.refused, [])
    bytes = copy.bytes
  }
  return bytes
}

/**
 * The sample with a picture inserted under stroke FIRST, as a file named as the sample in a folder of its own; the
 * targets of the picture and of FIRST on it; and, in base64, the same note with FIRST gone, as a tablet that took
 * the ink over the picture leaves it (#701).
 */
function underInk() {
  reader.open(sample(INK).bytes)
  const { frame } = reader.elements(0).find(({ number }) => number === FIRST)
  const [width, height] = [frame.right - frame.left + 20, frame.bottom - frame.top + 20].map(Math.round)
  const png = Buffer.from(reader.toned(new Uint8Array(width * height * 4).fill(200), width, height)).toString('base64')
  const rect = { left: Math.round(frame.left) - 10, top: Math.round(frame.top) - 10 }
  Object.assign(rect, { right: rect.left + width, bottom: rect.top + height })
  const insert = { insert: [{ kind: 'picture', rect, png }] }
  const bytes = writtenOn(sample(INK).bytes, insert)
  // The writer deletes no ink a picture lies under, so the note without it is made the other way round.
  const taken = writtenOn(sample(INK).bytes, { elements: [FIRST], effect: 'removed' }, insert)
  const file = path.join(folder, 'under-ink', `${INK}.note`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, bytes)
  reader.open(bytes)
  const picture = reader.elements(0).find(({ kind }) => kind === 'picture').number
  return { file, picture: reader.target(0, [picture]), ink: reader.target(0, [FIRST]), leaves: Buffer.from(taken).toString('base64') }
}

test('a picture moved on the tablet that also took the ink over it is refused, and the note put back as it was (#701)', options, async () => {
  const { file, picture, ink, leaves } = underInk()
  const note = await opened({ leaves }, file)
  assert.equal(await edit({ note: note.id, base: note.hash, target: picture, effect: shift(30, 40), change: { kind: 'move' } }, 'moved'), 'moved')
  await page.until("!document.getElementById('refused').hidden")
  assert.deepEqual(await queued(), [{ key: 'moved', state: 'refused', reason: 'inkMoved' }])
  const now = Uint8Array.from(await held())
  assert.equal(await sha256(now), note.hash, 'the note there is the one before the move')
  reader.open(now)
  assert.equal(reader.aim(ink).page, 0, 'the ink is on its page, in its place')
  const said = await inPage(`const [edit] = await queue.waitingEdits()
    return { sentence: copy.COPY.editFailure(edit, { name: '${INK}.note', route: 'fake' }), shown: document.getElementById('refused-notice').textContent,
      retry: document.getElementById('retry').hidden }`)
  assert.equal(said.shown, said.sentence)
  assert.match(said.shown, /put the note back/)
  assert.equal(said.retry, true, 'no Try Again: the same move would take the ink again')
})

test('when the note cannot be put back, the refusal says so and the page reads what the tablet wrote (#701)', options, async () => {
  const { file, picture, ink, leaves } = underInk()
  const note = await opened({ leaves, stageFails: true }, file)
  assert.equal(await edit({ note: note.id, base: note.hash, target: picture, effect: shift(30, 40), change: { kind: 'move' } }, 'kept'), 'kept')
  await page.until("!document.getElementById('refused').hidden")
  assert.deepEqual(await queued(), [{ key: 'kept', state: 'refused', reason: 'inkMovedKept' }])
  const now = Uint8Array.from(await held())
  reader.open(now)
  assert.deepEqual(reader.aim(ink), { missing: 'element' })
  await showing(await sha256(now))
})

test('a picture moved on the tablet with the ink around it kept is applied (#701)', options, async () => {
  const { file, picture } = underInk()
  const note = await opened({ writes: true }, file)
  assert.equal(await edit({ note: note.id, base: note.hash, target: picture, effect: shift(30, 40), change: { kind: 'move' } }, 'applied'), 'applied')
  await delivered()
  assert.deepEqual(await queued(), [])
  // The kept copy is the one the tablet holds now: the move counted, and nothing was put back.
  assert.equal(await inPage(`return (await library.noteOf(${JSON.stringify(note.id)})).hash`), await sha256(await held()))
  assert.equal(await inPage('return fake.saves()'), 0)
})

const NOWHERE = { left: 0, top: 0, right: 1, bottom: 1 }
const ELSEWHERE = 'templates'

test('an edit whose page or element is gone is refused in one sentence with one action, also under a dialog while the note is replaced (#892)', options, async () => {
  const { first, second } = targets()
  /** What the notice over the pages shows: its sentence, the one for `reason`, and which buttons it offers. */
  const notice = (reason) => inPage(`return {
    shown: document.getElementById('refused-notice').textContent,
    sentence: copy.COPY.editFailure({ reason: '${reason}' }, { name: '${INK}.note', route: 'fake' }),
    retry: !document.getElementById('retry').hidden, close: !document.getElementById('refused-close').hidden }`)
  const reasonOf = (key) => inPage(`return (await queue.waitingEdits()).find((edit) => edit.key === '${key}')?.reason`)
  const appliedOf = (key) => inPage(`return (await fake.applied())['${key}'] ?? 0`)

  // The element: its page is there, but no element of it has the box, so the aim at the send finds nothing.
  let note = await opened({ writes: true })
  await edit({ note: note.id, base: note.hash, target: { page: first.page, elements: [NOWHERE] }, effect: 'removed', change: { remove: [NOWHERE] } }, 'no-element')
  await page.until("!document.getElementById('refused').hidden")
  assert.equal(await reasonOf('no-element'), 'missing-element')
  let said = await notice('missing-element')
  assert.equal(said.shown, said.sentence, 'one sentence, the one of its reason')
  assert.deepEqual([said.retry, said.close], [false, true], 'one action: Close, as Try Again would miss again')
  assert.equal(await appliedOf('no-element'), 0, 'nothing was sent')

  // The page: the send is held out of reach, a dialog opens, and the note is replaced by a copy with none of
  // its pages while the dialog stays open; the send then finds no page.
  note = await opened({ writes: true, at: 'gone-page', lost: true })
  await edit({ note: note.id, base: note.hash, target: second, effect: 'removed', change: { remove: second.elements } }, 'gone-page')
  await page.until("document.getElementById('refused').hidden")
  await inPage(`for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((wake) => setTimeout(wake, 20))) {
      if ((await queue.waitingEdits()).find((edit) => edit.key === 'gone-page')?.state === 'sending') return
    }
    throw new Error('the send was not tried')`)
  // The dialog stands for any of the page's dialogs: none of them holds a page number (#892).
  await page.evaluate("document.getElementById('unwritten').showModal()")
  const { bytes } = sample(ELSEWHERE)
  await inPage(`const { id } = JSON.parse(localStorage.lastNote)
    await store.transaction(['notes'], 'readwrite', async ({ notes }) => {
      const kept = await store.answer(notes.get(id))
      await store.answer(notes.put({ ...kept, copy: new Blob([new Uint8Array(${JSON.stringify([...bytes])})]), hash: '${sha256Of(bytes)}' }))
    })
    await (await import('./undo.js')).follow()
    await fake.plan({ writes: true })
    await chrome.runtime.sendMessage({ call: 'send' })`)
  await page.until("!document.getElementById('refused').hidden")
  assert.equal(await reasonOf('gone-page'), 'missing-page')
  said = await notice('missing-page')
  assert.equal(said.shown, said.sentence, 'one sentence, the one of its reason')
  assert.deepEqual([said.retry, said.close], [false, true], 'one action: Close')
  assert.equal(await page.evaluate("document.getElementById('unwritten').open"), true, 'the dialog stays open over the replaced note')
  assert.equal(await appliedOf('gone-page'), 0, 'nothing was sent')

  // Closing the dialog leaves the sentence; its Close takes the edit off the queue.
  await page.evaluate("document.getElementById('unwritten').close('cancel')")
  assert.equal((await notice('missing-page')).shown, said.sentence)
  await page.evaluate("document.getElementById('refused-close').click()")
  await page.until("document.getElementById('refused').hidden")
  assert.deepEqual(await queued(), [])
})

/** A checksum of the first page's small picture, and of the page's own drawing made that small, as `put` makes it. */
const PICTURES = `(() => {
  const [canvas, thumbnail] = [document.querySelector('#pages .page canvas'), document.querySelector('#list canvas')]
  if (!canvas || canvas.width === 0 || !thumbnail || thumbnail.width === 0) return null
  const sum = (from) => {
    const data = from.getContext('2d').getImageData(0, 0, from.width, from.height).data
    let value = 2166136261
    for (let at = 0; at < data.length; at += 4) value = Math.imul(value ^ data[at], 16777619)
    return value >>> 0
  }
  const again = Object.assign(document.createElement('canvas'), { width: thumbnail.width, height: thumbnail.height })
  const context = again.getContext('2d', { alpha: false })
  context.imageSmoothingQuality = 'high'
  context.drawImage(canvas, 0, 0, again.width, again.height)
  return { shown: sum(thumbnail), page: sum(again) }
})`

test('a drawing of an older copy that arrives after a newer copy never replaces it, in the page or its small picture (#508)', options, async () => {
  const { first } = targets()
  const note = await opened({ off: true })
  const untouched = await pixels()
  reader.open(sample(INK).bytes)
  const older = reader.copy([{ target: first, effect: 'removed' }]).bytes
  const olderWords = reader.open(older).words
  const newerWords = reader.open(sample(INK).bytes).words
  // The first drawing of page 1 asked for from now on is held: it is drawn from the older copy, and reaches the
  // page only after the newer copy is open.
  await inPage(`const { NoteWorker } = await import('./note-worker.js')
    const real = NoteWorker.prototype.call
    let release
    const gate = new Promise((done) => { release = done })
    Object.assign(globalThis, { release, held: false })
    NoteWorker.prototype.call = function (name, ...args) {
      const answer = real.call(this, name, ...args)
      if (name !== 'drawPage' || args[0] !== 0 || globalThis.held) return answer
      globalThis.held = true
      return answer.then((value) => gate.then(() => value), (error) => gate.then(() => { throw error }))
    }`)
  const renew = (bytes, hash, words) => `const kept = await library.noteOf(${JSON.stringify(note.id)})
    await library.renewCopy(${JSON.stringify(note.id)}, { from: kept.hash, copy: new Blob([new Uint8Array(${JSON.stringify([...bytes])})]), hash: ${JSON.stringify(hash)}, words: ${JSON.stringify(words)} })
    await (await import('./undo.js')).follow()`
  const olderHash = sha256Of(older)
  await inPage(renew(older, olderHash, olderWords))
  await showing(olderHash)
  await page.until('globalThis.held')

  // The newer copy, the note as it was opened, arrives while the older drawing is still on its way.
  const took = await page.evaluate(`(async () => {
    const start = performance.now()
    await (async () => { ${renew(sample(INK).bytes, note.hash, newerWords).replaceAll('library.', '(await import(\'./library.js\')).')} })()
    globalThis.release()
    const sum = ${PIXELS}
    const pictures = ${PICTURES}
    for (; performance.now() - start < 10_000; await new Promise((wake) => setTimeout(wake, 5))) {
      const both = pictures()
      if (sum() === ${untouched} && both && both.shown === both.page) return performance.now() - start
    }
    return null
  })()`)
  assert.ok(took !== null, 'the page or its small picture kept the older copy')
  console.log(`Brave: the page and its small picture show the newer copy ${took.toFixed(1)} ms after it was kept`)
  if (measured) assert.ok(took < 1000, `shown in ${took.toFixed(1)} ms`)
  // Nothing older comes later.
  await new Promise((wake) => setTimeout(wake, 300))
  assert.equal(await pixels(), untouched)
  const both = await page.evaluate(`${PICTURES}()`)
  assert.equal(both.shown, both.page, 'the small picture is of the same copy as the page')
  assert.equal(await page.evaluate("document.getElementById('pages').dataset.copy"), note.hash)
})

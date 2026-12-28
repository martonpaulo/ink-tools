// The search over every note of the library (#519), in a real, headless Brave with a throwaway profile: the
// lines found in each kept note, the notes it could not search named, the notes kept only elsewhere counted,
// a line that opens its note at the word, and the time of the first results over 1,000 notes. Nothing connects
// anywhere: the connection is the stand-in of test/fake-destination.js.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/search-all.test.mjs
// The time is printed; INK_PAGES_PERF_TESTS=1 also holds it to its bound.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { driveFakeCopy, leave } from './driver.mjs'
import { sample, syntheticNotes, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const measured = process.env.INK_PAGES_PERF_TESTS === '1'
/** The bound of #519 on the first results over 1,000 kept notes, from the key to the list shown, in ms. */
const FIRST_RESULTS = 500
const MANY = { notes: 1000, pages: 10, lines: 6, words: 10, rare: 'quorvex', rareIn: [17, 500, 999] }

let page, folder

before(async () => {
  if (inBrave.skip) return
  ({ page, folder } = await driveFakeCopy(extension, 'ink-pages-search-all-', [sample(WITH_WORDS)]))
})
after(() => leave(page, folder))

/** Runs `body` in the page with the library and the stand-in at hand. */
const inPage = (body) => page.evaluate(`(async () => {
  const [library, store, fake] = await Promise.all(['library', 'store', 'destinations'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)

/** Types `text` in Search All Notes, as a person does. */
const search = (text) => page.evaluate(`(() => {
  const box = document.getElementById('search-all')
  box.value = ${JSON.stringify(text)}
  box.dispatchEvent(new Event('input'))
})()`)

const shown = () => page.evaluate(`({
  count: document.getElementById('found-count').textContent,
  note: document.getElementById('found-note').textContent,
  // The words of each row, not its innerText: a row of the library (content-visibility: auto) is empty to innerText
  // until it is first laid out.
  rows: [...document.querySelectorAll('#found-list li')].map((row) => [...row.querySelectorAll('span')].map((part) => part.textContent).join(' ')),
  lists: !document.getElementById('kept').closest('.place').hidden,
  filters: !document.getElementById('filters').hidden,
})`)

test('one search lists the lines of every kept note, names those it could not search, and opens a line at its word', inBrave, async () => {
  await page.choose(path.join(folder, 'extension', `${WITH_WORDS}.note`))
  await page.until(`document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await inPage(`
    const copy = new Blob([new Uint8Array([1, 2, 3])])
    await library.keepNote({ name: 'Garden.note', copy, hash: 'garden', words: [[], ['the decoration of the door', 'nothing here']] })
    await library.keepNote({ name: 'Blank.note', copy, hash: 'blank', words: [[], []] })
    await library.keepNote({ name: 'Torn.note', copy, hash: 'torn', words: [['a decoration'], null] })
    await fake.plan({ listed: [{ where: 'Note/Far.note', name: 'Far' }, { where: 'Note/Away.note', name: 'Away' }] })`)
  await page.reload("document.body.dataset.view === 'start' && !document.getElementById('library').hidden")
  await page.until("document.querySelector('#places [data-state=\"listed\"]') !== null")
  await search('decoration')
  await page.until("document.querySelectorAll('#found-list li').length > 0")
  const found = await shown()
  assert.equal(found.lists, false, 'the lists give way to the results')
  assert.equal(found.filters, false, 'the filters give way to the results')
  assert.ok(found.rows.some((row) => row === 'the decoration of the door Garden.note · Page 2'), found.rows.join(' | '))
  assert.ok(found.rows.some((row) => row.endsWith(`${WITH_WORDS}.note · Page 1`)), found.rows.join(' | '))
  assert.ok(found.rows.some((row) => row === 'a decoration Torn.note · Page 1'), 'a note partly read is searched where it was read')
  assert.match(found.count, /^\d+ lines in 3 notes\.$/u)
  assert.equal(await page.evaluate("[...document.querySelectorAll('#found-list button')].filter(({ tabIndex }) => tabIndex === 0).length"), 1,
    'the results are one Tab stop, as Find\'s')
  assert.match(found.note, /No recognized words in “Blank\.note”, so it was not searched\./u)
  assert.match(found.note, /The words of “Torn\.note” could not be read, so the search can miss some\./u)
  assert.match(found.note, /At least 2 notes on \S+ are not on this computer, so they were not searched: “Far” and “Away”\. Open one to search it\./u)

  await search('zzzz')
  await page.until("document.getElementById('found-count').textContent === 'No results.'")
  assert.deepEqual((await shown()).rows, [])
  await search('')
  assert.equal((await shown()).lists, true, 'an empty search shows the lists again')
  assert.equal(await page.evaluate("document.getElementById('found').hidden"), true)

  await search('decoration')
  await page.until("document.querySelectorAll('#found-list li').length > 0")
  await page.evaluate(`[...document.querySelectorAll('#found-list button')].find((one) => one.textContent.includes('${WITH_WORDS}.note')).click()`)
  await page.until(`document.body.dataset.view === 'reading' && document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await page.until("/^1 of \\d+/.test(document.getElementById('count').textContent)")
  assert.equal(await page.evaluate("document.getElementById('query').value"), 'decoration', 'Find holds the search')
  assert.equal(await page.evaluate("document.querySelector('#results [aria-current]') !== null"), true, 'its result is chosen')
  await inPage("await fake.plan({})")
})

test('the first results over 1,000 kept notes show in under 0.5 s', inBrave, async () => {
  await inPage(`
    const notes = (${syntheticNotes.toString()})(${JSON.stringify(MANY)})
    await store.transaction(['notes', 'words'], 'readwrite', async (stores) => {
      for (const [at, { id, name, pages }] of notes.entries()) {
        stores.notes.put({ id, name, size: 1, hash: id, route: 'computer', kept: at, opened: at, copy: new Blob([]) })
        stores.words.put({ id, pages })
      }
    })`)
  await page.reload("document.body.dataset.view === 'start' && document.querySelectorAll('#kept li').length > 1000")
  const took = await page.evaluate(`new Promise((resolve) => {
    const list = document.getElementById('found-list')
    const start = performance.now()
    new MutationObserver((_, watching) => {
      if (list.children.length === 0) return
      watching.disconnect()
      resolve(performance.now() - start)
    }).observe(list, { childList: true })
    const box = document.getElementById('search-all')
    box.value = '${MANY.rare}'
    box.dispatchEvent(new Event('input'))
  })`)
  const rows = await page.evaluate("[...document.querySelectorAll('#found-list .on')].map(({ textContent }) => textContent)")
  console.log(`Brave: the first results of «${MANY.rare}» over ${MANY.notes} kept notes in ${took.toFixed(0)} ms, loading included`)
  assert.deepEqual(rows.toSorted(), MANY.rareIn.map((note) => `Synthetic ${note + 1}.note · Page ${(note % MANY.pages) + 1}`).toSorted())
  if (measured) assert.ok(took < FIRST_RESULTS, `${took} ms`)
})

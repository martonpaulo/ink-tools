// The built extension in a real, headless Brave with an empty profile (#970). It runs where Brave and a
// build are: INK_PAGES_EXTENSION=<folder> node --test extension/test/browser.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
import { Reader } from '../reader.js'
import { drive } from './driver.mjs'
import { checksum, damagedPage, FNV, sample, samples, UNKNOWN_PART, WITH_WORDS, withUnknownPart } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const options = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer' }
const greys = async (png) => ({ ...pngSize(Buffer.from(png)), pixels: greyPixels(Buffer.from(png)) })
/** The most pages kept drawn at Fit Width: the one in view and its neighbours. */
const MOST_DRAWN = 5

let page, folder, reader
const text = (id) => page.evaluate(`document.getElementById('${id}').textContent`)
const focused = () => page.evaluate("document.activeElement.getAttribute('aria-label') ?? document.activeElement.id")
const opened = (name) => page.until(`document.getElementById('name').textContent === '${name}'`)

async function choose(note) {
  await page.choose(note.file)
  await opened(path.basename(note.file))
}

function save(name, bytes) {
  const file = path.join(folder, name)
  fs.writeFileSync(file, bytes)
  return { name: path.basename(name, '.note'), file }
}

before(async () => {
  if (options.skip) return
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-extension-'))
  reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
  page = await drive(extension)
})
after(async () => {
  await page?.brave.finish()
  if (folder) fs.rmSync(folder, { recursive: true })
})

test('the extension asks for its storage and the rule of Supernote Cloud\'s requests at install, and for no site', options, () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'), 'utf8'))
  assert.deepEqual(manifest.permissions, ['unlimitedStorage', 'declarativeNetRequestWithHostAccess'])
  // The cloud's sites are asked for only when the person signs in (#363, #974).
  assert.deepEqual(manifest.optional_host_permissions, ['https://*.supernote.com/*', 'https://*.amazonaws.com/*'])
  for (const key of ['optional_permissions', 'host_permissions', 'content_scripts']) {
    assert.equal(manifest[key], undefined, key)
  }
})

test('a file that is no note says so and stays on the first screen', options, async () => {
  await page.choose(save('<b>letter.note', 'not a note').file)
  await page.until("document.getElementById('start-notice').textContent")
  assert.equal(await text('start-notice'),
    '“<b>letter.note” is not a note that Ink Pages can read, so the file was not changed. Open a note made on the tablet.')
  assert.equal(await page.evaluate('document.body.dataset.view'), 'start')
})

test('a note with a part the reader does not know says why it stays read-only, and Check Note names it', options, async () => {
  await choose(save('Unknown part.note', withUnknownPart(WITH_WORDS)))
  const reason = `Page 1 has a part that Ink Pages does not know, ${UNKNOWN_PART}, so Ink Pages never writes this note. ` +
    'You can still read it and find words in it.'
  assert.equal(await text('bar-notice'), reason)
  assert.equal(await page.evaluate("document.getElementById('bar').hidden"), false)
  await page.evaluate("document.getElementById('dismiss').click()")
  await page.evaluate("document.getElementById('check').click()")
  // Check Note asks the reader which pages cannot be selected too (#459), so its sentence comes a moment later.
  const checked = `Check Note: page 1 has a part that Ink Pages does not know, ${UNKNOWN_PART}. Ink Pages never writes this note.`
  await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(checked)}`)
  await choose(sample(WITH_WORDS))
  assert.equal(await page.evaluate("document.getElementById('bar').hidden"), true)
  await page.evaluate("document.getElementById('check').click()")
  await page.until("document.getElementById('bar-notice').textContent === 'Check Note: no problem found.'")
})

test('every page of every sample note has the reader\'s pixels', options, async () => {
  for (const note of samples) {
    const { pages } = reader.open(note.bytes)
    await choose(note)
    for (const at of pages.keys()) {
      const canvas = `document.querySelectorAll('#pages .page')[${at}].querySelector('.sheet canvas')`
      await page.evaluate(`document.querySelectorAll('#list button')[${at}].click()`)
      await page.until(`${canvas}.width > 0`)
      const shown = await page.evaluate(`(() => {
        const FNV = ${JSON.stringify(FNV)}
        ${checksum}
        const canvas = ${canvas}
        const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
        return checksum(data.filter((_, at) => at % 4 === 0))
      })()`)
      assert.equal(shown, checksum((await reader.draw(at, greys)).pixels), `${note.name}, page ${at + 1}`)
    }
  }
})

test('a long note keeps only the pages near the view drawn', options, async () => {
  await choose(sample('pages54-tablet'))
  const drawn = "[...document.querySelectorAll('.sheet canvas')].filter(({ width }) => width > 0).length"
  await page.until(`${drawn} > 0`)
  for (const at of [20, 52, 0]) {
    await page.evaluate(`document.querySelectorAll('#list button')[${at}].click()`)
    await page.until(`document.querySelectorAll('.sheet canvas')[${at}].width > 0`)
    assert.ok(await page.evaluate(drawn) <= MOST_DRAWN, `page ${at + 1}`)
    const [top, start] = await page.evaluate(`['.page:nth-child(${at + 1})', '#pages']
      .map((one) => document.querySelector(one).getBoundingClientRect().top)`)
    assert.ok(Math.abs(top - start) <= 1, `page ${at + 1} starts at ${top}, the view at ${start}`)
    assert.equal(await text('place'), `Page ${at + 1} of 54 · On This Computer`)
  }
})

test('the keyboard reaches every page and every result', options, async () => {
  const note = sample(WITH_WORDS)
  const { words } = reader.open(note.bytes)
  await choose(note)
  assert.equal(await focused(), 'pages')
  const order = []
  await page.evaluate("document.getElementById('toggle').focus()")
  for (let stop = 0; stop < 19; stop += 1) {
    order.push(await focused())
    await page.press('Tab')
  }
  // Undo and Redo stay in the order of Tab while there is nothing to take back, named so (#314); Edit opens
  // the menu of the selection (#898), and Insert the list of what can be inserted (#919). The side list has its
  // choice of pages or headings before its rows (#331). The view follows the zoom (#937). The list's edge, which sets
  // its width, comes after its rows (#826). Print… follows Download a Copy (#939).
  assert.deepEqual(order, ['Page List', 'Nothing to Undo', 'Nothing to Redo', 'Zoom Out', 'Zoom', 'Zoom In', 'View', 'another', 'check', 'download', 'print', 'edit',
    'insert', 'Find in Note', 'Previous Result', 'Next Result', 'Show in List', 'Page 1', 'Page List Width'])
  assert.equal(await focused(), 'pages')
  await page.evaluate("document.querySelector('#list [tabindex=\"0\"]').focus()")
  for (let at = 1; at < words.length; at += 1) {
    await page.press('ArrowDown')
    assert.match(await focused(), new RegExp(`^Page ${at + 1}`))
    assert.match(await text('place'), new RegExp(`Page ${at + 1} of`))
  }
  await page.press('Home')
  assert.match(await focused(), /^Page 1/)

  await page.press('f', 'control')
  assert.equal(await focused(), 'Find in Note')
  const query = 'e'
  await page.type(query)
  const { length } = reader.find(query)
  assert.ok(length > 2, `${length} results`)
  await page.until(`document.getElementById('count').textContent.startsWith('1 of ${length}')`)
  for (let at = 2; at <= length; at += 1) {
    await page.press('Enter')
    assert.ok((await text('count')).startsWith(`${at} of ${length}, Page `), await text('count'))
  }
  await page.press('Enter', 'shift')
  assert.ok((await text('count')).startsWith(`${length - 1} of ${length}`))
  await page.evaluate("document.querySelector('#results [tabindex=\"0\"]').focus()")
  await page.press('Home')
  for (let at = 1; at < length; at += 1) await page.press('ArrowDown')
  assert.ok((await text('count')).startsWith(`${length} of ${length}`))
  await page.press('f', 'control')
  await page.press('Escape')
  assert.equal(await text('count'), '')
  assert.equal(await page.evaluate("document.getElementById('results').hidden"), true)
})

test('a screen reader gets every page, its words and the controls by name', options, async () => {
  const { nodes } = await page.send('Accessibility.getFullAXTree')
  const shown = nodes.filter(({ ignored }) => !ignored)
  const named = (role) => shown.filter((node) => node.role?.value === role).map((node) => node.name?.value)
  const { words } = reader.open(sample(WITH_WORDS).bytes)
  for (const at of words.keys()) {
    assert.ok(named('heading').some((name) => name.startsWith(`Page ${at + 1}`)), `heading ${at + 1}`)
    assert.ok(named('image').concat(named('img')).includes(`Page ${at + 1}`), `picture ${at + 1}`)
    for (const line of words[at]) assert.ok(named('StaticText').includes(line), line)
  }
  for (const role of ['button', 'combobox', 'searchbox']) {
    assert.ok(named(role).length > 0, role)
    for (const name of named(role)) assert.ok(name, `a ${role} with no name`)
  }
})

test('Find marks the words, and the last typed words win', options, async () => {
  const [line] = reader.open(sample(WITH_WORDS).bytes).words[0]
  const word = line.split(' ')[0]
  await page.evaluate(`(() => {
    const query = document.getElementById('query')
    for (const text of ['e', 'no such words', ${JSON.stringify(word)}]) {
      query.value = text
      query.dispatchEvent(new Event('input'))
    }
  })()`)
  const { length } = reader.find(word)
  await page.until(`document.getElementById('count').textContent.startsWith('1 of ${length}')`)
  const [place] = reader.find(word)
  const box = await page.evaluate(`(() => {
    const [mark, sheet] = ['.found.current', '.sheet'].map((one) => document.querySelector(one).getBoundingClientRect())
    return [(mark.x - sheet.x) / sheet.width, (mark.y - sheet.y) / sheet.height]
  })()`)
  const { pages } = reader.open(sample(WITH_WORDS).bytes)
  assert.ok(Math.abs(box[0] - place.box[0] / pages[0].width) < 0.01, `${box}`)
  assert.ok(Math.abs(box[1] - place.box[1] / pages[0].height) < 0.01, `${box}`)
})

test('a narrow window shows the found word, and no control leaves the window', options, async (narrow) => {
  // Whatever happens here, the next tests get their window back.
  narrow.after(() => page.resize({ width: 1200, height: 800 }))
  await page.resize({ width: 320, height: 640 })
  assert.equal(await page.evaluate("document.getElementById('toggle').getAttribute('aria-expanded')"), 'false')
  await page.press('f', 'control')
  await page.press('Enter')
  await page.until("document.querySelector('.found.current')")
  assert.ok(await page.evaluate(`(() => {
    const [mark, view] = ['.found.current', '#pages'].map((one) => document.querySelector(one).getBoundingClientRect())
    return mark.top >= view.top && mark.bottom <= view.bottom && mark.left >= view.left && mark.right <= view.right
  })()`))
  await page.evaluate("document.getElementById('count').textContent = 'No recognized words'")
  assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('header button, header input, header select')]
    .filter((one) => one.getBoundingClientRect().right > innerWidth).map(({ id }) => id)`), [])
})

test('a damaged note keeps the open one and says one sentence', options, async () => {
  const { bytes } = sample('pages54-tablet')
  await page.drop(save('half.note', bytes.slice(0, bytes.length / 2)).file)
  await page.until("document.getElementById('bar-notice').textContent")
  assert.equal(await text('bar-notice'), '“half.note” is damaged and cannot be opened. The file was not changed. Open it on the tablet to check it.')
  assert.equal(await text('name'), `${WITH_WORDS}.note`)
})

test('a damaged page says so, and the others show', options, async () => {
  const { note, at, other } = await damagedPage(reader, greys)
  await page.drop(save('one <i>bad page.note', note).file)
  await opened('one <i>bad page.note')
  await page.evaluate(`document.querySelectorAll('#list button')[${at}].click()`)
  const sheet = (index) => `document.querySelectorAll('.sheet')[${index}]`
  await page.until(`${sheet(at)}.querySelector('.notice')`)
  assert.equal(await page.evaluate(`${sheet(at)}.querySelector('.notice').textContent`),
    'This page is damaged and cannot be shown. The file was not changed. Look at it on the tablet.')
  await page.evaluate(`document.querySelectorAll('#list button')[${other}].click()`)
  await page.until(`${sheet(other)}.querySelector('canvas').width > 0`)
})

test('a note with no recognized words says so', options, async () => {
  await choose(sample('shapes-tablet'))
  await page.press('f', 'control')
  await page.type('plan')
  await page.until("document.getElementById('count').textContent === 'No recognized words'")
  assert.equal(await text('side-note'), 'This note has no recognized words, so there is nothing to find.')
  assert.match(await page.evaluate("document.querySelector('.page h2').textContent"), /No recognized words$/)
})

test('two dropped files ask for one', options, async () => {
  await page.drop(sample('blank').file, sample('content').file)
  await page.until("document.getElementById('bar-notice').textContent === 'Drop one note at a time.'")
})

test('the zoom steps to Actual Size: a page pixel for each display pixel', options, async () => {
  await page.evaluate("Object.assign(document.getElementById('zoom'), { value: '0.75' }).dispatchEvent(new Event('change'))")
  await page.evaluate("document.getElementById('larger').click()")
  await page.until("document.getElementById('zoom').value === '1'")
  assert.equal(await page.evaluate("document.querySelector('.sheet').getBoundingClientRect().width * devicePixelRatio"), 1920)
})

test('nothing left this computer', options, () => {
  assert.deepEqual(page.requests.filter((url) => !url.startsWith('chrome-extension://')), [])
})

// Draws the page's states off screen, in a headless Brave with an empty profile (#970, #971):
//   RENDER_EVIDENCE=<folder> INK_PAGES_EXTENSION=<build> node extension/test/renders.mjs [state…]
// With --store as the state: the screenshots of the store's page (#974), light, at the size it asks for.
import fs from 'node:fs'
import path from 'node:path'
import { drive } from './driver.mjs'
import os from 'node:os'
import { sample, WITH_WORDS, withUnknownPart } from './samples.mjs'

const SIZES = [
  { size: 'small', width: 320, height: 640, scale: 2 }, { size: 'medium', width: 768, height: 900 },
  { size: 'default', width: 1200, height: 800 }, { size: 'large', width: 1600, height: 1000 },
]
const STORE = { size: 'store', width: 1280, height: 800 }
const STORE_STATES = ['reading', 'results', 'library']
const drawn = "[...document.querySelectorAll('.sheet canvas')].some(({ width }) => width > 0)"
// Every small page in view is drawn; none is in view while the list is closed.
const listed = `[...document.querySelectorAll('#list canvas')].every((one) => {
  const { top, height } = one.getBoundingClientRect()
  return one.width > 0 || height === 0 || top >= innerHeight
})`

/** A note with a part the reader does not know (#891), in a folder of its own that the run removes. */
const unknownFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-renders-'))
process.on('exit', () => fs.rmSync(unknownFolder, { recursive: true, force: true }))
const UNKNOWN = path.join(unknownFolder, 'Unknown part.note')
fs.writeFileSync(UNKNOWN, withUnknownPart(WITH_WORDS))

const open = (name) => async (page) => {
  await page.choose(name === UNKNOWN ? UNKNOWN : sample(name).file)
  await page.until(`document.getElementById('name').textContent === '${path.basename(name, '.note')}.note'`)
  await page.until(`${drawn} && ${listed}`)
}
const find = (note, text) => async (page) => {
  await open(note)(page)
  await page.press('f', 'control')
  await page.type(text)
  await page.until("document.getElementById('count').textContent")
}
const fail = async (page) => {
  await page.drop(sample('blank').file, sample('content').file)
  await page.until("document.body.innerText.includes('Drop one')")
}
const STATES = {
  start: async () => {},
  'start-notice': fail,
  reading: open(WITH_WORDS),
  list: async (page) => {
    await open('pages54-tablet')(page)
    await page.evaluate("document.getElementById('side').hidden && document.getElementById('toggle').click()")
    await page.until(listed)
  },
  find: find(WITH_WORDS, 'e'),
  results: async (page) => {
    await find(WITH_WORDS, 'e')(page)
    await page.evaluate("document.getElementById('side').hidden && document.getElementById('toggle').click()")
  },
  'no-words': async (page) => {
    await find('shapes-tablet', 'plan')(page)
    await page.evaluate("document.getElementById('side').hidden && document.getElementById('toggle').click()")
  },
  'fit-page': async (page) => {
    await open(WITH_WORDS)(page)
    await page.evaluate("Object.assign(document.getElementById('zoom'), { value: 'fitPage' }).dispatchEvent(new Event('change'))")
    await page.until(drawn)
  },
  'largest': async (page) => {
    await open(WITH_WORDS)(page)
    await page.evaluate("Object.assign(document.getElementById('zoom'), { value: '4' }).dispatchEvent(new Event('change'))")
  },
  'read-only': open(UNKNOWN),
  checked: async (page) => {
    await open(WITH_WORDS)(page)
    await page.evaluate("document.getElementById('check').click()")
  },
  notice: async (page) => {
    await open(WITH_WORDS)(page)
    await fail(page)
  },
  // The first screen with kept notes (#971): each sample opened is kept, then the page opens again.
  library: async (page) => {
    for (const name of [WITH_WORDS, 'pages54-tablet']) await open(name)(page)
    await page.send('Page.reload')
    await page.until("document.documentElement?.dataset.ready === 'true' && !document.getElementById('library').hidden")
    await page.until("[...document.querySelectorAll('#kept img.cover')].every((one) => one.complete && one.naturalWidth > 0)"
      + " && ![...document.querySelectorAll('.place')].some(({ dataset }) => dataset.state === 'looking')")
  },
  // The filters (#333): a starred note, Starred chosen and a range of days open.
  'library-filters': async (page) => {
    await STATES.library(page)
    await page.evaluate("document.querySelector('#kept li .star').click()")
    await page.until("document.querySelector('#kept li .star').getAttribute('aria-pressed') === 'true'")
    await page.evaluate("document.getElementById('starred').click()")
    await page.evaluate("Object.assign(document.getElementById('date'), { value: 'range' }).dispatchEvent(new Event('change'))")
    await page.until("[...document.querySelectorAll('#kept img.cover')].every((one) => one.complete && one.naturalWidth > 0)")
  },
  remove: async (page) => {
    await STATES.library(page)
    await page.evaluate("document.querySelector('#kept li .remove').click()")
    await page.until("document.getElementById('remove').open")
  },
}

const { RENDER_EVIDENCE: folder, INK_PAGES_EXTENSION: extension } = process.env
if (!folder || !extension) throw new Error('set RENDER_EVIDENCE and INK_PAGES_EXTENSION')
const forStore = process.argv.includes('--store')
const wanted = forStore ? STORE_STATES : process.argv.slice(2)
for (const window of forStore ? [STORE] : SIZES) {
  const page = await drive(extension, window)
  try {
    for (const [state, reach] of Object.entries(STATES)) {
      if (wanted.length > 0 && !wanted.includes(state)) continue
      await page.send('Page.reload')
      await page.until("document.documentElement?.dataset.ready === 'true' && document.body.dataset.view === 'start'")
      await reach(page)
      for (const dark of forStore ? [false] : [false, true]) {
        await page.appearance(dark)
        fs.writeFileSync(path.join(folder, `extension-${state}-${dark ? 'dark' : 'light'}-${window.size}.png`), await page.shot())
      }
    }
  } finally {
    await page.brave.finish()
  }
}

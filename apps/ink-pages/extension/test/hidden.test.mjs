// A hidden page makes no drawing call, and a drawing that comes after its page left the view is dropped (#902),
// in a real, headless Brave with a throwaway profile. Nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/hidden.test.mjs
// shortcut: the hidden page is held for seconds, not the five minutes of the issue; the page holds no timer, so
// time adds nothing; upgrade with the first connection that asks for changes (#315).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { driveFakeCopy, leave } from './driver.mjs'
import { sample } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const LONG = 'pages54-tablet'
/** How long the test watches a hidden page, how long a drawing answer is held back, and how long it then has to arrive, in ms. */
const [WATCH, HELD, SETTLE] = [2000, 1500, 2500]

let page, folder

before(async () => {
  if (inBrave.skip) return
  ({ page, folder } = await driveFakeCopy(extension, 'ink-pages-hidden-', [sample(LONG)]))
})
after(() => leave(page, folder))

/** Opens the note with the page's worker calls counted in `window.calls`, and `window.held` ms added to each drawing. */
async function openCounted(hidden, held = 0) {
  await page.reload("document.body.dataset.view === 'start'")
  await page.evaluate(`(() => {
    window.calls = []
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (message, ...rest) {
      window.calls.push(message?.call)
      if (message?.call === 'drawPage' && ${held} > 0) setTimeout(() => post.call(this, message, ...rest), ${held})
      else post.call(this, message, ...rest)
    }
    if (${hidden}) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
  })()`)
  await page.choose(path.join(folder, 'extension', `${LONG}.note`))
  await page.until(`document.getElementById('name').textContent === '${LONG}.note'`)
}

const drawCalls = () => page.evaluate("window.calls.filter((call) => call === 'drawPage').length")
const pause = (ms) => page.evaluate(`new Promise((resolve) => setTimeout(resolve, ${ms}))`)

test('a hidden page makes no drawing call and draws nothing until it is shown', inBrave, async () => {
  await openCounted(true)
  await pause(WATCH)
  assert.equal(await drawCalls(), 0)
  assert.equal(await page.evaluate("[...document.querySelectorAll('#pages .sheet canvas')].filter((one) => one.width > 0).length"), 0)
  await page.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
  await page.until('window.calls.includes("drawPage")')
})

test('a drawing that answers after its page left the view is dropped', inBrave, async () => {
  await openCounted(false, HELD)
  await page.until('window.calls.includes("drawPage")')
  await page.evaluate("(() => { const view = document.getElementById('pages'); view.scrollTop = view.scrollHeight })()")
  await pause(HELD + SETTLE)
  assert.equal(await page.evaluate("document.querySelector('#pages .sheet canvas').width"), 0, 'the first page, far from the view, holds no picture')
})

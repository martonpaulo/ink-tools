// Times the send of a move to a paired tablet, step by step (#530). It runs outside the gates, by hand,
// with the tablet on the same Wi-Fi and on USB for inkctl, a test note open there:
//
//   INK_PAGES_EXTENSION=<build> node extension/test/tablet-timing.mjs <tablet address> <note under Note/Tests/> [warm] [cold]
//
// It pairs a throwaway headless Brave with the tablet's Receive code, read from the tablet's screen and
// never printed, opens the note as the library's tablet row does, and drags one stroke there and back:
// `warm` moves in one Brave (10 by default), then `cold` moves, each the first after Brave opened again
// on the same profile (10 by default). Each line is one sent edit's steps from `sync.js`, in milliseconds,
// then the width and height of the stroke's frame and the bytes of the copy the move left, as a move keeps the
// size (#1033); the note's name and its strokes are never printed. At the end it forgets the pairing on both sides,
// stops the receive and deletes the profile. Every move is undone by the next one, so the note ends as it was.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { STEPS } from '../sync.js'
import { Reader } from '../reader.js'
import { drive } from './driver.mjs'

const [host, note, warm = '10', cold = '10'] = process.argv.slice(2)
const extension = process.env.INK_PAGES_EXTENSION
if (!extension || !host || !note?.startsWith('Note/Tests/') || !note.endsWith('.note')) {
  console.error('usage: INK_PAGES_EXTENSION=<build> node extension/test/tablet-timing.mjs <tablet address> <Note/Tests/….note> [warm] [cold]')
  process.exit(2)
}
const PORT = 53318
const WAIT = 60_000
const DRAG = { x: 40, y: 0 }
const name = path.basename(note, '.note')

const inkctl = (...args) => execFileSync('inkctl', ['--json', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** A new receive window on the tablet: the earlier one stopped, Receive pressed, and its view shown. */
async function receive() {
  try { inkctl('click', 'text:Stop') } catch { /* no receive ran */ }
  inkctl('sidebar', 'press', 'Receive…')
  for (const end = Date.now() + WAIT; Date.now() < end; await pause(500)) {
    if (texts().some((text) => text.startsWith('Ready to receive'))) return
  }
  throw new Error('the tablet never got ready to receive')
}
const texts = () => JSON.parse(inkctl('snapshot')).elements.map(({ text }) => text ?? '')

/** The six-digit code the Receive view shows once the browser asked to pair. */
async function codeOnTablet() {
  for (const end = Date.now() + WAIT; Date.now() < end; await pause(500)) {
    const code = texts().join(' ').match(/type (\d{6}) there/u)?.[1]
    if (code) return code
  }
  throw new Error('the tablet never showed a pairing code')
}

const inPage = (page, body) => page.evaluate(`(async () => {
  const [library, queue, sync, paired, editing] = await Promise.all(
    ['library', 'queue', 'sync', 'paired', 'editing'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)

async function until(page, body, what) {
  const held = await inPage(page, `for (const end = Date.now() + ${WAIT}; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
      if (await (async () => { ${body} })()) return true
    }
    return false`)
  if (held) return
  // What the queue and the page held, never a word of the note.
  const state = await inPage(page, `const notes = await library.listNotes()
    return { edits: (await queue.waitingEdits()).map(({ state, reason }) => [state, reason]), stale: notes.map(({ stale }) => Boolean(stale)),
      selected: document.querySelectorAll('.chosen .box').length, moving: 'moving' in document.body.dataset, sync: document.getElementById('sync').dataset.state }`)
  throw new Error(`never: ${what}; ${JSON.stringify(state)}`)
}

/** The note's id once opened from the tablet's row, as a person opens it. */
async function openFromTablet(page) {
  await page.until("document.querySelector('#places .place[data-route=\"tablet\"] .kept-note')")
  const found = await page.evaluate(`(() => {
    const row = [...document.querySelectorAll('#places .place[data-route="tablet"] .kept-note')].find(({ textContent }) => textContent === ${JSON.stringify(name)})
    row?.click()
    return Boolean(row)
  })()`)
  if (!found) throw new Error('the tablet did not list the note')
  return opened(page)
}

/** The note's id once opened from the library, where an earlier Brave kept it. */
async function openKept(page) {
  await page.until(`[...document.querySelectorAll('#kept .kept-note')].some(({ textContent }) => textContent.includes(${JSON.stringify(name)}))`)
  await page.evaluate(`[...document.querySelectorAll('#kept .kept-note')].find(({ textContent }) => textContent.includes(${JSON.stringify(name)})).click()`)
  return opened(page)
}

async function opened(page) {
  await page.until(`document.getElementById('name').textContent === ${JSON.stringify(`${name}.note`)}
    && [...document.querySelectorAll('.sheet > canvas')].some(({ width }) => width > 0)`)
  return inPage(page, `return (await library.listNotes()).find((one) => one.name === ${JSON.stringify(`${name}.note`)} && one.route === 'tablet').id`)
}

/** The note's kept copy: as a data address, as an array of its bytes passes Brave's limit of one answer. */
async function copyOf(page, id) {
  const address = await inPage(page, `const { copy } = await library.noteOf(${JSON.stringify(id)})
    return new Promise((resolve, reject) => { const file = new FileReader(); file.onload = () => resolve(file.result); file.onerror = () => reject(file.error); file.readAsDataURL(copy) })`)
  return new Uint8Array(Buffer.from(address.slice(address.indexOf(',') + 1), 'base64'))
}

const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))

/** The number of the stroke with the most points on page 1, which every move drags. */
function longestStroke(bytes) {
  reader.open(bytes)
  const strokes = reader.elements(0).filter(({ kind }) => kind === 'stroke')
  if (strokes.length < 500) throw new Error(`page 1 has ${strokes.length} strokes, not 500 or more`)
  return strokes.map(({ number }) => ({ number, length: reader.outlines(0, [number])[0].points.length }))
    .toSorted((one, other) => other.length - one.length)[0].number
}

/** The point of the view on the middle of stroke `number` of page 1 as the open copy has it, scrolled into view. */
async function strokePoint(page, id, number) {
  reader.open(await copyOf(page, id))
  const [{ points }] = reader.outlines(0, [number])
  const [x, y] = points[Math.floor(points.length / 2)]
  return page.evaluate(`(() => {
    const sheet = document.querySelectorAll('.sheet')[0]
    const [width, height] = ['--width', '--height'].map((name) => Number(sheet.parentElement.style.getPropertyValue(name)))
    const at = () => { const box = sheet.getBoundingClientRect(); return { x: box.left + ${x} * box.width / width, y: box.top + ${y} * box.height / height } }
    const pages = document.getElementById('pages')
    pages.scrollBy({ top: at().y - pages.getBoundingClientRect().top - pages.clientHeight / 2, behavior: 'instant' })
    return at()
  })()`)
}

const sentCount = (page, id) => inPage(page, `return (await sync.syncOf(${JSON.stringify(id)})).events.filter(({ kind }) => kind === 'sent').length`)

/** One drag of `by` from `from`, then its sent event's steps once the page shows the copy it left. */
async function move(page, id, from, by) {
  const before = await sentCount(page, id)
  const through = Array.from({ length: 6 }, (_, at) => ({ x: from.x + by.x * (at + 1) / 6, y: from.y + by.y * (at + 1) / 6 }))
  await page.mouse(from, { through })
  await until(page, `const note = (await library.listNotes()).find((one) => one.id === ${JSON.stringify(id)})
    const { events } = await sync.syncOf(${JSON.stringify(id)})
    if (events.some(({ kind }) => kind !== 'sent')) throw new Error('an edit was not sent: ' + events.map(({ kind, reason }) => kind + ' ' + reason).join(', '))
    return events.filter(({ kind }) => kind === 'sent').length > ${before} && (await queue.waitingEdits()).length === 0
      && !note.stale && document.getElementById('pages').dataset.copy === note.hash`, 'the move sent and read again')
  return inPage(page, `return (await sync.syncOf(${JSON.stringify(id)})).events.find(({ kind }) => kind === 'sent').steps`)
}

/** The width and height of stroke `number`'s frame on the kept copy, and the copy's bytes. */
async function sizes(page, id, number) {
  const bytes = await copyOf(page, id)
  reader.open(bytes)
  const [{ frame }] = reader.outlines(0, [number])
  return [frame.right - frame.left, frame.bottom - frame.top, bytes.length]
}

const line = (kind, at, steps, sizes) => console.log([kind, at, ...STEPS.map((step) => steps?.[step] ?? '-'), ...sizes].join('\t'))

let page = null
let profile = null
try {
  await receive()
  page = await drive(extension, { width: 1200, height: 900 })
  profile = page.brave.profile
  await inPage(page, `await editing.turnOnEditing(); await paired.startTabletPairing(${JSON.stringify(host)}, ${PORT})`)
  const code = await codeOnTablet()
  await inPage(page, `await paired.finishTabletPairing(${JSON.stringify(code)})`)
  await page.reload("document.documentElement.dataset.ready === 'true'")
  const id = await openFromTablet(page)
  const number = longestStroke(await copyOf(page, id))
  console.log(['kind', 'move', ...STEPS, 'width', 'height', 'bytes'].join('\t'))
  line('before', 0, null, await sizes(page, id, number))
  // Each move goes there and the next one back, from the stroke's place on the copy the last one left.
  let there = false
  const moveOnce = async (kind, at, opened) => {
    const steps = await move(page, opened, await strokePoint(page, opened, number), there ? { x: -DRAG.x, y: -DRAG.y } : DRAG)
    line(kind, at, steps, await sizes(page, opened, number))
    there = !there
  }
  for (let at = 1; at <= Number(warm); at += 1) {
    await moveOnce('warm', at, id)
    // A person looks at the page before the next move.
    await pause(1000)
  }
  for (let at = 1; at <= Number(cold); at += 1) {
    await page.brave.quit()
    await receive()
    page = await drive(extension, { width: 1200, height: 900, profile })
    await moveOnce('cold', at, await openKept(page))
  }
  if (there) console.error('an odd number of moves: the stroke stays moved by', DRAG)
} finally {
  // The tablet keeps no pairing of a profile that is deleted now.
  if (page) await inPage(page, 'await paired.forgetTablet()').catch((error) => console.error('the pairing was not forgotten:', error.message))
  await page?.brave.quit()
  // Brave's last writes can still land as it ends: a run that failed here left its profile behind.
  if (profile) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
  try { inkctl('click', 'text:Stop') } catch { /* no receive ran */ }
}

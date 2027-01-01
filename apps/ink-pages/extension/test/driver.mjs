// Drives the built extension in a throwaway headless Brave with a new empty profile, through the
// launcher of the trial. No window opens.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openBrave } from '../../../../trials/brave-extension/open.mjs'

const MODIFIER = { alt: 1, control: 2, meta: 4, shift: 8 }
const KEY_CODE = { Enter: 13, Escape: 27, Tab: 9, Home: 36, End: 35, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, PageDown: 34, ContextMenu: 93, F10: 121 }
const WAIT = 20_000
const LOOK_AGAIN = 20

/** What Brave answers for a question whose page went away before its answer. */
const OPENED_AGAIN = /context was destroyed|Cannot find context|navigated or closed/

/**
 * Takes away where each kept note was read last (#515), once the open one's page and zoom are kept: they are written
 * 350 ms after they rest.
 */
const FORGET_PLACES = `(async () => {
  if (document.body.dataset.view === 'reading') await new Promise((done) => setTimeout(done, 400))
  const { answer, transaction } = await import('./store.js')
  await transaction(['notes'], 'readwrite', async ({ notes }) => {
    for (const { place, ...note } of await answer(notes.getAll())) if (place) await answer(notes.put(note))
  })
})()`

/**
 * Opens the page as the toolbar button does. `width` and `height` are the view's, in CSS pixels; `profile`
 * is one an earlier Brave left with `quit()`, else a new one. `address` opens the page by that address, for the
 * plain shell, which has no extension; `args` are more of Brave's arguments, and
 * `software` asks for software drawing, for pictures compared with CI's.
 */
export async function drive(extension, { width = 1200, height = 800, scale = 1, dark = false, profile = null, address = null, args = [], software = false } = {}) {
  const brave = await openBrave({ extension, headless: true, software, args, profile })
  try {
    if (address) {
      // The plain shell (#997): the page by an address, with no extension and no toolbar button.
      await brave.send('Target.createTarget', { url: address })
    } else {
      const worker = await target(brave, ({ type, url }) => type === 'service_worker' && url === `chrome-extension://${unpackedId(extension)}/background.js`)
      const inWorker = await session(brave, worker.targetId)
      await inWorker.until('globalThis.chrome?.action?.onClicked.hasListeners()')
      await inWorker.evaluate('chrome.action.onClicked.dispatch({})')
    }
    const { targetId, url } = await target(brave, ({ type, url }) => type === 'page' && url.endsWith('/page.html'))
    const page = await session(brave, targetId)
    const requests = []
    brave.listen(({ method, params, sessionId }) => {
      if (method === 'Network.requestWillBeSent' && sessionId === page.id) requests.push(params.request.url)
    })
    await page.send('Network.enable')
    await page.send('Page.enable')
    // Headless Brave on macOS draws no frame of a tab that is not in front, so no picture loads lazily.
    await page.send('Page.bringToFront')
    // Nor does it give that page the keyboard, so typed text would go nowhere.
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    const resize = async (to) => {
      await page.send('Emulation.setDeviceMetricsOverride', {
        width: to.width, height: to.height, deviceScaleFactor: to.scale ?? scale, mobile: false,
      })
      // Until the page has laid itself out at the new size, and its observers have run.
      await page.until(`innerWidth === ${to.width} && innerHeight === ${to.height}`)
      await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))')
    }
    const appearance = (isDark) => page.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: isDark ? 'dark' : 'light' }],
    })
    await resize({ width, height })
    await appearance(dark)
    // The start of an earlier profile is what its test looks at: a second load would hide what the first said.
    if (profile) await page.until("document.documentElement?.dataset.ready === 'true'")
    else await page.reload()
    return {
      ...page, brave, url, requests, resize, appearance,
      /** Picks `file` as the file dialog does. It opens at its first page, whatever an earlier test read, unless `reopen`. */
      choose: async (file, input = 'file', { reopen = false } = {}) => {
        if (!reopen && input === 'file') await page.evaluate(FORGET_PLACES)
        const { result } = await page.send('Runtime.evaluate', { expression: `document.getElementById('${input}')` })
        await page.send('DOM.setFileInputFiles', { files: [file], objectId: result.objectId })
      },
      drop: async (...files) => {
        const data = { items: [], files, dragOperationsMask: 1 }
        for (const type of ['dragEnter', 'dragOver', 'drop']) {
          await page.send('Input.dispatchDragEvent', { type, x: width / 2, y: height / 2, data })
        }
      },
      type: (text) => page.send('Input.insertText', { text }),
      press: async (key, ...held) => {
        const modifiers = held.reduce((sum, name) => sum + MODIFIER[name], 0)
        const code = KEY_CODE[key] ?? key.toUpperCase().charCodeAt(0)
        const text = key === 'Enter' ? { text: '\r' } : {}
        await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, modifiers, ...text })
        await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, modifiers })
      },
      /** A press of a mouse button at `x`, `y` of the view, a move to each point of `through`, and the release, unless `hold`.
       * `shift: true` holds Shift from the press; `shift: 'moves'` presses it after the press, as a drag with Shift (#1012).
       * `alt: true` holds Alt from the press, as a drag that does not snap (#336). */
      mouse: async ({ x, y }, { through = [], button = 'left', hold = false, shift = false, alt = false } = {}) => {
        const held = alt ? MODIFIER.alt : 0
        const modifiers = (shift === true ? MODIFIER.shift : 0) + held
        const moving = (shift ? MODIFIER.shift : 0) + held
        const buttons = button === 'left' ? 1 : 2
        await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons, clickCount: 1, modifiers })
        for (const point of through) {
          await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button, buttons, modifiers: moving })
        }
        const last = through.at(-1) ?? { x, y }
        if (!hold) await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...last, button, buttons: 0, clickCount: 1, modifiers: moving })
        return async () => page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...last, button, buttons: 0, clickCount: 1, modifiers: moving })
      },
      shot: async () => Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'),
    }
  } catch (error) {
    await brave.finish()
    throw error
  }
}

/**
 * Drives a copy of the build in a new folder named from `prefix`, with test/fake-destination.js in place of
 * destinations.js, so nothing connects anywhere, and each sample of `notes` beside it as `<name>.note`:
 * `{ folder, copy, page }`. `leave` closes its Brave and removes the folder.
 */
export async function driveFakeCopy(extension, prefix, notes = []) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  const copy = path.join(folder, 'extension')
  fs.cpSync(extension, copy, { recursive: true })
  fs.copyFileSync(path.join(import.meta.dirname, 'fake-destination.js'), path.join(copy, 'destinations.js'))
  for (const { name, file } of notes) fs.copyFileSync(file, path.join(copy, `${name}.note`))
  return { folder, copy, page: await drive(copy) }
}

/** Opens note `name` of a copy that `driveFakeCopy` made in `folder`, from the first screen, and waits until it shows. */
export async function openCopied(page, folder, name) {
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(path.join(folder, 'extension', `${name}.note`))
  await page.until(`document.getElementById('name').textContent === '${name}.note'`)
}

/**
 * The script that `until` runs in the page: true once `condition` holds within `ms`, else false. The condition
 * may `await`; a Promise itself is refused, as it is always true and would wait for nothing.
 */
export function waiting(condition, ms) {
  // By the page's own running time: the renders set its clock to a fixed day, where `end` never came (#867).
  return `(async () => {
    const last = performance.now() + ${ms}
    for (; performance.now() < last; await new Promise((r) => setTimeout(r, ${LOOK_AGAIN}))) {
      const held = (${condition})
      if (typeof held?.then === 'function') throw new TypeError('a condition to wait on is a Promise, which is always true: await it')
      if (held) return true
    }
    return false
  })()`
}

export async function leave(page, folder) {
  await page?.brave.finish()
  if (folder) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}

/**
 * The id Brave and Chromium give an unpacked extension: the first 128 bits of the SHA-256 of its real path, each hex
 * digit written as a letter from a to p. Chromium's own component extensions also have a `background.js` worker.
 */
export function unpackedId(extension) {
  const hex = crypto.createHash('sha256').update(fs.realpathSync(extension)).digest('hex').slice(0, 32)
  return [...hex].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join('')
}

async function target(brave, wanted) {
  for (const end = Date.now() + WAIT; Date.now() < end; await new Promise((resolve) => setImmediate(resolve))) {
    const { targetInfos } = await brave.send('Target.getTargets')
    const found = targetInfos.find(wanted)
    if (found) return found
  }
  throw new Error('Brave did not open the extension')
}

async function session(brave, targetId) {
  const { sessionId } = await brave.send('Target.attachToTarget', { targetId, flatten: true })
  const send = (method, params) => brave.send(method, params, sessionId)
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  /** Waits in the page until `condition` holds, and names it when it never does; a page that opens again meanwhile is asked again. */
  const until = async (condition) => {
    const end = Date.now() + WAIT
    const wait = () => evaluate(waiting(condition, end - Date.now()))
    const again = (error) => {
      if (!OPENED_AGAIN.test(error.message) || Date.now() >= end) throw error
      return wait().catch(again)
    }
    const held = await wait().catch(again)
    if (!held) throw new Error(`never became true: ${condition}; the page says: ${await evaluate('globalThis.document?.body.innerText')}`)
  }
  /** Opens the page again and waits until the new one, never the old, is ready and `condition` holds. */
  const reload = async (condition = 'true') => {
    const old = await evaluate('performance.timeOrigin')
    await send('Page.reload')
    await until(`performance.timeOrigin !== ${old} && document.documentElement?.dataset.ready === 'true' && (${condition})`)
  }
  return { id: sessionId, send, evaluate, until, reload }
}

/** Opens the page of `page` once more, in a second tab of the same Brave, with what the first one keeps. */
export async function secondTab(page) {
  const { targetId } = await page.brave.send('Target.createTarget', { url: page.url })
  const second = await session(page.brave, targetId)
  await second.send('Page.enable')
  await second.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await second.until("document.documentElement?.dataset.ready === 'true'")
  return { ...second, close: () => page.brave.send('Target.closeTarget', { targetId }) }
}

/** Keeps every link `page` clicks, with its file's bytes, instead of downloading it; `downloadsOf` gives them. */
export const catchDownloads = (page) => page.evaluate(`(() => {
  globalThis.downloads = []
  HTMLAnchorElement.prototype.click = function () {
    const { href, download } = this
    globalThis.downloads.push(fetch(href).then((answer) => answer.arrayBuffer()).then((bytes) => ({ download, bytes: [...new Uint8Array(bytes)] })))
  }
})()`)
export const downloadsOf = (page) => page.evaluate('Promise.all(globalThis.downloads)')

/** Lets the note's worker draw `count` pages for the paper (#939) and holds each later one until `globalThis.letGo()`. */
export const holdPrinting = (page, count) => page.evaluate(`(() => {
  const [real, held] = [Worker.prototype.postMessage, []]
  let drawn = 0
  Worker.prototype.postMessage = function (message, ...rest) {
    if (message?.call === 'printPage' && (drawn += 1) > ${count}) return held.push(() => real.call(this, message, ...rest))
    return real.call(this, message, ...rest)
  }
  globalThis.letGo = () => {
    Worker.prototype.postMessage = real
    for (const send of held) send()
  }
})()`)

/**
 * Clears what `page`'s extension keeps, as a fresh profile has it. Its background worker is stopped first: one
 * that is reading a kept note's copy when that copy is deleted waits for good, and every later send waits for it.
 */
export async function clearData(page, storageTypes = 'indexeddb,local_storage') {
  await stopWorkers(page)
  await page.send('Storage.clearDataForOrigin', { origin: `chrome-extension://${new URL(page.url).host}`, storageTypes })
}

/**
 * A fresh profile's data, and the note of `file` opened from the stand-in of test/fake-destination.js, which holds its
 * bytes, as a note opened from the tablet at `where`: editing on unless `editing` is false, and `route` in place of the
 * stand-in's, where `computer` leaves it a note of this computer. Resolves its kept id (#341, #340).
 */
export async function openOnStandIn(page, file, { where, editing = true, route = 'fake' }) {
  const name = path.basename(file)
  await clearData(page)
  await page.reload("document.body.dataset.view === 'start'")
  await page.choose(file)
  await page.until(`document.getElementById('name').textContent === ${JSON.stringify(name)} && Boolean(localStorage.lastNote)`)
  const id = await page.evaluate(`(async () => {
    const [library, store, fake] = await Promise.all(['library', 'store', 'destinations'].map((one) => import(\`./\${one}.js\`)))
    ${editing ? "await (await import('./editing.js')).turnOnEditing()" : ''}
    const { id } = JSON.parse(localStorage.lastNote)
    const kept = await library.noteOf(id)
    ${route === 'computer' ? '' : `await store.transaction(['notes'], 'readwrite', ({ notes }) => store.answer(notes.put({ ...kept, route: '${route}', where: ${JSON.stringify(where)} })))`}
    await fake.hold(new Uint8Array(await kept.copy.arrayBuffer()))
    return id
  })()`)
  await page.reload(`document.getElementById('name').textContent === ${JSON.stringify(name)}`)
  await page.until("[...document.querySelectorAll('.sheet canvas')].some(({ width }) => width > 0)")
  // The sheets are drawn before the note is kept: until it has its id, the page reads it as waiting (#341).
  await page.until("Boolean(document.getElementById('pages').dataset.copy)")
  return id
}

/**
 * Stops the extension's background worker, and resolves once it stopped: Brave can answer the command before that.
 * Brave may be replacing the worker by a second version of it, soon after it starts. That one is let take over
 * first: else it starts while the data is cleared, or is stopped halfway and answers no message again.
 */
async function stopWorkers(page) {
  const versions = new Map()
  page.brave.listen(({ method, params, sessionId }) => {
    if (method !== 'ServiceWorker.workerVersionUpdated' || sessionId !== page.id) return
    for (const { versionId, runningStatus, status } of params.versions) versions.set(versionId, { runningStatus, status })
  })
  const all = (holds) => versions.size > 0 && [...versions.values()].every((version) => version.status === 'redundant' || holds(version))
  await page.send('ServiceWorker.enable')
  try {
    for (const end = Date.now() + WAIT; !all(({ runningStatus, status }) => status === 'activated' && runningStatus === 'stopped');) {
      if (Date.now() >= end) throw new Error(`the background worker did not stop: ${JSON.stringify([...versions])}`)
      if (all(({ runningStatus, status }) => status === 'activated' && ['running', 'stopped'].includes(runningStatus))) {
        await page.send('ServiceWorker.stopAllWorkers')
      }
      await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN))
    }
  } finally {
    await page.send('ServiceWorker.disable')
  }
}

/** What `page` and its extension are doing, for the message of a wait that failed: the notes are synthetic. */
export async function stateOf(page) {
  const { targetInfos } = await page.brave.send('Target.getTargets')
  const shown = await page.evaluate(`(async () => {
    const edits = await (await import('./queue.js')).waitingEdits()
    return {
      view: document.body.dataset.view, note: document.getElementById('name').textContent,
      bar: document.getElementById('bar-notice').textContent, said: document.getElementById('selection-said').textContent,
      selected: document.querySelectorAll('.chosen .box').length, focus: document.activeElement?.id,
      dialogs: [...document.querySelectorAll('dialog[open]')].map(({ id }) => id),
      edits: edits.map(({ state, reason }) => ({ state, reason })), loaded: Math.round(performance.now()),
    }
  })()`)
  return JSON.stringify({ ...shown, worker: targetInfos.some(({ type }) => type === 'service_worker') })
}

// Drives the built extension in a throwaway headless Brave with a new empty profile, through the
// launcher of the trial. No window opens.
import { openBrave } from '../../../../trials/brave-extension/open.mjs'

const MODIFIER = { alt: 1, control: 2, meta: 4, shift: 8 }
const KEY_CODE = { Enter: 13, Escape: 27, Tab: 9, Home: 36, End: 35, ArrowUp: 38, ArrowDown: 40, PageDown: 34 }
const WAIT = 20_000
const LOOK_AGAIN = 20

/** What Brave answers for a question whose page went away before its answer. */
const OPENED_AGAIN = /context was destroyed|Cannot find context|navigated or closed/

/**
 * Opens the page as the toolbar button does. `width` and `height` are the view's, in CSS pixels; `profile`
 * is one an earlier Brave left with `quit()`, else a new one.
 */
export async function drive(extension, { width = 1200, height = 800, scale = 1, dark = false, profile = null } = {}) {
  // Brave refuses to start as root with its sandbox: only so in a throwaway image, such as CI's (#885).
  const root = process.getuid?.() === 0 ? ['--no-sandbox'] : []
  const brave = await openBrave({ extension, args: ['--headless=new', ...root], profile })
  try {
    const worker = await target(brave, ({ type, url }) => type === 'service_worker' && url.endsWith('/background.js'))
    const inWorker = await session(brave, worker.targetId)
    await inWorker.until('globalThis.chrome?.action?.onClicked.hasListeners()')
    await inWorker.evaluate('chrome.action.onClicked.dispatch({})')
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
      choose: async (file) => {
        const { result } = await page.send('Runtime.evaluate', { expression: "document.getElementById('file')" })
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
      shot: async () => Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'),
    }
  } catch (error) {
    await brave.finish()
    throw error
  }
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
    // By the page's own running time: the renders set its clock to a fixed day, where `end` never came (#867).
    const wait = () => evaluate(`(async () => {
      const last = performance.now() + ${end - Date.now()}
      for (; performance.now() < last; await new Promise((r) => setTimeout(r, ${LOOK_AGAIN}))) {
        if (${condition}) return true
      }
      return false
    })()`)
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

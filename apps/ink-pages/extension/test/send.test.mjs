// Send a whole note to a connection (#504), in a real, headless Brave with a throwaway profile: the folder the
// person chooses, a name taken there that is never replaced without asking, Keep Both and Replace, the same note
// that is not sent twice, and a transfer that stops and leaves nothing there. Nothing connects anywhere: the
// connection is the stand-in of test/fake-destination.js, which saves whole notes as the tablet does.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/send.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { driveFakeCopy, leave } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const inBrave = { skip: (!extension && 'no build: make extension') || (!braveIsHere && 'no Brave on this computer'), timeout: 120_000 }
const FOLDER = 'Note/'
const LISTED = [{ where: 'Note/Far.note', name: 'Far' }, { where: 'Note/Work/Plan.note', name: 'Plan' }]
/** The kept note's bytes, and those of another note of the same name on the far side. */
const [MINE, THEIRS] = [[1, 2, 3], [9, 9]]

let page, folder

before(async () => {
  if (inBrave.skip) return
  ({ page, folder } = await driveFakeCopy(extension, 'ink-pages-send-'))
})
after(() => leave(page, folder))

const inPage = (body) => page.evaluate(`(async () => {
  const [library, fake] = await Promise.all(['library', 'destinations'].map((name) => import(\`./\${name}.js\`)))
  ${body}
})()`)

/**
 * Lists the far side, with `plan`, and shows the library with the kept note «Garden.note». The note a test before
 * read is forgotten first: else the page opens it again over the library (#867), sooner or later than the test's
 * first press as the computer is fast or slow, and a send's sentence then goes under that note's pages.
 */
async function ready(plan) {
  await inPage(`
    localStorage.removeItem('lastNote')
    await fake.plan(${JSON.stringify({ listed: LISTED, folder: FOLDER, heldAt: 'Note/Far.note', ...plan })})
    if ((await library.listNotes()).length === 0) {
      await library.keepNote({ name: 'Garden.note', copy: new Blob([new Uint8Array(${JSON.stringify(MINE)})]), hash: await (async () => {
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(${JSON.stringify(MINE)})))
        return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
      })(), words: [[]] })
    }`)
  await page.reload("document.body.dataset.view === 'start' && document.querySelector('#kept li .send') !== null")
}

/** Presses the row's Send, picks `chosen` as the folder, and presses the dialog's `button`. */
async function send(chosen, button = 'send-go') {
  await page.evaluate("document.querySelector('#kept li .send').click()")
  await page.until("document.getElementById('send').open")
  if (chosen !== null) await page.evaluate(`document.getElementById('send-folder').value = ${JSON.stringify(chosen)}`)
  await page.evaluate(`document.getElementById('${button}').click()`)
}

/** The sentence a send ends with, past its «Sending…», or the dialog it asks again with. */
const message = () => page.until("/^(?!Sending )./u.test(document.getElementById('start-notice').textContent) || document.getElementById('send').open")
  .then(() => page.evaluate("document.getElementById('start-notice').textContent"))
const placed = (where) => inPage(`return (await fake.placed(${JSON.stringify(where)})) ?? null`)

test('Send puts the note in the folder chosen, and offers only the folders of the list', inBrave, async () => {
  await ready({})
  const label = await page.evaluate("document.querySelector('#kept li .send').getAttribute('aria-label')")
  assert.match(label, /^Send “Garden\.note” to .+…$/u)
  assert.doesNotMatch(label, / to \p{Lu}/u, 'the place is named mid-sentence, in lower case')
  await page.evaluate("document.querySelector('#kept li .send').click()")
  await page.until("document.getElementById('send').open")
  const folders = await page.evaluate("[...document.getElementById('send-folder').options].map(({ value, textContent }) => [value, textContent])")
  assert.deepEqual(folders, [['', 'Note'], ['Work', 'Work']])
  await page.evaluate("document.getElementById('send-folder').value = 'Work'")
  await page.evaluate("document.getElementById('send-go').click()")
  assert.match(await message(), /^“Garden\.note” is now in the Note\/Work folder on /u)
  assert.deepEqual(await placed('Note/Work/Garden.note'), MINE)
})

test('the same note there is not sent again', inBrave, async () => {
  await ready({})
  await send('Work')
  assert.match(await message(), /is already in the Note\/Work folder on .+, the same note, so nothing was sent\.$/u)
})

test('a note of the same name with other contents is never replaced without asking: Keep Both keeps both', inBrave, async () => {
  await ready({ heldAt: 'Note/Garden.note' })
  await inPage(`await fake.hold(${JSON.stringify(THEIRS)})`)
  await send('')
  await page.until("document.getElementById('send').open && !document.getElementById('send-replace').hidden")
  assert.equal(await page.evaluate("document.getElementById('send-title').textContent"), 'A note named “Garden.note” is already in the Note folder')
  assert.match(await page.evaluate("document.getElementById('send-detail').textContent"), /Keep Both sends this note as “Garden 2\.note”/u)
  assert.deepEqual(await inPage('return fake.held()'), THEIRS, 'nothing was replaced while it asks')
  await page.evaluate("document.getElementById('send-go').click()")
  assert.match(await message(), /^“Garden 2\.note” is now in the Note folder on /u)
  assert.deepEqual(await placed('Note/Garden 2.note'), MINE)
  assert.deepEqual(await inPage('return fake.held()'), THEIRS, 'the note there stays')
})

test('Replace puts the note in place of the one there, and Cancel sends nothing', inBrave, async () => {
  await ready({ heldAt: 'Note/Garden.note' })
  await inPage(`await fake.hold(${JSON.stringify(THEIRS)})`)
  await send('')
  await page.until("document.getElementById('send').open && !document.getElementById('send-replace').hidden")
  await page.evaluate("document.querySelector('#send button[value=cancel]').click()")
  assert.deepEqual(await inPage('return fake.held()'), THEIRS)
  await send('')
  await page.until("document.getElementById('send').open && !document.getElementById('send-replace').hidden")
  await page.evaluate("document.getElementById('send-replace').click()")
  assert.match(await message(), /^“Garden\.note” is now in the Note folder on /u)
  assert.deepEqual(await inPage('return fake.held()'), MINE)
})

test('a close left over from the ask before never sends the note twice', inBrave, async () => {
  await ready({ heldAt: 'Note/Garden.note' })
  await inPage(`await fake.hold(${JSON.stringify(THEIRS)})`)
  await send('')
  await page.until("document.getElementById('send').open && !document.getElementById('send-replace').hidden")
  // Cancel, then a new ask sent at once: the close of Cancel is still queued when the second one closes.
  await page.evaluate(`(() => {
    document.querySelector('#send button[value=cancel]').click()
    document.querySelector('#kept li .send').click()
    document.getElementById('send-go').click()
  })()`)
  await page.until("document.getElementById('send').open && !document.getElementById('send-replace').hidden")
  await page.evaluate('new Promise((resolve) => setTimeout(resolve, 300))')
  assert.doesNotMatch(await page.evaluate("document.getElementById('start-notice').textContent"), /still being sent/u)
  await page.evaluate("document.querySelector('#send button[value=cancel]').click()")
})

test('a transfer that stops leaves no note there, and says so', inBrave, async () => {
  await ready({ stageFails: true })
  await send('')
  assert.match(await message(), /^“Garden\.note” was not sent to .+, and nothing was left there\. Try again\.$/u)
  assert.equal(await placed('Note/Garden.note'), null)
  await inPage('await fake.plan({})')
})

test('Get opens a listed note and keeps where it came from, so its edits go back there', inBrave, async () => {
  await ready({})
  await inPage(`await fake.hold(${JSON.stringify([...sample(WITH_WORDS).bytes])})`)
  await page.evaluate("[...document.querySelectorAll('#places .kept-note')].find(({ textContent }) => textContent === 'Far').click()")
  await page.until("document.body.dataset.view === 'reading' && document.getElementById('name').textContent === 'Far.note'")
  const kept = await inPage("return (await library.listNotes()).filter(({ name }) => name === 'Far.note').map(({ route, where }) => ({ route, where }))")
  assert.deepEqual(kept, [{ route: 'fake', where: 'Note/Far.note' }])
})

test('Keep Both asked again counts from the note\'s own name, past the names already tried', inBrave, async () => {
  await ready({ heldAt: 'Note/Garden.note' })
  await inPage(`await fake.hold(${JSON.stringify(THEIRS)}); await fake.place('Note/Garden 2.note', ${JSON.stringify(THEIRS)})`)
  await send('')
  await page.until("document.getElementById('send').open && !document.getElementById('send-replace').hidden")
  await page.evaluate("document.getElementById('send-go').click()")
  await page.until("document.getElementById('send').open && document.getElementById('send-title').textContent.includes('Garden 2.note')")
  assert.match(await page.evaluate("document.getElementById('send-detail').textContent"), /Keep Both sends this note as “Garden 3\.note”/u)
  await page.evaluate("document.getElementById('send-go').click()")
  assert.match(await message(), /^“Garden 3\.note” is now in the Note folder on /u)
  assert.deepEqual(await placed('Note/Garden 3.note'), MINE)
  assert.deepEqual(await placed('Note/Garden 2.note'), THEIRS)
})

test('the Send button keeps the focus after a send, when the list is asked again', inBrave, async () => {
  await ready({})
  const before = await inPage('return fake.lists()')
  await page.evaluate("document.querySelector('#kept li .send').focus()")
  await send('')
  assert.match(await message(), /^“Garden\.note” is now in the Note folder on /u)
  // The page marks when the far side gave its list again, after the send, as `lookIn` asks.
  await inPage(`globalThis.relisted = false
    void (async () => {
      while (await fake.lists() <= ${before}) await new Promise((resolve) => setTimeout(resolve))
      globalThis.relisted = true
    })()`)
  await page.until("globalThis.relisted === true")
  await page.until("document.querySelector('#places [data-state=\"listed\"]') !== null")
  assert.equal(await page.evaluate("document.activeElement?.classList.contains('send') ?? false"), true, 'the focus stays on Send')
})

test('a send that runs says so, and a second send of that note waits for it', inBrave, async () => {
  await ready({ stageHangs: true })
  await send('')
  await page.until("document.getElementById('start-notice').textContent.startsWith('Sending')")
  assert.match(await page.evaluate("document.getElementById('start-notice').textContent"), /^Sending “Garden\.note” to .+…$/u)
  await page.evaluate("document.querySelector('#kept li .send').click()")
  assert.equal(await page.evaluate("document.getElementById('send').open"), false, 'no second dialog')
  assert.match(await page.evaluate("document.getElementById('start-notice').textContent"), /is still being sent to .+\. Wait for it to end\.$/u)
  await inPage('await fake.plan({})')
})

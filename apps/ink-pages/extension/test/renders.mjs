// Draws the page's states off screen, in a headless Brave with an empty profile (#970, #971):
//   RENDER_EVIDENCE=<folder> INK_PAGES_EXTENSION=<build> node extension/test/renders.mjs [state…] [--since <rev>] [--check | --approve]
// --since draws only the screens the files changed since that Git revision can change, and says which and why.
// --check also measures each screen drawn at every width, and compares the main ones with their approved
// pictures; --approve writes those pictures instead (#885). Both need the Brave of approved/approved.json.
// With --store as the state: the screenshots of the store's page (#974), light, at the size it asks for.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { greyPixels, pngSize } from '../../scripts/lib/png.mjs'
import { COPY } from '../copy.js'
import { Reader } from '../reader.js'
import { catchDownloads, clearData, drive, holdPrinting } from './driver.mjs'
import { EMAIL, FakeCloud, PASSWORD, toStandIn } from './fake-cloud.mjs'
import { png } from './pictures.mjs'
import { damagedPage, sample, WITH_WORDS, withUnknownModel, withUnknownPart, withUnreadablePages } from './samples.mjs'
import { affected, APPROVED, APPROVED_SIZE, changedSince, differing, FONTS, MAIN, MEASURE, SCREENS } from './screens.mjs'

const SIZES = [
  { size: 'small', width: 320, height: 640, scale: 2 }, { size: 'medium', width: 768, height: 900 },
  { size: 'default', width: 1200, height: 800 }, { size: 'large', width: 1600, height: 1000 },
]
/** The middle of the text box of the sample `content`, down its first page, as a part of the page's height. */
const TEXT_BOX_MIDDLE = 0.088
/** The sample of strokes that the shared writer deletes. */
const INK_STROKES = 'keywords-tablet'
const STORE = { size: 'store', width: 1280, height: 800 }
// The page's clock starts at one fixed minute and runs, so a kept note's date and the order of two draw the same
// on every run (#885). The bytes Brave counts and allows are fixed too: its own numbers change from run to run.
// The note read last is forgotten, so a page opened again shows the first screen and not that note (#867).
const CLOCK = `(() => {
  const [Real, began, start] = [Date, Date.now(), Date.UTC(2026, 11, 1, 9, 30)]
  globalThis.Date = class extends Real {
    constructor(...args) { super(...(args.length > 0 ? args : [Date.now()])) }
    static now() { return start + Real.now() - began }
  }
  const real = StorageManager.prototype.estimate
  StorageManager.prototype.estimate = async function () { return { ...(await real.call(this)), usage: 624742, quota: 10 * 2 ** 30 } }
  localStorage.removeItem('lastNote')
})()`
const STORE_STATES = ['reading', 'results', 'library']
// Some page is drawn, and every page shown in the view is: a page turned to is drawn before it is pictured (#937).
const drawn = `[...document.querySelectorAll('.sheet canvas')].some(({ width }) => width > 0)
  && [...document.querySelectorAll('#pages .page:not([hidden]) .sheet canvas')].every((one) => {
    const { top, bottom } = one.parentElement.getBoundingClientRect()
    return one.width > 0 || bottom <= 0 || top >= innerHeight
  })`
/** The page kept the `count` notes it opened, in its own time: a reload before that would lose one. */
const kept = (count) => `(await (await import('./library.js')).listNotes()).length === ${count}`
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
/** A note of a tablet model the reader does not know whose pages cannot be read (#928). */
const UNREADABLE = path.join(unknownFolder, 'Unknown model.note')
fs.writeFileSync(UNREADABLE, withUnreadablePages(withUnknownModel()))

const open = (name) => async (page) => {
  // A note this run wrote is named by its path.
  await page.choose(path.isAbsolute(name) ? name : sample(name).file)
  await page.until(`document.getElementById('name').textContent === '${path.basename(name, '.note')}.note'`)
  await page.until(`${drawn} && ${listed}`)
}
const find = (note, text) => async (page) => {
  await open(note)(page)
  await page.press('f', 'control')
  await page.type(text)
  await page.until("document.getElementById('count').textContent")
}
const layout = (value) => async (page) => {
  await open('pages54-tablet')(page)
  await page.evaluate(`Object.assign(document.getElementById('layout'), { value: '${value}' }).dispatchEvent(new Event('change'))`)
  await page.evaluate("document.getElementById('pages').focus()")
  await page.press('ArrowRight')
  await page.until(drawn)
}
/** Note `name` with the side list on its Stars view, once `shown` holds. */
const stars = (name, shown) => async (page) => {
  await open(name)(page)
  await page.evaluate("document.getElementById('side').hidden && document.getElementById('toggle').click()")
  await page.evaluate("Object.assign(document.getElementById('side-view'), { value: 'stars' }).dispatchEvent(new Event('change'))")
  await page.until(shown)
}
const fail = async (page) => {
  await page.drop(sample('blank').file, sample('content').file)
  await page.until("document.body.innerText.includes('Drop one')")
}
/** Opens Edit › Convert to Text… on the selection (#342), once its dialog shows with the focus in its field. */
async function openConvert(page) {
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  await page.evaluate("document.querySelector('#edit-menu [data-command=convertText]').click()")
  await page.until("document.getElementById('convert').open && document.activeElement.id === 'convert-text'")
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
  // The list made wider from its edge's keys, the edge in focus (#826).
  'list-width': async (page) => {
    await STATES.list(page)
    await page.evaluate("document.getElementById('side-edge').focus()")
    for (let step = 0; step < 4; step += 1) await page.press('ArrowRight')
    await page.until(listed)
  },
  // Three pages selected in the list, from a click and a Shift click (#920), and Download a Copy offering them as a PDF.
  'pages-selected': async (page) => {
    await STATES.list(page)
    await page.evaluate("document.querySelectorAll('#list button')[0].click()")
    await page.evaluate("document.querySelectorAll('#list button')[2].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))")
    await page.until("document.querySelectorAll('#list button[data-picked]').length === 3")
    await page.until(listed)
  },
  'pages-selected-menu': async (page) => {
    await STATES['pages-selected'](page)
    await page.evaluate("document.getElementById('download').click()")
    await page.until("document.getElementById('download-menu').matches(':popover-open')")
  },
  // The Stars view of the side list (#349): a note's one mark with its picture, and a note with none.
  stars: stars('blank-a6x-3.15.27-shapes-rtr', "document.querySelector('#stars canvas')?.width > 0"),
  'no-stars': stars('shapes-tablet', "!document.getElementById('side-note').hidden"),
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
  // The views of the pages (#937): one page, and two side by side, the second spread of a long note.
  'single-page': layout('single'),
  'two-pages': layout('two'),
  'read-only': open(UNKNOWN),
  unreadable: async (page) => {
    await page.choose(UNREADABLE)
    await page.until("document.body.innerText.includes('does not know')")
  },
  checked: async (page) => {
    await open(WITH_WORDS)(page)
    await page.evaluate("document.getElementById('check').click()")
  },
  // Download a Copy with two edits waiting that the copy cannot hold (#887): a move, and a change of the pages.
  download: async (page) => {
    const name = 'erase-n5-20260016-all-mechanisms'
    const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(process.env.INK_PAGES_EXTENSION, 'page-reader.wasm'))))
    reader.open(sample(name).bytes)
    const target = reader.target(0, [9])
    await open(name)(page)
    await page.until("document.querySelectorAll('#kept li').length === 1")
    // Kept from the page, as the screens of the status line keep theirs: the background worker's connection
    // to the database closed when the screen before was cleared.
    await page.evaluate(`(async () => {
      const [library, { answer, transaction }] = await Promise.all([import('./library.js'), import('./store.js')])
      const [note] = await library.listNotes()
      const edit = (target, effect) => ({ key: crypto.randomUUID(), note: note.id, base: note.hash, target, effect, change: {},
        made: Date.now(), state: 'waiting', backup: null, reason: null })
      await transaction(['edits'], 'readwrite', async ({ edits }) => {
        await answer(edits.add(edit(${JSON.stringify(target)}, [1, 0, 0, 1, 30, 40])))
        await answer(edits.add(edit(null, null)))
      })
    })()`)
    await page.evaluate("document.getElementById('download').click(); document.querySelector('[data-download=note]').click()")
    await page.until("document.getElementById('unwritten').open")
  },
  // Download a Copy's list (#901).
  'download-menu': async (page) => {
    await open(WITH_WORDS)(page)
    await page.evaluate("document.getElementById('download').click()")
    await page.until("document.getElementById('download-menu').matches(':popover-open')")
  },
  // Join with Another Note (#338): one note of both downloaded, and two notes of two page sizes refused in the bar.
  joined: async (page) => {
    await open('links-tablet')(page)
    await page.evaluate('HTMLAnchorElement.prototype.click = () => {}')
    await page.choose(sample('headings-tablet').file, 'join')
    await page.until("document.getElementById('bar-notice').textContent")
  },
  'join-refused': async (page) => {
    await open('links-tablet')(page)
    await page.choose(sample('nomad').file, 'join')
    await page.until("document.getElementById('bar-notice').textContent")
  },
  // This Page as PNG with a waiting move the page does not draw yet, named before the export (#901).
  'export-left-out': async (page) => {
    const name = 'erase-n5-20260016-all-mechanisms'
    const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(process.env.INK_PAGES_EXTENSION, 'page-reader.wasm'))))
    reader.open(sample(name).bytes)
    const target = reader.target(0, [9])
    await open(name)(page)
    await page.until("document.querySelectorAll('#kept li').length === 1")
    await page.evaluate(`(async () => {
      const [library, queue] = await Promise.all([import('./library.js'), import('./queue.js')])
      await (await import('./editing.js')).turnOnEditing()
      const [note] = await library.listNotes()
      await queue.saveEdit({ note: note.id, base: note.hash, target: ${JSON.stringify(target)}, effect: [1, 0, 0, 1, 30, 40], change: { kind: 'move' } })
    })()`)
    await page.until(`document.querySelector('.page h2').textContent.includes(${JSON.stringify(COPY.notShownYet)})`)
    await page.evaluate("document.getElementById('download').click(); document.querySelector('[data-download=png]').click()")
    await page.until("document.getElementById('unwritten').open")
  },
  // Copy Text of Note, which names the pages not read in Find's words (#941).
  exported: async (page) => {
    await open(WITH_WORDS)(page)
    await page.evaluate('navigator.clipboard.write = async () => {}')
    await page.evaluate("document.getElementById('download').click(); document.querySelector('[data-download=copyText]').click()")
    await page.until("document.getElementById('bar-notice').textContent")
  },
  // Print (#939): its progress, held at the third page of a long note, and a page that cannot be drawn named first.
  printing: async (page) => {
    await open('pages54-tablet')(page)
    await holdPrinting(page, 2)
    await page.evaluate("document.getElementById('print').click()")
    await page.until("document.getElementById('printing-progress').value === 2")
  },
  'print-unprinted': async (page) => {
    const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(process.env.INK_PAGES_EXTENSION, 'page-reader.wasm'))))
    const greys = async (png) => ({ ...pngSize(Buffer.from(png)), pixels: greyPixels(Buffer.from(png)) })
    const file = path.join(unknownFolder, 'One damaged page.note')
    fs.writeFileSync(file, (await damagedPage(reader, greys)).note)
    await page.choose(file)
    await page.until("document.getElementById('name').textContent === 'One damaged page.note'")
    await page.evaluate("document.getElementById('print').click()")
    await page.until("document.getElementById('unwritten').open")
  },
  notice: async (page) => {
    await open(WITH_WORDS)(page)
    await fail(page)
  },
  // The first screen with kept notes (#971): each sample opened is kept, then the page opens again.
  library: async (page) => {
    const notes = [WITH_WORDS, 'pages54-tablet']
    for (const name of notes) await open(name)(page)
    await page.until(kept(notes.length))
    await page.reload("!document.getElementById('library').hidden")
    await page.until("[...document.querySelectorAll('#kept img.cover')].every((one) => one.complete && one.naturalWidth > 0)"
      + " && ![...document.querySelectorAll('.place')].some(({ dataset }) => dataset.state === 'looking')")
  },
  // Search All Notes (#519): the lines of both kept notes that hold «e», in place of the lists.
  'search-all': async (page) => {
    await STATES.library(page)
    await page.evaluate("Object.assign(document.getElementById('search-all'), { value: 'e' }).dispatchEvent(new Event('input'))")
    await page.until("document.querySelectorAll('#found-list li').length > 0")
  },
  // Send (#504): the folder to choose, then a name taken there, which asks Keep Both or Replace.
  send: async (page) => {
    await sendReady(page)
    await page.evaluate("document.querySelector('#kept li .send').click()")
    await page.until("document.getElementById('send').open")
  },
  'send-taken': async (page) => {
    await sendReady(page)
    await page.evaluate("(async () => (await import('./destinations.js')).hold([9, 9]))()")
    await page.evaluate("document.querySelector('#kept li .send').click()")
    await page.until("document.getElementById('send').open")
    await page.evaluate("document.getElementById('send-go').click()")
    await page.until("document.getElementById('send').open && !document.getElementById('send-replace').hidden")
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
  // Export Notes (#914): the notes chosen, then a file without one of them and with one name changed.
  'export-notes': async (page) => {
    await STATES.library(page)
    await exportDialog(page)
  },
  'export-notes-done': async (page) => {
    await STATES.library(page)
    await page.evaluate(`(async () => {
      const library = await import('./library.js')
      await library.keepNote({ name: 'Garden: spring.note', copy: new Blob([new Uint8Array(8)]), hash: 'a damaged note', words: [[]] })
      await library.keepNote({ name: 'Plan 1/2.note', copy: (await library.noteOf((await library.listNotes()).find(({ name }) => name.startsWith('heading-')).id)).copy, hash: 'another copy', words: [[]] })
    })()`)
    await page.reload("document.querySelectorAll('#kept li').length === 4")
    await catchDownloads(page)
    await exportDialog(page)
    await page.evaluate("Object.assign(document.getElementById('export-form'), { value: 'text' }).dispatchEvent(new Event('change', { bubbles: true }))")
    await page.evaluate("document.getElementById('export-go').click()")
    await page.until("document.querySelectorAll('#export-result li').length === 2")
  },
  // Free Space (#523), asked in Settings, and the sentence on the first screen while little space is left.
  'free-space': async (page) => {
    await STATES.library(page)
    await page.evaluate("document.getElementById('open-settings').click()")
    await page.until("document.getElementById('used').children.length > 0")
    await page.evaluate("document.getElementById('free-space-go').click()")
    await page.until("document.getElementById('freeing').open")
  },
  'low-space': async (page) => {
    await STATES.library(page)
    await page.evaluate(`(async () => {
      const { COPY } = await import('./copy.js')
      document.getElementById('library-low-space').textContent = COPY.lowSpace(700 * 1024 * 1024)
    })()`)
    await page.evaluate("document.getElementById('library-low-space').scrollIntoView({ block: 'center' })")
  },
  // The versions of a note (#515): two backups, one kept when a version was brought back.
  versions: async (page) => {
    await STATES.library(page)
    await page.evaluate(`(async () => {
      const [library, { answer, transaction }] = await Promise.all([import('./library.js'), import('./store.js')])
      const [{ id }] = await library.listNotes()
      const note = await library.noteOf(id)
      const [day, made] = [Date.UTC(2026, 11, 23, 12, 11), 3600000]
      await transaction(['backups'], 'readwrite', async ({ backups }) => {
        for (const [at, before] of [[day, null], [day + made, day]]) {
          await answer(backups.add({ id: crypto.randomUUID(), note: id, name: note.name, hash: String(at), size: note.size, made: at, copy: note.copy, ...(before && { before }) }))
        }
      })
    })()`)
    await page.reload("document.querySelector('#kept .versions') !== null")
    await page.evaluate("document.querySelector('#kept .versions').click()")
    await page.until("document.getElementById('versions').open")
  },
  // Help (#910): over the first screen, at its keys, and Learn More beside a tablet that did not answer.
  help: async (page) => {
    await page.evaluate("document.getElementById('open-help').click()")
    await page.until("document.getElementById('help').open")
  },
  'help-keys': async (page) => {
    await STATES.help(page)
    await page.evaluate("document.getElementById('help-keys-title').closest('section').scrollIntoView()")
  },
  'learn-more': async (page) => {
    await open(WITH_WORDS)(page)
    await page.evaluate(`(async () => {
      const [{ COPY }, { sayIn }] = await Promise.all([import('./copy.js'), import('./helping.js')])
      document.getElementById('bar').hidden = false
      sayIn(document.getElementById('bar-notice'), COPY.connectionFailure('unreachable', 'tablet'))
    })()`)
  },
  // A note changed on both sides kept as two copies, and a note whose session ended (#360): kept notes of the
  // tablet, which is not paired here, so nothing is sent.
  'library-copies': async (page) => {
    await STATES.library(page)
    await page.evaluate(`(async () => {
      const [library, { answer, transaction }] = await Promise.all([import('./library.js'), import('./store.js')])
      const [ended, edited] = await library.listNotes()
      const { copy } = await library.noteOf(edited.id)
      await transaction(['notes'], 'readwrite', async ({ notes }) => {
        for (const { id } of [ended, edited]) {
          const note = await answer(notes.get(id))
          await answer(notes.put({ ...note, route: 'tablet', where: 'Note/Tests/' + note.name }))
        }
      })
      await library.keepBeside(edited.id, { copy, hash: 'the tablet copy', words: [] })
      const edit = (note, state, reason) => ({ key: crypto.randomUUID(), note: note.id, base: note.hash, target: null, change: {},
        made: Date.now(), state, backup: null, reason })
      await transaction(['edits'], 'readwrite', async ({ edits }) => {
        await answer(edits.add(edit(edited, 'refused', 'changed')))
        await answer(edits.add(edit(ended, 'sending', 'signedOut')))
        await answer(edits.add(edit(ended, 'waiting', null)))
      })
    })()`)
    await page.send('Page.reload')
    await page.until("document.documentElement?.dataset.ready === 'true' && document.querySelectorAll('#kept li').length === 3")
    await page.until("[...document.querySelectorAll('#kept img.cover')].every((one) => one.complete && one.naturalWidth > 0)"
      + " && ![...document.querySelectorAll('.place')].some(({ dataset }) => dataset.state === 'looking')")
  },
  // The two copies of a note changed on both sides, side by side (#909): yours with one stroke removed, refused as the
  // note changed on the tablet, where a copy of its last page was added at its end. Nothing is sent: it is not paired.
  compare: async (page) => {
    await open(INK_STROKES)(page)
    await page.until(kept(1))
    const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
    const { bytes } = sample(INK_STROKES)
    const { pages } = reader.open(bytes)
    const { bytes: theirs } = reader.takePage(bytes, bytes, pages.length - 1, pages.length)
    reader.open(bytes)
    const target = reader.elements(0).filter(({ kind }) => kind === 'stroke').map(({ number }) => reader.target(0, [number]))
      .find((one) => reader.copy([{ target: one, effect: 'removed' }]).refused.length === 0)
    await page.evaluate(`(async () => {
      const [library, { answer, transaction }] = await Promise.all([import('./library.js'), import('./store.js')])
      const [{ id }] = await library.listNotes()
      const note = await library.noteOf(id)
      await transaction(['notes'], 'readwrite', ({ notes }) => answer(notes.put({ ...note, route: 'tablet', where: 'Note/Tests/' + note.name })))
      await library.keepBeside(id, { copy: new Blob([new Uint8Array(${JSON.stringify([...theirs])})]), hash: 'the tablet copy', words: [] })
      await transaction(['edits'], 'readwrite', ({ edits }) => answer(edits.add({ key: crypto.randomUUID(), note: id, base: note.hash,
        target: ${JSON.stringify(target)}, effect: 'removed', change: { remove: ${JSON.stringify(target.elements)} }, made: Date.now(),
        state: 'refused', backup: null, reason: 'changed' })))
    })()`)
    await page.send('Page.reload')
    await page.until("document.documentElement?.dataset.ready === 'true' && document.querySelector('#kept .compare') !== null")
    await page.evaluate("document.querySelector('#kept .compare').click()")
    await page.until("document.getElementById('compare').open && document.querySelectorAll('#compare-list li').length === 2"
      + " && [...document.querySelectorAll('#compare-list img')].every((one) => one.complete && one.naturalWidth > 0)")
  },
  // Keep This Copy asks first (#909).
  'compare-keep': async (page) => {
    await STATES.compare(page)
    await page.evaluate("document.getElementById('keep-yours').click()")
    await page.until("document.getElementById('keep-copy').open")
  },
  remove: async (page) => {
    await STATES.library(page)
    await page.evaluate("document.querySelector('#kept li .remove').click()")
    await page.until("document.getElementById('remove').open")
  },
  // The one notice before the first edit (#927): an edit of the open note, made before editing is on.
  editing: async (page) => {
    await open(WITH_WORDS)(page)
    await page.evaluate(`(async () => {
      const [{ listNotes }, view] = await Promise.all([import('./library.js'), import('./page.js')])
      // The page keeps the note it opened in its own time.
      let note
      for (const end = Date.now() + 20_000; !note && Date.now() < end; await new Promise((wake) => setTimeout(wake, 20))) [note] = await listNotes()
      if (!note) throw new Error('the open note was not kept')
      void view.edit({ note: note.id, base: note.hash, change: {} }).catch(() => {})
    })()`)
    await page.until("document.getElementById('editing').open")
  },
  // A selection on a page (#898): Select All on a note of the tablet, which is not paired here, so nothing is
  // sent; the selection while it moves, with the pointer held; the menu of a right click, and the bar's Edit.
  selected: async (page) => {
    await openTabletNote('content')(page)
    await page.evaluate("document.getElementById('pages').focus()")
    await page.press('a', 'control')
    await page.until("document.querySelectorAll('.chosen .box').length === 2")
  },
  moving: async (page) => {
    await STATES.selected(page)
    const at = await pictureMiddle(page)
    await page.mouse(at, { through: [{ x: at.x + 40, y: at.y + 30 }, { x: at.x + 80, y: at.y + 60 }], hold: true })
    await page.until("document.querySelector('.chosen canvas.ink') && document.querySelector('.chosen .lift').style.transform.startsWith('translate(')")
  },
  // A drag that snaps (#336): the selection of the text box and the picture taken down, then across to 2 CSS pixels
  // short of the page's middle, where its middle snaps on and a guide shows, the pointer held.
  snapping: async (page) => {
    await STATES.selected(page)
    const at = await pictureMiddle(page)
    const across = await page.evaluate(`(() => {
      const sheet = document.querySelector('.sheet').getBoundingClientRect()
      const frame = document.querySelector('.chosen .frame').getBoundingClientRect()
      return sheet.left + sheet.width / 2 - (frame.left + frame.width / 2) - 2
    })()`)
    await page.mouse(at, { through: [{ x: at.x, y: at.y + 40 }, { x: at.x + across / 2, y: at.y + 40 }, { x: at.x + across, y: at.y + 40 }], hold: true })
    await page.until("document.querySelector('.chosen canvas.ink') && document.querySelector('.chosen .guides .guide.down')")
  },
  // A drag of a handle of the selection frame (#1011): Select All on a page of strokes, its bottom-right corner
  // pulled out with the pointer held, the lifted ink drawn at the new size.
  resizing: async (page) => {
    await openTabletNote('shapes-tablet')(page)
    await page.evaluate("document.getElementById('pages').focus()")
    await page.press('a', 'control')
    await page.until("document.querySelectorAll('.grips .handle').length === 8")
    const at = await page.evaluate(`(() => {
      const handle = document.querySelector('.grips .handle[data-handle=bottomRight]')
      handle.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      const { x, y, width, height } = handle.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    })()`)
    await page.mouse(at, { through: [{ x: at.x + 30, y: at.y + 20 }, { x: at.x + 60, y: at.y + 40 }], hold: true })
    await page.until("document.body.dataset.resizing === 'bottomRight' && document.querySelector('.chosen canvas.ink')")
  },
  // A small selection (#1011): the text box at 25%, whose handles leave the frame's inside to a move.
  'resize-small': async (page) => {
    await openTabletNote('content')(page)
    await page.evaluate(`(() => {
      const zoom = document.getElementById('zoom')
      zoom.value = [...zoom.options].find(({ textContent }) => textContent === '25%').value
      zoom.dispatchEvent(new Event('change'))
    })()`)
    await page.until("document.getElementById('zoom').selectedOptions[0].textContent === '25%' && [...document.querySelectorAll('.sheet > canvas')].some(({ width }) => width > 0)")
    const at = await page.evaluate(`(() => {
      const { left, top, width, height } = document.querySelector('.sheet').getBoundingClientRect()
      return { x: left + width * 0.4, y: top + height * ${TEXT_BOX_MIDDLE} }
    })()`)
    await page.mouse(at)
    await page.until("document.querySelectorAll('.grips .handle').length === 8")
  },
  // A selection at the page's edge (#1011): the strokes pulled to the right edge, the pointer held; the handles show
  // half over the paper's edge, where they still take a press.
  'resize-edge': async (page) => {
    await openTabletNote('shapes-tablet')(page)
    await page.evaluate("document.getElementById('pages').focus()")
    await page.press('a', 'control')
    await page.until("document.querySelectorAll('.grips .handle').length === 8")
    const [at, edge] = await page.evaluate(`(() => {
      const handle = document.querySelector('.grips .handle[data-handle=right]')
      handle.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      const { x, y, width, height } = handle.getBoundingClientRect()
      return [{ x: x + width / 2, y: y + height / 2 }, document.querySelector('.sheet').getBoundingClientRect().right]
    })()`)
    await page.mouse(at, { through: [{ x: (at.x + edge) / 2, y: at.y }, { x: edge + 30, y: at.y }], hold: true })
    await page.until("document.body.dataset.resizing === 'right' && document.querySelector('.chosen canvas.ink')")
  },
  // A resize by keys (#1018): Select All on a page of strokes, three presses of Shift+Alt+Up, kept as one edit that
  // waits, as the tablet is not paired here; the frame at its new size, Undo Resize in the bar.
  'resize-keys': async (page) => {
    await openTabletNote('shapes-tablet')(page)
    await page.evaluate("import('./editing.js').then(({ turnOnEditing }) => turnOnEditing())")
    await page.evaluate("document.getElementById('pages').focus()")
    await page.press('a', 'control')
    await page.until("document.querySelectorAll('.grips .handle').length === 8")
    for (let press = 0; press < 3; press++) await page.press('ArrowUp', 'shift', 'alt')
    await page.until("document.getElementById('undo').getAttribute('aria-label') === 'Undo Resize' && document.querySelectorAll('.grips .handle').length === 8")
  },
  // A drag from empty paper (#1010): the selection rectangle over the text box and part of the picture, the pointer held.
  marquee: async (page) => {
    await openTabletNote('content')(page)
    const [from, to] = await page.evaluate(`(() => {
      const { left, top, width, height } = document.querySelector('.sheet').getBoundingClientRect()
      return [{ x: left + width * 0.05, y: top + height * 0.04 }, { x: left + width * 0.5, y: top + height * 0.5 }]
    })()`)
    const through = [1, 2, 3].map((step) => ({ x: from.x + (to.x - from.x) * step / 3, y: from.y + (to.y - from.y) * step / 3 }))
    await page.mouse(from, { through, hold: true })
    await page.until("document.querySelector('.sheet .marquee') && document.body.dataset.marking === ''")
  },
  menu: async (page) => {
    await STATES.selected(page)
    await page.mouse(await pictureMiddle(page), { button: 'right' })
    await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  },
  'edit-menu': async (page) => {
    await STATES.selected(page)
    await page.evaluate("document.getElementById('edit').click()")
    await page.until("document.getElementById('edit-menu').matches(':popover-open')")
  },
  // Turn Page (#341): the Edit menu's entry for a page the core turns, dimmed with its reason on one it does not, ink
  // that would leave the page selected and named, the turn under way and done, and a save that did not reach the tablet.
  'turn-menu': async (page) => {
    await openTabletNote(TURNS)(page)
    await page.evaluate("document.getElementById('edit').click()")
    await page.until("document.getElementById('edit-menu').matches(':popover-open') && !document.querySelector('#edit-menu [data-command=turnPage]').hasAttribute('aria-busy') && document.querySelector('#edit-menu [data-command=turnPage]').getAttribute('aria-disabled') === 'false'")
    // The menu is taller than the view here: End goes to its last entry, as a keyboard reaches it.
    await page.press('End')
  },
  'turn-refused': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await page.evaluate("document.getElementById('edit').click()")
    await page.until("document.getElementById('edit-menu').matches(':popover-open') && !document.querySelector('#edit-menu [data-command=turnPage] .why').hidden")
    await page.press('End')
  },
  'turn-hides': async (page) => {
    await openTabletNote(inkBelow())(page)
    await turnChosen(page)
    await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.turnHides(1, 0, true))} && document.querySelector('.chosen .box')`)
  },
  turning: async (page) => {
    await openHeldNote(TURNS, { stageHangs: true })(page)
    await turnChosen(page)
    await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.turning(0))}`)
  },
  turned: async (page) => {
    await openHeldNote(TURNS)(page)
    await turnChosen(page)
    await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.turned(0, true))} && ${drawn}`)
  },
  'turn-failed': async (page) => {
    await openTabletNote(TURNS)(page)
    await turnChosen(page)
    await page.until("document.getElementById('bar-notice').textContent.startsWith('The page was not turned')")
  },
  // Pages with Background (#340): Insert's entry, by keyboard, and dimmed beside a landscape page; pictures fitted one
  // after another, their previews with one left out and a file that is no picture, none that can be read, Cancel that
  // gives the focus back, the pages being added, added and not added.
  'backgrounds-menu': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await page.evaluate("document.getElementById('insert').click()")
    await page.until(`document.getElementById('insert-menu').matches(':popover-open') && ${BACKGROUNDS_READY}`)
    await page.press('ArrowDown')
  },
  'backgrounds-refused': async (page) => {
    await openTabletNote(turnedNote())(page)
    await page.evaluate("document.getElementById('insert').click()")
    await page.until("document.getElementById('insert-menu').matches(':popover-open') && !document.querySelector('#insert-menu [data-insert=backgrounds] .why').hidden")
  },
  'backgrounds-fitting': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await pickBackgrounds(page, Array.from({ length: 60 }, (_, at) => `Page ${at + 1}.png`))
    await page.until("document.querySelectorAll('#backgrounds-list li').length >= 2")
  },
  'backgrounds-preview': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await pickBackgrounds(page, ['Reading.png', 'Notes.png', 'Chart.png', 'Page 1.png'])
    await page.until(`document.getElementById('backgrounds-progress').hidden && ${PREVIEWS_SHOWN}`)
    await page.evaluate("document.getElementById('backgrounds-pick-3').checked = false; document.getElementById('backgrounds-list').dispatchEvent(new Event('change'))")
  },
  'backgrounds-none': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await pickBackgrounds(page, ['Notes.png'])
    await page.until("document.getElementById('backgrounds-progress').hidden")
  },
  'backgrounds-cancelled': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await pickBackgrounds(page, ['Reading.png'])
    await page.until("document.getElementById('backgrounds-progress').hidden")
    await page.press('Escape')
    await page.until("!document.getElementById('backgrounds').open && document.activeElement.id === 'insert'")
  },
  'backgrounds-adding': async (page) => {
    await openHeldNote(INK_STROKES, { stageHangs: true })(page)
    await addBackgrounds(page)
    await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.backgroundsAdding(1))}`)
  },
  'backgrounds-added': async (page) => {
    await openHeldNote(INK_STROKES)(page)
    await addBackgrounds(page)
    await page.until(`document.getElementById('selection-said').textContent === ${JSON.stringify(COPY.backgroundsAdded(1, 1))} && ${drawn} && (document.getElementById('side').hidden || document.querySelectorAll('#list canvas')[1]?.width > 0)`)
  },
  'backgrounds-failed': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await addBackgrounds(page)
    await page.until("document.getElementById('bar-notice').textContent.startsWith('No page was added')")
  },
  // Delete and Cut that remove nothing (#883): the picture and the text box, which the shared writer does not
  // delete, and ink whose Cut the clipboard refuses. Each says so in the bar.
  'delete-refused': async (page) => {
    await STATES.selected(page)
    await page.press('Delete')
    await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.deleteRefused)}`)
  },
  // Convert to Text (#342): the dialog over a selection of ink with the words the tablet recognized, over shapes with
  // none, and the refusal to replace a picture and a text box, said in the dialog.
  convert: async (page) => {
    await openTabletNote(WITH_WORDS)(page)
    await page.evaluate("document.getElementById('pages').focus()")
    await page.press('a', 'control')
    await page.until("document.querySelectorAll('.chosen .box').length > 1")
    await openConvert(page)
  },
  'convert-none': async (page) => {
    await openTabletNote('shapes-tablet')(page)
    await page.evaluate("document.getElementById('pages').focus()")
    await page.press('a', 'control')
    await page.until("document.querySelectorAll('.chosen .box').length > 1")
    await openConvert(page)
  },
  'convert-refused': async (page) => {
    await STATES.selected(page)
    await openConvert(page)
    await page.evaluate("document.getElementById('convert-text').value = 'Typed words'; document.getElementById('convert-go').click()")
    await page.until(`document.getElementById('convert-notice').textContent === ${JSON.stringify(COPY.convertKeepOnly)}`)
  },
  'cut-failed': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await page.evaluate("navigator.clipboard.write = () => Promise.reject(new DOMException('no', 'NotAllowedError')); document.getElementById('pages').focus()")
    await page.press('a', 'control')
    await page.until("document.querySelectorAll('.chosen .box').length > 1")
    await page.press('x', 'control')
    await page.until(`document.getElementById('bar-notice').textContent === ${JSON.stringify(COPY.cutFailed)}`)
  },
  // Settings (#921, #493): no tablet paired; Details open; each step of the pairing and a refusal.
  settings: async (page) => {
    await open(WITH_WORDS)(page)
    await page.until(kept(1))
    await page.reload()
    await openSettings(page)
  },
  'settings-details': async (page) => {
    await STATES.settings(page)
    await page.evaluate("document.getElementById('settings-details').open = true")
  },
  // Developer Tools shown (#767), and Note Structure of the kept note.
  'settings-developer': async (page) => {
    await STATES.settings(page)
    await page.evaluate("document.getElementById('show-developer').click()")
    await page.until("document.getElementById('developer-structure-show')")
    await page.evaluate("document.getElementById('developer').scrollIntoView({ block: 'end' })")
  },
  'developer-structure': async (page) => {
    await STATES['settings-developer'](page)
    await page.evaluate("document.getElementById('developer-structure-show').click()")
    await page.until("document.getElementById('developer-structure')?.open")
  },
  pair: async (page) => {
    await openSettings(page)
    await page.evaluate("document.querySelector('#connections button').click()")
    await page.until("document.getElementById('setup').open")
  },
  'pair-failed': async (page) => {
    await STATES.pair(page)
    await page.evaluate("document.getElementById('setup-field').value = '8.8.8.8'; document.getElementById('setup-go').click()")
    await page.until("document.getElementById('setup-notice').textContent")
  },
  // A pairing kept with no keys: Settings reads its state, and any request to it fails before it leaves.
  'settings-paired': async (page) => {
    await keepPairing(page, false)
    await openSettings(page)
  },
  'settings-off': async (page) => {
    await keepPairing(page, true)
    await openSettings(page)
  },
  forget: async (page) => {
    await STATES['settings-paired'](page)
    await page.evaluate("document.querySelector('#connections .controls button').click()")
    await page.until("document.getElementById('forget').open")
  },
  'start-tablet-failed': async (page) => {
    await keepPairing(page, false)
    await page.until("document.querySelector('#places .place[data-state=out] button')")
  },
  // Signing in to Supernote Cloud (#363), against the stand-in: the empty sheet, the code the service asks for,
  // a wrong password, the account signed in, and a session that ended.
  'cloud-sign-in': async (page) => {
    await openSettings(page)
    await page.send('Runtime.evaluate', { expression: `${CLOUD_ROW}.querySelector('.controls button').click()`, userGesture: true })
    await page.until("document.getElementById('setup').open")
  },
  'cloud-code': async (page) => {
    cloud.wantCode = true
    await STATES['cloud-sign-in'](page)
    await answerCloud(page, PASSWORD)
    await page.until("document.getElementById('setup-secret').hidden")
  },
  'cloud-refused': async (page) => {
    await STATES['cloud-sign-in'](page)
    await answerCloud(page, `${PASSWORD}-wrong`)
    await page.until("document.getElementById('setup-notice').textContent")
  },
  'cloud-signed-in': async (page) => {
    cloud.wantCode = false
    await STATES['cloud-sign-in'](page)
    await answerCloud(page, PASSWORD)
    await page.until(`!document.getElementById('setup').open && ${CLOUD_ROW}.querySelector('.status').textContent === 'On'`)
  },
  'cloud-again': async (page) => {
    await STATES['cloud-signed-in'](page)
    cloud.expire()
    await page.reload("document.querySelector('#places .place[data-route=cloud][data-state=out]')")
    await openSettings(page)
    await page.until(`${CLOUD_ROW}.querySelector('.status').textContent === 'Sign in again'`)
  },
  // The status line of a note of the tablet, which is not paired here, so nothing is sent (#448). Synced and
  // Cannot Sync open the list of recent sends.
  synced: syncing({ edits: [], events: ['refused', 'lost', 'sent'], list: true }),
  'sync-sending': syncing({ edits: [['sending', null], ['waiting', null]], events: ['sent'] }),
  'sync-waiting': syncing({ edits: [['waiting', null], ['waiting', null], ['waiting', null]], events: [] }),
  'sync-cannot': syncing({ edits: [['refused', 'changed']], events: ['sent', 'refused'], list: true }),
  // The list of edits not sent, each with Discard (#838); then one discarded, its result said on its row.
  'sync-unsent': syncing({ edits: [['waiting', null], ['waiting', null]], events: ['sent'], list: true }),
  'sync-discarded': syncing({ edits: [['waiting', null], ['waiting', null]], events: ['sent'], list: true, discard: true }),
  // A note only on this computer: its edits are in no downloaded copy, then in the last one (#683).
  'not-downloaded': syncing({ edits: [['waiting', null], ['waiting', null]], events: [], route: 'computer' }),
  downloaded: syncing({ edits: [['waiting', null], ['waiting', null]], events: [], route: 'computer', held: true }),
  // An edit drawn at once, Undo ready with its focus, and a move the writer does not draw yet named on its page (#314).
  'edit-waiting': async (page) => {
    await openTabletNote(INK)(page)
    const [deleted, moved] = inkTargets()
    await page.evaluate(`(async () => {
      await (await import('./editing.js')).turnOnEditing()
      const [view, library] = await Promise.all([import('./page.js'), import('./library.js')])
      const [note] = await library.listNotes()
      await view.edit({ note: note.id, base: note.hash, target: ${JSON.stringify(deleted)}, effect: 'removed', change: {} })
      await view.edit({ note: note.id, base: note.hash, target: ${JSON.stringify(moved)}, effect: [1, 0, 0, 1, 30, 40], change: {} })
    })()`)
    await page.until("document.getElementById('undo').getAttribute('aria-disabled') === 'false' && document.querySelector('#pages .page h2').textContent.includes('shows once')")
    await page.evaluate("document.getElementById('undo').focus()")
  },
  // The Insert list (#919): on a note of the tablet, and on a note Ink Pages never writes, which says why in the list.
  'insert-menu': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await page.evaluate("document.getElementById('insert').click()")
    await page.until("document.getElementById('insert-menu').matches(':popover-open')")
  },
  'insert-read-only': async (page) => {
    await open(UNKNOWN)(page)
    await page.evaluate("document.getElementById('insert').click()")
    await page.until("document.getElementById('insert-menu').matches(':popover-open') && document.querySelector('#insert-menu .why:not([hidden])')")
  },
  // A colour picture pasted (#264, #881): drawn at once in the Manta's greys, selected, and made smaller to fit the page.
  inserted: async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await page.evaluate(`(async () => {
      await (await import('./editing.js')).turnOnEditing()
      const canvas = new OffscreenCanvas(2400, 1600)
      const context = canvas.getContext('2d')
      const gradient = context.createLinearGradient(0, 0, 2400, 1600)
      gradient.addColorStop(0, '#d0342c')
      gradient.addColorStop(0.5, '#f2c14e')
      gradient.addColorStop(1, '#2e86ab')
      context.fillStyle = gradient
      context.fillRect(0, 0, 2400, 1600)
      context.fillStyle = '#1b1b1b'
      context.fillRect(300, 300, 900, 400)
      const data = new DataTransfer()
      data.items.add(new File([await canvas.convertToBlob({ type: 'image/png' })], 'Plan.png', { type: 'image/png' }))
      document.getElementById('pages').focus()
      document.getElementById('pages').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })()`)
    await page.until("document.querySelectorAll('.chosen .box').length === 1 && document.getElementById('bar-notice').textContent.includes('smaller')")
  },
  // Ink and a text box pasted from Ink Pages' own Cut or Copy (#327): its layout kept, the text box with its text,
  // selected in the middle of the page in view, and a shape of it named in the bar, as the paste leaves it out.
  'ink-pasted': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    const ring = (cx, cy, r) => Array.from({ length: 25 }, (_, step) => [Math.round(cx + r * Math.cos(step * Math.PI / 12)), Math.round(cy + r * Math.sin(step * Math.PI / 12))])
    const clipping = { elements: [ring(300, 300, 120), ring(560, 300, 120), [[180, 520], [680, 520]]].map((points) => ({ kind: 'stroke', points, penColor: 0, thickness: 400 }))
      .concat([{ kind: 'text', rect: { left: 180, top: 560, right: 680, bottom: 640 }, text: 'Next steps', fontSize: 40 }]), held: ['shape'], text: '' }
    const html = `<img data-ink-pages="${JSON.stringify(clipping).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" alt="">`
    await page.evaluate(`(async () => {
      await (await import('./editing.js')).turnOnEditing()
      const data = new DataTransfer()
      data.setData('text/html', ${JSON.stringify(html)})
      document.getElementById('pages').focus()
      document.getElementById('pages').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })()`)
    await page.until("document.querySelectorAll('.chosen .box').length === 4 && document.getElementById('bar-notice').textContent.includes('shapes')")
  },
  // Insert › Table…, asking for rows and columns, and refusing more lines than one edit holds (#351).
  'insert-table': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await page.evaluate(`(async () => {
      await (await import('./editing.js')).turnOnEditing()
      document.getElementById('insert').click()
    })()`)
    await page.until("document.getElementById('insert-menu').matches(':popover-open') && document.querySelector('#insert-menu [data-insert=table]')")
    await page.evaluate("document.querySelector('#insert-menu [data-insert=table]').click()")
    await page.until("document.getElementById('table').open")
  },
  'insert-table-refused': async (page) => {
    await STATES['insert-table'](page)
    await page.evaluate("document.getElementById('table-rows').value = '70'; document.getElementById('table-go').click()")
    await page.until("document.getElementById('table-notice').textContent !== ''")
  },
  // A star inserted from the list: drawn at once in the middle of the page, selected (#351).
  'shape-inserted': async (page) => {
    await openTabletNote(INK_STROKES)(page)
    await page.evaluate(`(async () => {
      await (await import('./editing.js')).turnOnEditing()
      document.getElementById('insert').click()
    })()`)
    await page.until("document.getElementById('insert-menu').matches(':popover-open') && document.querySelector('#insert-menu [data-insert=star]')")
    await page.evaluate("document.querySelector('#insert-menu [data-insert=star]').click()")
    await page.until("document.querySelectorAll('.chosen .box').length === 1")
  },
  // A refused edit taken back: its sentence and Try Again over the foot of the pages (#314).
  'edit-refused': async (page) => {
    await openTabletNote(WITH_WORDS)(page)
    await page.evaluate(`(async () => {
      const [library, { answer, transaction }, sync] = await Promise.all([import('./library.js'), import('./store.js'), import('./sync.js')])
      const [note] = await library.listNotes()
      await transaction(['edits'], 'readwrite', ({ edits }) => answer(edits.add({ key: crypto.randomUUID(), note: note.id,
        base: note.hash, target: null, change: {}, made: Date.now(), state: 'refused', backup: null, reason: 'invalid', why: 'pen-down' })))
      sync.announce()
    })()`)
    await page.until("!document.getElementById('refused').hidden")
  },
}

/** The public Manta sample whose ink strokes the writer can delete, and the targets of two of its strokes. */
const INK = 'erase-n5-20260016-all-mechanisms'
function inkTargets() {
  const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
  reader.open(sample(INK).bytes)
  return [reader.target(0, [12]), reader.target(0, [9])]
}

/** The sample of pen strokes on white pages that the core turns (#341). */
const TURNS = 'stroke-n5-20260016-isolation-tools-colors-widths'
/** The blank Manta note with a stroke near its foot, which a turn to landscape would take off the page, written once. */
function inkBelow() {
  const file = path.join(unknownFolder, 'Ink below.note')
  if (fs.existsSync(file)) return file
  const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
  reader.open(sample('blank').bytes)
  const ink = (x, y) => ({ kind: 'stroke', points: [[x, y], [x + 600, y + 80]], penColor: 0, thickness: 400 })
  fs.writeFileSync(file, reader.copy([{ key: 'ink', target: reader.target(0, []), effect: null, insert: [ink(200, 300), ink(300, 2300)] }]).bytes)
  return file
}

/** Insert's Pages with Background once the reader answered, and not dimmed (#340). */
const BACKGROUNDS_READY = "!document.querySelector('#insert-menu [data-insert=backgrounds]').hasAttribute('aria-busy') && document.querySelector('#insert-menu [data-insert=backgrounds]').getAttribute('aria-disabled') === 'false'"
/** Every preview of the dialog is drawn. */
const PREVIEWS_SHOWN = "[...document.querySelectorAll('#backgrounds-list img')].every((one) => one.complete && one.naturalWidth > 0)"

/** The note of TURNS with its first page turned to landscape, beside which no new page is measured yet (#340), written once. */
function turnedNote() {
  const file = path.join(unknownFolder, 'Turned.note')
  if (fs.existsSync(file)) return file
  const reader = new Reader(new WebAssembly.Module(fs.readFileSync(path.join(extension, 'page-reader.wasm'))))
  reader.open(sample(TURNS).bytes)
  fs.writeFileSync(file, reader.turn(0).bytes)
  return file
}

/**
 * The pictures Pages with Background picks (#340), written once in a folder of their own: a page of printed lines, a
 * color chart, a file that is no picture, and the 60 pages of a long run.
 */
function backgroundPictures() {
  const folder = path.join(unknownFolder, 'pictures')
  if (fs.existsSync(folder)) return folder
  fs.mkdirSync(folder)
  const printed = (x, y) => (x > 90 && x < 1110 && y > 120 && y % 56 < 18 && (x + Math.floor(y / 56) * 97) % 340 < 300 ? [40, 40, 40] : [246, 240, 228])
  fs.writeFileSync(path.join(folder, 'Reading.png'), png(1200, 1600, printed))
  fs.writeFileSync(path.join(folder, 'Chart.png'), png(1600, 900, (x, y) => [Math.round(255 * x / 1600), Math.round(255 * y / 900), 160]))
  fs.writeFileSync(path.join(folder, 'Notes.png'), 'not a picture')
  const page = png(600, 800, (x, y) => (y % 40 < 6 && x > 60 && x < 540 ? [60, 60, 60] : [255, 255, 255]))
  for (let at = 0; at < 60; at += 1) fs.writeFileSync(path.join(folder, `Page ${at + 1}.png`), page)
  return folder
}

/** Insert's Pages with Background chosen, and `names` of backgroundPictures picked in the system's dialog (#340). */
async function pickBackgrounds(page, names) {
  const folder = backgroundPictures()
  await page.evaluate("document.getElementById('insert').click()")
  await page.until(`document.getElementById('insert-menu').matches(':popover-open') && ${BACKGROUNDS_READY}`)
  await page.evaluate("document.querySelector('#insert-menu [data-insert=backgrounds]').click()")
  const { result } = await page.send('Runtime.evaluate', { expression: "document.getElementById('backgrounds-file')" })
  await page.send('DOM.setFileInputFiles', { files: names.map((name) => path.join(folder, name)), objectId: result.objectId })
  await page.until("document.getElementById('backgrounds').open")
}

/** Editing on, then one picture picked and added after the page in view (#340). */
async function addBackgrounds(page) {
  await page.evaluate("import('./editing.js').then(({ turnOnEditing }) => turnOnEditing())")
  await pickBackgrounds(page, ['Reading.png'])
  await page.until("document.getElementById('backgrounds-progress').hidden")
  await page.evaluate("document.getElementById('backgrounds-go').click()")
}

/** Editing on, then the Edit menu's Turn Page chosen, on the page in view (#341). */
async function turnChosen(page) {
  await page.evaluate("import('./editing.js').then(({ turnOnEditing }) => turnOnEditing())")
  await page.evaluate("document.getElementById('edit').click()")
  await page.until("document.getElementById('edit-menu').matches(':popover-open') && !document.querySelector('#edit-menu [data-command=turnPage]').hasAttribute('aria-busy') && document.querySelector('#edit-menu [data-command=turnPage]').getAttribute('aria-disabled') === 'false'")
  await page.evaluate("document.querySelector('#edit-menu [data-command=turnPage]').click()")
}

/**
 * Opens a sample as a note of the stand-in of test/fake-destination.js, which holds its bytes and replaces them whole
 * (#341), with `plan` as the stand-in's plan.
 */
function openHeldNote(name, plan = {}) {
  return async (page) => {
    await open(name)(page)
    await page.until(kept(1))
    await page.evaluate(`(async () => {
      const [{ answer, transaction }, fake] = await Promise.all([import('./store.js'), import('./destinations.js')])
      const note = await transaction(['notes'], 'readwrite', async ({ notes }) => {
        const [one] = await answer(notes.getAll())
        await answer(notes.put({ ...one, route: 'fake', where: 'Note/Tests/' + one.name }))
        return one
      })
      await fake.plan(${JSON.stringify(plan)})
      await fake.hold(new Uint8Array(await note.copy.arrayBuffer()))
    })()`)
    await page.reload("document.querySelector('#kept .kept-note')")
    await page.evaluate("document.querySelector('#kept .kept-note').click()")
    await page.until(`document.getElementById('name').textContent === '${name}.note' && ${drawn}`)
  }
}

/** Opens a sample as a note of the tablet, which Ink Pages can edit: from the list, as CLOCK forgets the note read last. */
function openTabletNote(name) {
  return async (page) => {
    await open(name)(page)
    await page.until(kept(1))
    await page.evaluate(`import('./store.js').then(({ answer, transaction }) => transaction(['notes'], 'readwrite', async ({ notes }) => {
      const [note] = await answer(notes.getAll())
      await answer(notes.put({ ...note, route: 'tablet', where: 'Note/Tests/' + note.name }))
    }))`)
    await page.reload("document.querySelector('#kept .kept-note')")
    await page.evaluate("document.querySelector('#kept .kept-note').click()")
    await page.until(`document.getElementById('place').textContent.endsWith('On the Tablet') && ${drawn}`)
  }
}

/**
 * The middle of the second element selected, the picture of the sample `content`, in the view: brought into it first,
 * so a press there lands on the picture and not on what is under the pages.
 */
const pictureMiddle = (page) => page.evaluate(`(() => {
  const box = document.querySelectorAll('.chosen .box')[1]
  box.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  const { left, top, width, height } = box.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
})()`)

/**
 * Opens a sample, makes it a note of the tablet with `edits`, [state, reason] each, and `events`, oldest first,
 * a minute apart, then waits for the status line; `list` opens the recent sends.
 */
function syncing({ edits, events, list = false, route = 'tablet', held = false, discard = false }) {
  return async (page) => {
    await open(WITH_WORDS)(page)
    await page.until(kept(1))
    await page.evaluate(`(async () => {
      const [library, { answer, transaction }, sync] = await Promise.all([import('./library.js'), import('./store.js'), import('./sync.js')])
      const [note] = await library.listNotes()
      const start = Date.now() - ${events.length} * 60_000
      await transaction(['notes', 'edits', 'events'], 'readwrite', async (stores) => {
        await answer(stores.notes.put({ ...(await answer(stores.notes.get(note.id))), route: '${route}',
          where: ${route === 'tablet' ? "'Note/Tests/' + note.name" : 'null'} }))
        for (const [state, reason] of ${JSON.stringify(edits)}) {
          await answer(stores.edits.add({ key: crypto.randomUUID(), note: note.id, base: note.hash, target: null, change: {},
            made: Date.now(), state, backup: null, reason }))
        }
        for (const [at, kind] of ${JSON.stringify(events)}.entries()) {
          await sync.record(stores, { note: note.id, route: 'tablet', kind, reason: kind === 'refused' ? 'changed' : null }, start + at * 60_000)
        }
      })
      if (${held}) await library.markDownloaded(note.id, (await transaction(['edits'], 'readonly', ({ edits }) => answer(edits.getAll()))).map(({ key }) => key))
      sync.announce()
    })()`)
    await page.until("!document.getElementById('sync-state').hidden")
    if (list) {
      await page.evaluate("document.getElementById('sync-state').click()")
      await page.until("document.getElementById('sync-events').matches(':popover-open')")
    }
    if (discard) {
      await page.evaluate("document.querySelector('#sync-edits li button').click()")
      await page.until("document.querySelector('#sync-edits li .said')")
    }
  }
}

async function openSettings(page) {
  await page.evaluate("document.getElementById('open-settings').click()")
  await page.until("document.body.dataset.view === 'settings' && document.querySelector('#connections li .controls')")
}

/** The row of Supernote Cloud in Settings. */
const CLOUD_ROW = "document.getElementById('connection-cloud-status').closest('li')"

/** Types the stand-in's email and `password` into the cloud's sheet, and submits it. */
async function answerCloud(page, password) {
  await page.evaluate(`document.getElementById('setup-field').value = '${EMAIL}'; document.getElementById('setup-secret').value = '${password}'`)
  await page.evaluate("document.getElementById('setup-go').click()")
}

/**
 * The build with Supernote Cloud's sites allowed at install, in a folder the run removes: Brave's own
 * question cannot be answered headless, and it answers at once for a site allowed. Nothing else changes.
 */
function allowedCopy(build) {
  const copy = path.join(unknownFolder, 'extension')
  fs.cpSync(build, copy, { recursive: true })
  const manifest = JSON.parse(fs.readFileSync(path.join(copy, 'manifest.json'), 'utf8'))
  manifest.host_permissions = manifest.optional_host_permissions
  delete manifest.optional_host_permissions
  fs.writeFileSync(path.join(copy, 'manifest.json'), JSON.stringify(manifest))
  return copy
}

/** The screens drawn on the stand-in connection (#504). */
const STAND_IN = ['send', 'send-taken', 'turning', 'turned', 'backgrounds-adding', 'backgrounds-added']

/** Opens Export Notes over the library. */
async function exportDialog(page) {
  await page.evaluate("document.getElementById('export-notes').click()")
  await page.until("document.getElementById('export').open && document.querySelectorAll('#export-list li').length > 0")
}

/** The library of the stand-in: one kept note, and a list of two notes in two folders, one named as the kept one. */
async function sendReady(page) {
  await page.evaluate(`(async () => {
    const [library, fake] = await Promise.all([import('./library.js'), import('./destinations.js')])
    await fake.plan({ folder: 'Note/', heldAt: 'Note/Garden.note',
      listed: [{ where: 'Note/Garden.note', name: 'Garden' }, { where: 'Note/Work/Plan.note', name: 'Plan' }] })
    await library.keepNote({ name: 'Garden.note', copy: new Blob([new Uint8Array([1, 2, 3])]), hash: '${'0'.repeat(64)}', words: [[]] })
  })()`)
  await page.reload("document.querySelector('#kept li .send') !== null")
}

/** Keeps a pairing to 192.168.1.20 with no keys, on or off, and opens the page again. */
async function keepPairing(page, off) {
  await page.evaluate(`import('./store.js').then((store) => store.transaction(['tablets'], 'readwrite', ({ tablets }) =>
    store.answer(tablets.put({ route: 'tablet', host: '192.168.1.20', port: 53318, made: Date.UTC(2026, 11, 23, 12, 11), counter: 0, off: ${off} }))))`)
  await page.reload()
}

/**
 * How long one screen may take to come, in ms: a few waits of the driver, of 20 s each. A question to the page
 * that never answers, such as an edit that waits for a click, would leave Brave waiting with nothing said.
 */
const SCREEN_WAIT = 90_000

/** `reaching`, or a failure that names the screen and its width, at once or after SCREEN_WAIT. */
async function bounded(reaching, screen) {
  let timer
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`did not come within ${SCREEN_WAIT / 1000} s`)), SCREEN_WAIT)
  })
  try {
    await Promise.race([reaching, late])
  } catch (error) {
    throw new Error(`renders: the screen ${screen} failed: ${error.message}`, { cause: error })
  } finally {
    clearTimeout(timer)
  }
}

assert.deepEqual(Object.keys(STATES), SCREENS, 'renders.mjs and screens.mjs name other screens')
const { RENDER_EVIDENCE: folder, INK_PAGES_EXTENSION: extension } = process.env
if (!folder || !extension) throw new Error('set RENDER_EVIDENCE and INK_PAGES_EXTENSION')
const args = process.argv.slice(2)
const since = args.includes('--since') ? args[args.indexOf('--since') + 1] : null
if (args.includes('--since') && !since) throw new Error('--since needs a Git revision')
const forStore = args.includes('--store')
const approve = args.includes('--approve')
const check = approve || args.includes('--check')
if (forStore && (check || since)) throw new Error('--store draws the store\'s screenshots only')
const named = args.filter((arg, at) => !arg.startsWith('--') && args[at - 1] !== '--since')
const unknown = named.filter((state) => !STATES[state])
if (unknown.length > 0) throw new Error(`no screen named ${unknown.join(', ')}; the screens: ${SCREENS.join(', ')}`)
let wanted = forStore ? STORE_STATES : named.length > 0 ? named : SCREENS
if (since) {
  const { draw, skip, quiet } = affected(changedSince(since))
  const byWhy = Map.groupBy(draw, ({ why }) => why)
  for (const [why, screens] of byWhy) console.log(`renders: draws ${screens.map(({ screen }) => screen).join(', ')}, as ${why} changed`)
  if (skip.length > 0) console.log(`renders: skips ${skip.join(', ')}: no file changed since ${since} can change them`)
  if (quiet.length > 0) console.log(`renders: changes no screen: ${quiet.join(', ')}`)
  wanted = draw.map(({ screen }) => screen).filter((screen) => named.length === 0 || named.includes(screen))
} else if (!forStore) {
  console.log(`renders: draws ${named.length > 0 ? named.join(', ') : 'every screen'}: ${named.length > 0 ? 'named' : 'no --since'}`)
}

const problems = []
let compared = 0
let fonts
// Supernote Cloud's stand-in on this computer, and Brave told to find the cloud's hosts there only (#363).
const cloud = new FakeCloud()
const served = await cloud.serve()
const allowed = allowedCopy(extension)
// The screens of Send (#504) need a connection that lists its notes and saves whole ones: the stand-in of
// test/fake-destination.js, in a copy of its own, as the tests drive it, so no other screen changes.
const standIn = path.join(unknownFolder, 'stand-in')
fs.cpSync(allowed, standIn, { recursive: true })
fs.copyFileSync(path.join(import.meta.dirname, 'fake-destination.js'), path.join(standIn, 'destinations.js'))
if (check) {
  // Only fontconfig takes the repository's fonts: Brave on macOS draws text with the system's own (#885).
  if (process.platform !== 'linux') throw new Error('--check and --approve run on Linux only, as CI does')
  const pinned = JSON.parse(fs.readFileSync(path.join(APPROVED, 'approved.json'), 'utf8')).brave
  const version = execFileSync(BRAVE, ['--version'], { encoding: 'utf8' }).match(/\d+\.(\d+\.\d+\.\d+)\s*$/)?.[1]
  if (version !== pinned) {
    throw new Error(`the approved pictures are of Brave ${pinned}, and this is ${version}: run it in the image of ` +
      'validate-ink-pages-wasm.yml after scripts/brave.sh, or approve again with the new one and change approved.json')
  }
  // Brave reads its fonts through fontconfig, which keeps its cache in XDG_CACHE_HOME: here, not in ~.
  fonts = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-fonts-'))
  Object.assign(process.env, { FONTCONFIG_FILE: FONTS, XDG_CACHE_HOME: fonts })
}
try {
  for (const window of forStore ? [STORE] : SIZES) for (const [copy, ofCopy] of [[allowed, false], [standIn, true]]) {
    if (!wanted.some((state) => STAND_IN.includes(state) === ofCopy)) continue
    const page = await drive(copy, { ...window, software: true, args: toStandIn(served.port) })
    try {
      await page.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' })
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK })
      for (const [state, reach] of Object.entries(STATES)) {
        if (!wanted.includes(state) || STAND_IN.includes(state) !== ofCopy) continue
        // A screen that never comes leaves Brave waiting with nothing said: the name says which one.
        console.log(`renders: ${state}, ${window.size}`)
        // Each screen starts with nothing kept, whichever screens were drawn before it.
        await clearData(page)
        await page.reload("document.body.dataset.view === 'start'")
        await bounded(reach(page), `${state}, ${window.size}`)
        // A blinking caret in a field would make the picture differ from run to run.
        await page.evaluate("document.documentElement.style.setProperty('caret-color', 'transparent')")
        for (const dark of forStore ? [false] : [false, true]) {
          await page.appearance(dark)
          const name = `extension-${state}-${dark ? 'dark' : 'light'}-${window.size}.png`
          const shot = await page.shot()
          fs.writeFileSync(path.join(folder, name), shot)
          if (check && !dark) problems.push(...(await page.evaluate(MEASURE)).map((one) => `${state}, ${window.size}: ${one}`))
          if (!check || !MAIN.includes(state) || window.size !== APPROVED_SIZE) continue
          const approved = path.join(APPROVED, name)
          if (approve) fs.writeFileSync(approved, shot)
          const off = fs.existsSync(approved) ? differing(fs.readFileSync(approved), shot) : 'all'
          if (off !== 0) problems.push(`${name}: ${off} pixels differ from ${path.relative(process.cwd(), approved)}`)
          compared += 1
        }
      }
    } finally {
      await page.brave.finish()
    }
  }
} finally {
  if (fonts) fs.rmSync(fonts, { recursive: true, force: true })
  await served.close()
}
if (check) {
  for (const problem of problems) console.error(`renders: ${problem}`)
  console.log(`renders: ${compared} pictures ${approve ? 'approved' : 'compared'}, ${wanted.length} screens measured at ` +
    `${SIZES.length} widths, ${problems.length} problems; the pictures are in ${folder}`)
  if (problems.length > 0) process.exitCode = 1
}

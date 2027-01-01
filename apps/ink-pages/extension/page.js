// The page: opens one note, shows its pages and finds its words (#970). The note is read in worker.js;
// every rule about notes, words and zoom is in the reader. An opened note is kept in the extension's
// own storage, which the first screen lists (#971); nothing is sent. Every edit the page makes goes
// through `edit`, which shows the notice before the first one (#927). A click selects what is on a page, a
// drag moves it, and one menu holds the commands of the bar's Edit and of a right click (#898); the reader
// holds every rule of a selection and a move. One Insert button lists what can be inserted; a picture comes in by
// a pick, a drop or a paste, and lands where the core's one place rule says (#919, #264, #881).
import { showComparison } from './compare.js'
import { COPY, insertedBy } from './copy.js'
import { coverOf, forgetCover } from './covers.js'
import { REFUSED, SIGNED_OUT, STATES } from './connection.js'
import { destinations } from './destinations.js'
import { EDIT_LIMITS } from './edit-limits.js'
import { turnOnEditing } from './editing.js'
import { active, apply, NO_FILTER } from './filters.js'
import { base64 } from './helper-request.js'
import { backupsZip, COMPUTER, keepNote, keepPlace, listNotes, loadIndex, lowSpace, markDownloaded, noteOf, placeOf, removeNote, space, starNote } from './library.js'
import { logFailure } from './log.js'
import { NoteWorker } from './note-worker.js'
import { DISCARDED, discardEdit, editsAhead, EDITING_OFF, editsToCopy, MISSING, MOST_CHANGE, saveEdit, STATE } from './queue.js'
import { PARTS } from './reader.js'
import { replaceNote, SaveError } from './save.js'
import { showSettings, startSettings } from './settings.js'
import { shell } from './shell.js'
import { answer, transaction } from './store.js'
import { $, element, isMac } from './dom.js'
import { startExport } from './exporting.js'
import { sayIn, startHelp } from './helping.js'
import { KEYS, keysShown, pressed, pressedOf } from './keys.js'
import { CHANNEL, downloadState, syncOf, syncState } from './sync.js'
import { noteText } from './export.js'
import { showVersions } from './versions.js'
import { toLandscape, turnEntry, turnPage } from './turning.js'
import { backgroundsEntry, startBackgrounds } from './backgrounds.js'
import { discarded, follow as followQueue, followEdits, made, notDrawn, undoTakes } from './undo.js'

/** The most the browser gives one file's bytes in memory, with room for the reader's own copy. */
const MOST_BYTES = 512 * 1024 * 1024
/** A wait shorter than this, in ms, shows nothing. */
const QUIET_WAIT = 300
/** How long an opening waits for where its note was read last, in ms, before it goes on without it (#515). */
const PLACE_WAIT = 1700
/** How far outside the view a page is still drawn. */
const NEAR = '50% 0%'
/** Display pixels of a thumbnail for each CSS pixel, so that it stays sharp. */
const THUMBNAIL_SCALE = 2
/** Two scroll places closer than this are the same: the browser rounds them. */
const SAME_PLACE = 2
/** How long a saved file's address stays valid, in ms: the download reads it at once. */
const LINK_LIFE = 60_000
const FIT_WIDTH = 'fitWidth'
const FITS = [FIT_WIDTH, 'fitPage']

const [view, side, list, results, headings, stars] = [$('pages'), $('side'), $('list'), $('results'), $('headings'), $('stars')]
const [query, count, zoomMenu, layoutMenu] = [$('query'), $('count'), $('zoom'), $('layout')]
const narrow = matchMedia('(width <= 40rem)')
/** A window wide enough for Two Pages; a narrower one shows one page and keeps the choice (#937). */
const wide = matchMedia('(width > 60rem)')

let openings = 0
let finds = 0
/** The note on screen: its worker, its pages and what Find gave. */
let note = null

const module = WebAssembly.compileStreaming(fetch('page-reader.wasm'))
module.catch((error) => {
  logFailure(error)
  say(COPY.failure('start'))
})

/** Says a sentence where the person looks: under the first screen's words, or in the bar under the note's pages. */
function say(sentence = '') {
  sayIn($('start-notice'), note ? '' : sentence)
  $('bar').hidden = !note || !sentence
  sayIn($('bar-notice'), note ? sentence : '')
}

// MARK: Open

/** Opens a note; `from` is where it was read, its route and, through a connection, its address there (#360). */
async function open(file, from = { route: COMPUTER }) {
  const opening = openings += 1
  const wait = setTimeout(() => { $('opening').textContent = COPY.opening(file.name) }, QUIET_WAIT)
  let worker = null
  try {
    if (file.size > MOST_BYTES) throw Object.assign(new Error('too large'), { kind: 'tooLarge' })
    const compiled = await module.catch(() => { throw Object.assign(new Error('no reader'), { kind: 'start' }) })
    worker = new NoteWorker(compiled)
    const opened = await worker.call('open', file)
    // Where the note was read last (#515). With no answer, or while the library is busy writing another note, it opens
    // at its first page, as a new one.
    const late = new Promise((resolve) => { setTimeout(resolve, PLACE_WAIT) })
    const place = await Promise.race([placeOf({ hash: opened.hash, ...from }), late]).catch(logFailure)
    if (opening !== openings) return worker.end()
    show(file.name, worker, opened, { ...from, place })
    note.kept = keep(file, opened, from)
  } catch (error) {
    worker?.end()
    if (opening === openings) say(COPY.failure(error.kind, file.name, error.check))
  } finally {
    clearTimeout(wait)
    if (opening === openings) $('opening').textContent = ''
  }
}

/**
 * Keeps the opened note in the library; a failure says so over the note, which stays open. An edit made before it
 * ends waits for it through `keptId` (#1010).
 */
async function keep(file, { hash, words }, { route, where }) {
  const shown = note
  try {
    const id = await keepNote({ name: file.name, copy: file, hash, words, route, where })
    // The status line follows the kept note: its edits and its sends are kept by its id (#448).
    if (shown === note) {
      note.id = id
      localStorage.setItem(LAST_NOTE, JSON.stringify({ id, name: file.name }))
      void showSync()
      void followQueue()
      void askChanged()
      notePlace()
      // Little space left is said while this note and its edits still fit (#523), and never over another sentence.
      const low = await lowSpace().catch(() => null)
      if (low !== null && shown === note && $('bar').hidden) say(COPY.lowSpace(low))
    }
  } catch (error) {
    logFailure(error)
    say(COPY.libraryFailure(error.kind, file.name))
  }
  void showLibrary()
}

/**
 * The library's id of `shown`, once the copy `open` keeps is written: an edit made at once after the note opened
 * waits for it, never refused as not kept while the copy is still being written (#1010), and a wait past
 * `QUIET_WAIT` says the note is still opening. Null when it could not be kept. The caller drops the edit when
 * another note opened meanwhile.
 */
async function keptId(shown) {
  let said = false
  const wait = setTimeout(() => {
    said = true
    $('opening').textContent = COPY.opening(shown.name)
  }, QUIET_WAIT)
  try {
    await shown.kept
  } finally {
    clearTimeout(wait)
    if (said && $('opening').textContent === COPY.opening(shown.name)) $('opening').textContent = ''
  }
  return shown.id ?? null
}

/**
 * Asks the open note's connection whether the note changed there since it was read (#363, #965): when it
 * opens and when the page gets the focus, never on a timer, as the cloud refuses its change notice to an
 * extension. A note with edits waiting is the queue's to ask; a question that fails says nothing.
 */
async function askChanged() {
  const shown = note
  const connection = shown?.where !== undefined && destinations[shown.route]
  if (!connection || !shown.id) return
  try {
    const kept = (await listNotes()).find(({ id }) => id === shown.id)
    if (!kept || kept.edits > 0 || !await connection.on()) return
    const now = await connection.look(shown.where)
    if (shown === note && now !== kept.hash) say(COPY.changedThere({ name: shown.name, route: shown.route }))
  } catch (error) {
    logFailure(error)
  }
}

function show(name, worker, { pages, words, steps, check, hash, copyOnly }, { route, where, place }) {
  closeMenu()
  // Its worker ends with no answer, so a print of it ends here (#939).
  printing.close()
  note?.worker.end()
  near.disconnect()
  nearInList.disconnect()
  // A note is edited through a connection that saves, or on this computer, where Download a Copy is how its edits
  // leave (#683, #363); never one the reader cannot write again unchanged (#891).
  const editable = (route === COMPUTER || (Object.hasOwn(destinations, route) && !destinations[route].readOnly)) && !check.problem
  note = {
    name, worker, steps, words, check, route, where, hash, editable, pages: [], places: [], at: -1, page: 0, drawing: false,
    selection: NONE, selectionDrawn: null, elements: new Map(), painted: null, resizable: null, arrangeable: null, saving: false, lifted: null, parts: null, drag: null, copyOnly: Boolean(copyOnly),
    inserting: false, finding: false, headings: null, headingsAsked: false, headingsFailed: false, kept: null,
    going: Promise.resolve(), stop: null,
    stars: null, starsAsked: false, starsFailed: false, starsReads: 0, starsDrawing: 0,
  }
  $('selection-said').textContent = ''
  $('pages-said').textContent = ''
  downloadMenu.querySelector('[data-download=selectedPdf]').hidden = true
  note.pages = pages.map(makePage)
  void showSync()
  document.body.dataset.view = 'reading'
  document.title = COPY.title(name)
  $('name').textContent = $('name').title = name
  // A note the reader cannot write again unchanged says why at once (#891), and so does one whose edits go
  // only into a copy (#923).
  say(check.problem ? COPY.readOnly(check) : editable && copyOnly ? COPY.copyOnly(name) : '')
  view.replaceChildren(...note.pages.map(({ section }) => section))
  list.replaceChildren(...note.pages.map(({ item }) => item))
  headings.replaceChildren()
  stars.replaceChildren()
  zoomMenu.replaceChildren(...[...zoomMenu.options].filter(({ value }) => FITS.includes(value)),
    ...steps.map((step) => element('option', { value: String(step), textContent: COPY.percent(step) })))
  showList(!narrow.matches)
  showSpread(0)
  const zoom = Number(place?.zoom)
  setZoom(FITS.includes(place?.zoom) || (zoom >= steps[0] && zoom <= steps.at(-1)) ? place.zoom : FIT_WIDTH)
  query.value = ''
  clearFind()
  scrollTo(0)
  if (sideView === HEADINGS) void readHeadings()
  if (sideView === STARS) void readStars()
  for (const { section, item } of note.pages) {
    near.observe(section)
    nearInList.observe(item)
  }
  if (place?.page > 0) choose(Math.min(place.page, pages.length - 1))
  view.focus()
}

function makePage({ width, height }, page) {
  const lines = note.words[page]
  const canvas = element('canvas', { width: 0, height: 0 })
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', COPY.page(page))
  const marks = element('div')
  marks.setAttribute('aria-hidden', 'true')
  // The selection on this page (#898), over the found words; a screen reader hears it in `selection-said`.
  const chosen = element('div', { className: 'chosen' })
  chosen.setAttribute('aria-hidden', 'true')
  // The handles of the selection frame (#1011), over the paper's edge, which cuts the selection itself.
  const grips = element('div', { className: 'grips' })
  grips.setAttribute('aria-hidden', 'true')
  const text = element('div', { className: 'unseen' }, ...(lines ?? []).map((line) => element('p', { textContent: line })))
  const sheet = element('div', { className: 'sheet' }, canvas, marks, chosen, grips, text)
  const caption = element('h2')
  const section = element('section', { className: 'page' }, caption, sheet)
  const thumbnail = element('canvas', { width: 0, height: 0 })
  thumbnail.setAttribute('aria-hidden', 'true')
  const button = element('button', { type: 'button', tabIndex: -1 }, thumbnail, element('span', { textContent: String(page + 1) }))
  const remarks = wordsRemarks(lines)
  const made = {
    page, width, height, canvas, marks, chosen, grips, sheet, section, caption, thumbnail, button, remarks, text,
    item: element('li', {}, button), near: false, nearInList: false, drawn: false, pictured: false, failure: null,
    notice: null, version: 0, picked: false,
  }
  for (const node of [section, button]) {
    node.style.setProperty('--width', width)
    node.style.setProperty('--height', height)
  }
  button.addEventListener('click', (event) => pressInList(page, event))
  describe(made)
  return made
}

/** What a page says of its words when it has none, or they were not read. */
const wordsRemarks = (lines) => (lines === null ? [COPY.wordsNotRead] : lines.length === 0 ? [COPY.noWords] : [])

/** Gives a page the words of another copy of its note (#314): the lines a screen reader hears, and what it says of them. */
function setWords(page, lines) {
  const mine = new Set([COPY.wordsNotRead, COPY.noWords])
  page.text.replaceChildren(...(lines ?? []).map((line) => element('p', { textContent: line })))
  page.remarks = [...wordsRemarks(lines), ...page.remarks.filter((one) => !mine.has(one))]
  describe(page)
}

/** A page's caption and its name in the list say the same; its name also says when the list selects it with others (#920). */
function describe({ page, caption, button, remarks, picked }) {
  caption.textContent = [COPY.page(page), ...remarks].join(' · ')
  button.setAttribute('aria-label', [COPY.page(page), ...(picked ? [COPY.pageSelected] : []), ...remarks].join(', '))
  button.title = remarks.join(', ')
}

// MARK: Pages selected (#920)

/** What a press in the page list asks: Shift a range from the anchor, the platform's key one page more or less. */
const pickOf = (event) => (event.shiftKey ? 'range' : (isMac ? event.metaKey : event.ctrlKey) ? 'toggle' : 'only')

/**
 * A click in the page list: with no key it selects that page alone and shows it, as Preview's list does; with Shift or
 * the platform's key it changes the selection and leaves the view where it is.
 */
function pressInList(page, event) {
  const pick = pickOf(event)
  if (pick === 'only') choose(page)
  void pickPages(pick, page)
}

/** Changes the page list's selection by the core's rule, the reader's `pagePick`, and shows it. */
async function pickPages(pick, page = null) {
  const shown = note
  const before = shown.picked ?? { pageCount: shown.pages.length, pages: [shown.page], anchor: shown.page }
  const picked = await shown.worker.call('pagePick', before, pick, page)
  if (shown === note) showPicked(picked)
}

/**
 * Shows the pages the list selects: each one marked, and named so, only while there are several; the count said; and
 * the export of the selected pages offered.
 */
function showPicked(picked) {
  note.picked = picked
  const many = picked.pages.length > 1
  const on = new Set(many ? picked.pages : [])
  for (const page of note.pages) {
    if (page.picked === on.has(page.page)) continue
    page.picked = on.has(page.page)
    page.button.toggleAttribute('data-picked', page.picked)
    describe(page)
  }
  $('pages-said').textContent = many ? COPY.pagesSelected(picked.pages.length) : ''
  downloadMenu.querySelector('[data-download=selectedPdf]').hidden = !many
}

// MARK: Draw

/** Tells each page whether it is near the view of `root`; only those are drawn, and only those stay drawn. */
function watch(root, node, change) {
  return new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const page = note?.pages.find((one) => one[node] === target)
      if (page) change(page, isIntersecting)
    }
    void draw()
  }, { root, rootMargin: NEAR })
}

const near = watch(view, 'section', (page, isNear) => {
  page.near = isNear
  if (!isNear) release(page)
  mark(page)
})
const nearInList = watch(side, 'item', (page, isNear) => {
  page.nearInList = isNear
  if (!isNear) releaseSmall(page)
})

// A freed canvas is see-through: shown again, an opaque canvas of no size paints black until it is drawn (#937). It
// stays in the page, so a screen reader still gets the page's picture by name.
function release(page) {
  page.canvas.width = page.canvas.height = 0
  page.canvas.dataset.freed = ''
  page.drawn = false
}

// The small pictures out of the list's view are freed too: each takes some megabytes in a wide list (#1045).
function releaseSmall(page) {
  if (!page.pictured) return
  page.thumbnail.width = page.thumbnail.height = 0
  page.thumbnail.dataset.freed = ''
  page.pictured = false
}

/** The width in display pixels of `page`'s small picture now: 0 while the list does not show it. */
const smallWidth = ({ thumbnail }) => Math.round(thumbnail.clientWidth * THUMBNAIL_SCALE)

/**
 * Whether `page`'s small picture is to be drawn: not drawn yet, or drawn for another width of the list (#1045), which
 * then waits for a drag of the list's edge to end.
 */
function wantsSmall(page) {
  const width = smallWidth(page)
  if (width === 0) return false
  return !page.pictured || (page.thumbnail.width !== width && !('sideDragging' in document.body.dataset))
}

/** The page to draw next: one in view, the nearest to the current page first, then a thumbnail. */
function nextToDraw({ pages, page: current }) {
  const nearest = (one, other) => Math.abs(one.page - current) - Math.abs(other.page - current)
  const waiting = pages.filter(({ failure }) => !failure)
  return waiting.filter((page) => page.near && !page.drawn).sort(nearest)[0]
    ?? waiting.filter((page) => page.nearInList && wantsSmall(page)).sort(nearest)[0]
}

/**
 * Draws one page after another, so that the page in view never waits for the ones passed by. A hidden page draws
 * nothing and starts again when it is shown (#902).
 */
async function draw() {
  const drawing = note
  if (!drawing || drawing.drawing || document.hidden) return
  drawing.drawing = true
  for (let page; drawing === note && !document.hidden && (page = nextToDraw(drawing));) {
    // An answer asked for before the page was to be drawn again, from another copy or with other edits ahead, is
    // older than the page: it is dropped and the page drawn again, so the page and its small picture never go back (#508).
    const { version } = page
    try {
      const small = page.nearInList && wantsSmall(page) ? smallWidth(page) : 0
      const drawn = await drawing.worker.call('drawPage', page.page, page.width, page.height, small)
      if (drawing === note && page.version === version) put(page, drawn)
      else for (const one of [drawn.bitmap, drawn.thumbnail]) one?.close()
    } catch (error) {
      if (page.version !== version) continue
      page.failure = error.kind
      page.notice = element('p', { className: 'notice', textContent: COPY.pageFailure(error.kind) })
      page.sheet.append(page.notice)
      page.canvas.remove()
    }
  }
  drawing.drawing = false
}

/**
 * Marks `page` to be drawn again, with its small picture, from what the reader holds now: another copy, or other
 * edits ahead (#314). A drawing on its way is older and is dropped (#508); a page that could not be drawn is tried
 * again, as the new copy may draw.
 */
function drawAgain(page) {
  Object.assign(page, { drawn: false, pictured: false, version: page.version + 1 })
  if (!page.failure) return
  page.failure = null
  page.notice.remove()
  page.sheet.prepend(page.canvas)
}

/** Shows the pictures of `page` that the worker made (#852): the page, and its small picture when asked for; then lets them go. */
function put(page, { bitmap, thumbnail: small, templateMissing }) {
  const { canvas, width, height, thumbnail } = page
  Object.assign(canvas, { width, height })
  delete canvas.dataset.freed
  canvas.getContext('2d', { alpha: false }).drawImage(bitmap, 0, 0)
  bitmap.close()
  page.drawn = true
  // A row that left the list's view while its picture was drawn keeps none (#1045).
  if (small && page.nearInList) {
    delete thumbnail.dataset.freed
    Object.assign(thumbnail, { width: small.width, height: small.height })
    thumbnail.getContext('2d', { alpha: false }).drawImage(small, 0, 0)
    page.pictured = true
  }
  small?.close()
  if (templateMissing && !page.remarks.includes(COPY.templateMissing)) {
    page.remarks.push(COPY.templateMissing)
    describe(page)
  }
  if (!page.near) release(page)
}

// MARK: Move

/** The scroll place this code set last: the page it chose stays the current one there. */
let settled = null
/**
 * What the view shows, kept when the size changes: the page at its top, how far down its sheet (`part`), or how far
 * above it in the page's caption (`over`, in pixels, which do not scale), and its middle across. The sheet, not the
 * whole page, so the first line seen stays when a panel changes the pages' width (#826).
 */
let anchor = { page: 0, part: 0, over: 0, across: 1 / 2 }

function scrollTo(top, left = view.scrollLeft) {
  view.scrollTo({ top, left, behavior: 'instant' })
  settled = view.scrollTop
  keepAnchor()
}

/**
 * Where a page's sheet is in the view's scroll, to a fraction of a pixel (whole pixels,
 * rounded twice, moved the line by more than one).
 */
function sheetBox(page) {
  const box = page.sheet.getBoundingClientRect()
  return { top: box.top - view.getBoundingClientRect().top - view.clientTop + view.scrollTop, height: box.height }
}

function keepAnchor() {
  const top = view.scrollTop
  const shown = note.pages.filter(({ section }) => !section.hidden)
  const page = shown.findLast(({ section }) => section.offsetTop <= top) ?? shown[0]
  if (!page) return
  const sheet = sheetBox(page)
  anchor = {
    page: page.page, part: Math.max(top - sheet.top, 0) / Math.max(sheet.height, 1), over: Math.min(top - sheet.top, 0),
    across: (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth,
  }
}

function restoreAnchor() {
  const page = note?.pages[anchor.page]
  if (!page || view.clientHeight === 0) return
  const sheet = sheetBox(page)
  scrollTo(sheet.top + anchor.over + anchor.part * sheet.height, anchor.across * view.scrollWidth - view.clientWidth / 2)
}

/**
 * The line under the note's name: the page number, «Read-Only» on a note Ink Pages cannot edit, and the note's place.
 * Each is a part of its own, so a narrow window lets the place go first and keeps the page number (#919).
 */
function setCurrent(page) {
  note.page = page
  const parts = COPY.place(page, note.pages.length, note.route, !note.editable)
  $('place').replaceChildren(...parts.map(({ part, words }, at) => element('span', { className: part, textContent: at === 0 ? words : ` · ${words}` })))
  $('place').title = parts.map(({ words }) => words).join(' · ')
  fitPlace()
  select(list, page)
  // A page reached outside the list's selection leaves it, as the core's `PageNavigator` does (#329).
  if (note.picked?.pages.length > 1 && !note.picked.pages.includes(page)) void pickPages('only', page)
  notePlace()
}

let placing = null

/**
 * Keeps where the open note is read, its page and its zoom, for its next opening (#515), once both rested for
 * `QUIET_WAIT`, so a scroll through a note writes once.
 */
function notePlace() {
  clearTimeout(placing)
  const shown = note
  placing = setTimeout(() => {
    if (shown !== note || !shown?.id) return
    keepPlace(shown.id, { page: shown.page, zoom: zoomMenu.value }).catch(logFailure)
  }, QUIET_WAIT)
}

/** The note's place leaves the line when the whole line does not fit beside the bar, before the page number is cut (#919). */
function fitPlace() {
  const line = $('place')
  line.classList.remove('tight')
  if (line.scrollWidth > line.clientWidth) line.classList.add('tight')
}
new ResizeObserver(fitPlace).observe($('place').parentElement)

/** Makes item `index` of a list the current one, and the one the Tab key reaches. */
function select(items, index) {
  for (const button of items.querySelectorAll('[aria-current], [tabindex="0"]')) {
    button.removeAttribute('aria-current')
    button.tabIndex = -1
  }
  const button = items.children[index]?.firstElementChild
  if (!button) return
  button.tabIndex = 0
  button.setAttribute('aria-current', 'true')
  button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function choose(page) {
  closeNarrowList()
  showSpread(page)
  scrollTo(note.pages[page].section.offsetTop)
  setCurrent(page)
  void draw()
}

/** On a narrow window the list covers the pages, so a choice closes it. */
function closeNarrowList() {
  if (!narrow.matches || side.hidden) return
  const hadFocus = side.contains(document.activeElement)
  showList(false)
  if (hadFocus) view.focus()
}

function showList(shown) {
  side.hidden = !shown
  $('toggle').setAttribute('aria-expanded', String(shown))
  // The pictures of the marks wait for the list to show, at its width (#349).
  if (shown && note) void drawStars()
}

// A window made narrow keeps showing the page, not the list that would cover it.
narrow.addEventListener('change', () => { if (note) showList(!narrow.matches) })

view.addEventListener('scroll', () => {
  if (!note || view.clientHeight === 0) return
  if (settled !== null && Math.abs(view.scrollTop - settled) < SAME_PLACE) return
  settled = null
  keepAnchor()
  markSection()
  // In Single Page and Two Pages the page changes only by a turn, never by scrolling inside the spread (#937).
  if (view.dataset.layout !== CONTINUOUS) return
  const middle = view.scrollTop + view.clientHeight / 2
  const page = note.pages.findLast(({ section }) => section.offsetTop <= middle)
  if (page && page.page !== note.page) setCurrent(page.page)
}, { passive: true })

/** The keys that move in a list and in a menu, by their names in keys.js; in the page list Shift selects on the way (#920). */
const ITEM_KEYS = ['nextItem', 'previousItem', 'firstItem', 'lastItem']
const RANGE_KEYS = ['toNextPage', 'toPreviousPage', 'toFirstPage', 'toLastPage']

/** The arrows, Home and End move in a list and show what they reach; Tab leaves it. */
function moveByKeys(items, go) {
  items.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const last = items.children.length - 1
    const at = [...items.children].findIndex((item) => item.contains(document.activeElement))
    const to = [Math.min(at + 1, last), Math.max(at - 1, 0), 0, last][(event.shiftKey ? RANGE_KEYS : ITEM_KEYS).indexOf(pressedOf(event, [...ITEM_KEYS, ...RANGE_KEYS]))]
    if (to === undefined) return
    event.preventDefault()
    items.children[to].firstElementChild.focus()
    if (!narrow.matches) go(to, event)
  })
}
moveByKeys(list, (page, event) => (event.shiftKey ? void pickPages('range', page) : pressInList(page, event)))
// In the page list, Select All selects every page and Escape leaves the page in view alone (#920).
list.addEventListener('keydown', (event) => {
  const selectsAll = pressed(event, 'selectAll')
  const leaves = event.key === 'Escape' && note?.picked?.pages.length > 1
  if (!note || (!selectsAll && !leaves)) return
  event.preventDefault()
  event.stopPropagation()
  void pickPages(selectsAll ? 'all' : 'only', selectsAll ? null : note.page)
})
moveByKeys(results, (index) => showResult(index))
moveByKeys(headings, (index) => showHeading(index))
moveByKeys(stars, (index) => goToStar(index))

// MARK: Headings

/** What the side list shows when Find shows no results: the pages, the note's Headings (#331), or its Stars (#349). */
const [PAGES, HEADINGS, STARS] = ['pages', 'headings', 'stars']
let sideView = PAGES
/**
 * How far under the view's top a Heading lands when it is chosen, as a part of the view's height: the section whose
 * Heading is above that line is the current one.
 */
const HEADING_ROOM = 1 / 12

$('side-view').addEventListener('change', ({ target }) => {
  sideView = target.value
  if (!note) return
  showSide(note.finding)
  if (sideView === HEADINGS && !note.headingsAsked) void readHeadings()
  if (sideView === STARS && !note.starsAsked) void readStars()
})

/**
 * Reads the note's Headings from the reader and lists them, each indented by its level, with its recognized words or
 * else the picture of its handwriting. Read again when the reader holds another copy of the note, so the list follows a
 * changed note and its current section stays marked.
 */
async function readHeadings() {
  const shown = note
  shown.headingsAsked = true
  const read = await shown.worker.call('headings').catch(() => null)
  if (shown !== note) return
  shown.headings = read ?? []
  shown.headingsFailed = read === null
  headings.replaceChildren(...shown.headings.map(makeHeading))
  showSide(shown.finding)
  markSection()
}

function makeHeading({ page, level, box, words }, index) {
  const shown = note
  const label = words === null ? element('canvas', { width: 0, height: 0 }) : element('span', { className: 'line', textContent: words })
  const button = element('button', { type: 'button', tabIndex: -1 }, label, element('span', { className: 'on', textContent: COPY.page(page) }))
  button.setAttribute('aria-label', COPY.heading(level, words, page))
  button.style.setProperty('--level', level)
  button.addEventListener('click', () => {
    closeNarrowList()
    showHeading(index)
  })
  if (words === null) {
    label.setAttribute('aria-hidden', 'true')
    label.style.setProperty('--width', box.right - box.left)
    label.style.setProperty('--height', box.bottom - box.top)
    shown.worker.call('headingPicture', index).then(({ rgba }) => {
      const [width, height] = [box.right - box.left, box.bottom - box.top]
      Object.assign(label, { width, height })
      label.getContext('2d', { alpha: false }).putImageData(new ImageData(rgba, width, height), 0, 0)
    }, () => { label.title = COPY.headingsFailed })
  }
  return element('li', {}, button)
}

/** Where Heading `heading`'s top is in the view's scroll, in CSS pixels. */
function headingTop({ page, box }) {
  const { sheet, width } = note.pages[page]
  return sheet.offsetTop + box.top * sheet.clientWidth / width
}

/** Shows Heading `index` near the top of the view, and marks it as the current section. */
function showHeading(index) {
  const heading = note.headings?.[index]
  if (!heading) return
  showSpread(heading.page)
  scrollTo(headingTop(heading) - view.clientHeight * HEADING_ROOM)
  setCurrent(heading.page)
  // Chosen, it is the current section, also where the view cannot scroll it up to the line: near the note's end.
  select(headings, index)
  void draw()
}

/** Marks the section being read: the last Heading above the reading line. Before the first, Tab still reaches the list. */
function markSection() {
  if (!note?.headings?.length) return
  const line = view.scrollTop + view.clientHeight * HEADING_ROOM + SAME_PLACE
  const current = note.headings.findLastIndex((heading) => !note.pages[heading.page].section.hidden && headingTop(heading) <= line)
  select(headings, current)
  if (current < 0) headings.firstElementChild.firstElementChild.tabIndex = 0
}

// MARK: Stars

/**
 * Reads the note's five-star marks from the reader and lists them, each with its page and the picture of the band of
 * the page it marks (#349). Read again when the reader holds another copy of the note; an older read then ends.
 */
async function readStars() {
  const shown = note
  shown.starsAsked = true
  const asked = ++shown.starsReads
  const read = await shown.worker.call('stars').catch(() => null)
  if (shown !== note || asked !== shown.starsReads) return
  shown.stars = read ?? []
  shown.starsFailed = read === null
  // The mark chosen stays chosen in the new copy's list while there is one at its place.
  const current = [...stars.children].findIndex((item) => item.firstElementChild.hasAttribute('aria-current'))
  stars.replaceChildren(...shown.stars.map(makeStar))
  if (current >= 0 && current < shown.stars.length) select(stars, current)
  else if (shown.stars.length > 0) stars.firstElementChild.firstElementChild.tabIndex = 0
  showSide(shown.finding)
}

/**
 * Draws the pictures of the listed marks not drawn yet, one after another, at the list's width now, so a note of many
 * marks draws no page twice at once. A list not shown has no width: nothing is drawn until it shows, never a picture
 * as wide as the page. A newer call, or a newer list, ends an older one, so no old answer reaches the new list (#349).
 */
async function drawStars() {
  const shown = note
  const drawing = ++shown.starsDrawing
  const ended = () => shown !== note || drawing !== shown.starsDrawing
  for (const [index, item] of [...stars.children].entries()) {
    const canvas = item.querySelector('canvas')
    if (canvas.width > 0 || canvas.title) continue
    const width = Math.round(canvas.clientWidth * THUMBNAIL_SCALE)
    if (width === 0) return
    const drawn = await shown.worker.call('starPicture', index, shown.stars[index].line, width).catch(() => null)
    if (ended()) {
      drawn?.bitmap.close()
      return
    }
    if (!drawn) {
      canvas.title = COPY.starsFailed
      continue
    }
    Object.assign(canvas, { width: drawn.bitmap.width, height: drawn.bitmap.height })
    canvas.getContext('2d', { alpha: false }).drawImage(drawn.bitmap, 0, 0)
    drawn.bitmap.close()
  }
}

function makeStar({ page, line, words }, index) {
  const canvas = element('canvas', { width: 0, height: 0 })
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.setProperty('--width', line.right - line.left)
  canvas.style.setProperty('--height', line.bottom - line.top)
  const button = element('button', { type: 'button', tabIndex: -1 }, canvas, element('span', { className: 'on', textContent: COPY.page(page) }))
  button.setAttribute('aria-label', COPY.starMark(words, page))
  button.addEventListener('click', () => {
    closeNarrowList()
    goToStar(index)
  })
  return element('li', {}, button)
}

/** Shows mark `index` near the top of the view, the line it marks in sight, and makes it the current one. */
function goToStar(index) {
  const star = note.stars?.[index]
  if (!star) return
  showSpread(star.page)
  scrollTo(headingTop({ page: star.page, box: star.line }) - view.clientHeight * HEADING_ROOM)
  setCurrent(star.page)
  select(stars, index)
  void draw()
}

// MARK: Layout

const [CONTINUOUS, SINGLE, TWO] = ['continuous', 'single', 'two']
const LAYOUTS = [CONTINUOUS, SINGLE, TWO]
/** The record of the store `settings` that keeps the view of the pages (#937). */
const LAYOUT = 'layout'

/** The pages shown together around page `page`: every page in Continuous, else the spread that holds it. */
function spreadOf(page) {
  const { length } = note.pages
  if (layoutMenu.value === CONTINUOUS) return { first: 0, last: length - 1, across: 1 }
  const across = layoutMenu.value === TWO && wide.matches ? 2 : 1
  const first = page - page % across
  return { first, last: Math.min(first + across, length) - 1, across }
}

/**
 * Shows the spread that holds page `page` and hides the other pages, so the keys, the page number, Find and the
 * Headings reach a page only through it (#937).
 */
function showSpread(page) {
  const { first, last, across } = spreadOf(page)
  view.dataset.layout = layoutMenu.value
  view.dataset.across = String(across)
  for (const { section, page: at } of note.pages) section.hidden = at < first || at > last
}

/**
 * Turns to the spread before (`by` -1) or after (1), or with `to` to the one of that page; its top is shown, or its
 * end with `atEnd`, as Page Up goes back. False when there is no such spread.
 */
/** When the last turn was, so that one flick of the wheel turns one spread, not every one it keeps scrolling past. */
let turnedAt = -Infinity
/** The time after a turn in which the wheel does not turn again. */
const WHEEL_REST = 620

function turn(by, { to = null, atEnd = false } = {}) {
  const { first, last } = spreadOf(note.page)
  const page = to ?? (by > 0 ? last + 1 : first - 1)
  if (page < 0 || page >= note.pages.length || spreadOf(page).first === first) return false
  showSpread(page)
  const start = spreadOf(page).first
  scrollTo(atEnd ? view.scrollHeight - view.clientHeight : note.pages[start].section.offsetTop)
  setCurrent(start)
  // The line under the name is not read out when it changes; a turn says the new place (#937).
  $('place-said').textContent = $('place').title
  turnedAt = performance.now()
  void draw()
  return true
}

/** Changes the view of the pages and keeps it; the page in view stays (#937). */
function setLayout(value) {
  layoutMenu.value = value
  if (note) {
    const { page } = note
    showSpread(page)
    scrollTo(note.pages[page].section.offsetTop)
    setCurrent(page)
    void draw()
  }
}

async function readLayout() {
  const kept = await transaction(['settings'], 'readonly', ({ settings }) => answer(settings.get(LAYOUT)))
  if (LAYOUTS.includes(kept?.value) && layoutMenu.value === CONTINUOUS && !layoutMenu.dataset.chosen) setLayout(kept.value)
}

layoutMenu.addEventListener('change', () => {
  layoutMenu.dataset.chosen = ''
  setLayout(layoutMenu.value)
  transaction(['settings'], 'readwrite', ({ settings }) => answer(settings.put({ name: LAYOUT, value: layoutMenu.value })))
    .catch(logFailure)
})
// A window made narrower than Two Pages needs shows one page, and two again when it widens; the choice stays.
wide.addEventListener('change', () => { if (note) setLayout(layoutMenu.value) })

// MARK: List width

/** The record of the store `settings` that keeps the width the person dragged the list to, in CSS pixels (#826). */
const SIDE_WIDTH = 'sideWidth'
/** The narrowest list, in rem, where a small page and its number still show whole. */
const THINNEST_SIDE = 10
/** The widest list, in rem; `sideLimits` and CSS also keep it at most half the panes. */
const WIDEST_SIDE = 30
/** How far one press of an arrow key on the list's edge moves it, in rem. */
const SIDE_STEP = 1
const edge = $('side-edge')
const panes = side.parentElement

/** The list's limits now, in pixels: never wider than half the panes, so the page keeps the larger part. */
function sideLimits() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  const least = THINNEST_SIDE * rem
  // Before a note opens the panes are not laid out, and the window stands for them.
  return { least, most: Math.max(least, Math.min(WIDEST_SIDE * rem, (panes.clientWidth || innerWidth) / 2)), rem }
}

/**
 * Holds the chosen row of the list, or else its first row in view, while the list's width, and so the height of its
 * rows, changes (#1045): the returned step scrolls the list so that the row is where it was.
 */
function holdRow() {
  const shown = side.getBoundingClientRect()
  const inView = (row) => {
    const { top, bottom } = row.getBoundingClientRect()
    return bottom > shown.top && top < shown.bottom
  }
  const chosen = side.querySelector('ol:not([hidden]) [aria-current]')?.parentElement
  const row = chosen && inView(chosen) ? chosen : [...side.querySelectorAll('ol:not([hidden]) > li')].find(inView)
  if (!row) return () => {}
  const at = row.getBoundingClientRect().top
  return () => { side.scrollTop += row.getBoundingClientRect().top - at }
}

/**
 * Gives the list `width` pixels, within its limits, and says the width on its edge; the page in view stays (#826),
 * and `putBack` keeps the list's row where it was.
 */
function setSideWidth(width, putBack = holdRow()) {
  const { least, most } = sideLimits()
  const shown = Math.round(Math.min(Math.max(width, least), most))
  panes.style.setProperty('--side', `${shown}px`)
  putBack()
  sayWidth()
  return shown
}

/**
 * Says on the edge the width the list has now, which a narrower window can make less than the one kept, in pixels
 * and as a part of the panes: a bare pixel count means little when heard.
 */
function sayWidth() {
  const { least, most } = sideLimits()
  const now = Math.round(side.getBoundingClientRect().width)
  if (now === 0) return
  edge.setAttribute('aria-valuemin', String(Math.round(least)))
  edge.setAttribute('aria-valuemax', String(Math.round(most)))
  edge.setAttribute('aria-valuenow', String(now))
  edge.setAttribute('aria-valuetext', `${Math.round((100 * now) / (panes.clientWidth || innerWidth))}%`)
}
// The small pages are drawn again at a new width of the list, after a drag only once it ends (#1045).
const sayer = new ResizeObserver(() => {
  sayWidth()
  void draw()
})
sayer.observe(side)
sayer.observe(panes)

function keepSideWidth(width) {
  transaction(['settings'], 'readwrite', ({ settings }) => answer(settings.put({ name: SIDE_WIDTH, value: width })))
    .catch(logFailure)
}

async function readSideWidth() {
  const kept = await transaction(['settings'], 'readonly', ({ settings }) => answer(settings.get(SIDE_WIDTH)))
  if (Number.isFinite(kept?.value) && !edge.dataset.dragging) setSideWidth(kept.value)
}

edge.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return
  event.preventDefault()
  edge.setPointerCapture(event.pointerId)
  const start = { x: event.clientX, width: side.getBoundingClientRect().width }
  let width = start.width
  // One row for the whole drag, so rounding never adds up.
  const putBack = holdRow()
  edge.dataset.dragging = ''
  document.body.dataset.sideDragging = ''
  const follow = (moved) => { width = setSideWidth(start.width + moved.clientX - start.x, putBack) }
  const end = () => {
    edge.removeEventListener('pointermove', follow)
    delete edge.dataset.dragging
    delete document.body.dataset.sideDragging
    keepSideWidth(width)
    void draw()
  }
  edge.addEventListener('pointermove', follow)
  edge.addEventListener('lostpointercapture', end, { once: true })
})

// The window splitter's keys: the arrows by one step, Home to the narrowest and End to the widest.
edge.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const { least, most, rem } = sideLimits()
  const now = side.getBoundingClientRect().width
  const to = { narrower: now - SIDE_STEP * rem, wider: now + SIDE_STEP * rem, firstItem: least, lastItem: most }[pressedOf(event, ['narrower', 'wider', 'firstItem', 'lastItem'])]
  if (to === undefined) return
  event.preventDefault()
  keepSideWidth(setSideWidth(to))
})

/**
 * The keys of Single Page and Two Pages: Page Down and Page Up turn at the end of the spread's scroll, Space too,
 * the Right and Left arrows turn when nothing is selected and the spread does not scroll across, and Home and End go
 * to the first and last page. A field, a list, a menu and a dialog keep their keys.
 */
addEventListener('keydown', (event) => {
  if (!note || event.defaultPrevented || document.body.dataset.view !== 'reading' || view.dataset.layout === CONTINUOUS) return
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || document.querySelector(OVERLAY)) return
  if (!event.target.closest || event.target.closest('input, select, textarea, button, [contenteditable], ol, ul, [role=menu]')) return
  const atBottom = view.scrollTop + view.clientHeight >= view.scrollHeight - SAME_PLACE
  const atTop = view.scrollTop <= SAME_PLACE
  const across = view.scrollWidth > view.clientWidth + SAME_PLACE
  const free = note.selection.page === null && !across
  const way = pressedOf(event, ['nextPage', 'previousPage', 'firstPage', 'lastPage'])
  // An arrow turns only while it has nothing else to do; Page Down, Page Up and Space scroll the spread first.
  const arrow = event.key.startsWith('Arrow')
  const turned = way === 'nextPage' && (arrow ? free : atBottom) ? turn(1)
    : way === 'previousPage' && (arrow ? free : atTop) ? turn(-1, arrow ? {} : { atEnd: true })
    : way === 'firstPage' ? turn(-1, { to: 0 })
    : way === 'lastPage' ? turn(1, { to: note.pages.length - 1 })
    : false
  if (turned) event.preventDefault()
})

// The wheel and a trackpad turn too, past the top or the end of the spread, as Preview does: with no bar, a mouse
// or a touch would else turn only through the list (#937).
view.addEventListener('wheel', (event) => {
  if (!note || view.dataset.layout === CONTINUOUS || event.ctrlKey || event.metaKey) return
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || performance.now() - turnedAt < WHEEL_REST) return
  const atBottom = view.scrollTop + view.clientHeight >= view.scrollHeight - SAME_PLACE
  const atTop = view.scrollTop <= SAME_PLACE
  if (event.deltaY > 0 && atBottom) turn(1)
  else if (event.deltaY < 0 && atTop) turn(-1, { atEnd: true })
}, { passive: true })

/** How far a sideways swipe goes past the edge of the spread before it turns, in CSS pixels: more than a hand's shake. */
const SWIPE = 40
/** The pause after which a sideways scroll starts anew: half the rest after a turn. */
const SWIPE_ENDS = WHEEL_REST / 2
let swiped = { by: 0, at: -Infinity }

// A sideways swipe past the edge turns in Single Page and Two Pages (#518). At an edge it is taken in every view, so
// Brave's own swipe never goes Back from the note; `overscroll-behavior` in page.css says the same to a touch.
view.addEventListener('wheel', (event) => {
  if (!note || event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
  const atEdge = event.deltaX > 0 ? view.scrollLeft + view.clientWidth >= view.scrollWidth - SAME_PLACE : view.scrollLeft <= SAME_PLACE
  const now = performance.now()
  const goesOn = now - swiped.at < SWIPE_ENDS && Math.sign(swiped.by) === Math.sign(event.deltaX)
  swiped = { by: (goesOn ? swiped.by : 0) + event.deltaX, at: now }
  if (!atEdge) {
    swiped.by = 0 // it scrolls the spread across first
    return
  }
  event.preventDefault()
  if (view.dataset.layout === CONTINUOUS || Math.abs(swiped.by) < SWIPE || now - turnedAt < WHEEL_REST) return
  swiped.by = 0
  turn(Math.sign(event.deltaX))
}, { passive: false })

// MARK: Zoom

function setZoom(value) {
  const step = FITS.includes(value) ? null : Number(value)
  zoomMenu.querySelector('[data-pinched]')?.remove()
  if (step !== null && !note.steps.includes(step)) {
    // A size between two steps, from a pinch (#518), in its place in the list while it is shown.
    const between = element('option', { value: String(step), textContent: COPY.percent(step) })
    between.dataset.pinched = ''
    zoomMenu.insertBefore(between, [...zoomMenu.options].find((option) => Number(option.value) > step) ?? null)
  }
  zoomMenu.value = String(value)
  view.dataset.zoom = step === null ? value : 'steps'
  view.style.setProperty('--unit', `${(step ?? 1) / devicePixelRatio}px`)
  const { steps } = note
  const ends = [
    [$('smaller'), step === steps[0], COPY.smallest(steps[0]), COPY.zoomOut],
    [$('larger'), step === steps.at(-1), COPY.largest(steps.at(-1)), COPY.zoomIn],
  ]
  for (const [button, atEnd, why, title] of ends) {
    button.setAttribute('aria-disabled', String(atEnd))
    button.title = atEnd ? why : title
    button.setAttribute('aria-label', button.title)
  }
  restoreAnchor()
  notePlace()
}

/** The magnification the current page shows at, 1 being a page pixel for each display pixel. */
function magnification() {
  const { sheet, width } = note.pages[note.page]
  return FITS.includes(zoomMenu.value) ? sheet.clientWidth * devicePixelRatio / width : Number(zoomMenu.value)
}

/** The pinch not drawn yet: how many times larger, and the point between the fingers; null when there is none. */
let pinched = null
/** The change of size one unit of a pinch's wheel gives, as Brave makes that wheel from the fingers. */
const PINCH_UNIT = 1 / 100
/** The most one wheel event changes the size by, so a notch of a mouse with Control is no jump. */
const PINCH_MOST = 25

/** Makes the pages `factor` times larger around `x`, `y` of the window, once a frame however many events come. */
function pinch(factor, x, y) {
  if (pinched) {
    pinched = { factor: pinched.factor * factor, x, y }
    return
  }
  pinched = { factor, x, y }
  requestAnimationFrame(() => {
    const asked = pinched
    pinched = null
    if (note) zoomAround(magnification() * asked.factor, asked.x, asked.y)
  })
}

/** Zooms to `value`, within the first and the last step, with the point `x`, `y` of the window on the same place of its page. */
function zoomAround(value, x, y) {
  const { steps, pages } = note
  const shown = pages.filter(({ section }) => !section.hidden)
  const away = ({ sheet }) => {
    const { left, top, right, bottom } = sheet.getBoundingClientRect()
    return Math.hypot(Math.max(left - x, x - right, 0), Math.max(top - y, y - bottom, 0))
  }
  const { sheet } = shown.reduce((nearest, page) => (away(page) < away(nearest) ? page : nearest))
  const before = sheet.getBoundingClientRect()
  setZoom(Math.min(Math.max(value, steps[0]), steps.at(-1)))
  const after = sheet.getBoundingClientRect()
  scrollTo(view.scrollTop + after.top + (y - before.top) / before.height * after.height - y,
    view.scrollLeft + after.left + (x - before.left) / before.width * after.width - x)
}

// A pinch on a trackpad is a wheel with Control in Brave, and so is the wheel of a mouse with Control held (#518).
view.addEventListener('wheel', (event) => {
  if (!note || !event.ctrlKey) return
  event.preventDefault()
  const by = Math.min(Math.max(event.deltaY, -PINCH_MOST), PINCH_MOST)
  pinch(Math.exp(-by * PINCH_UNIT), event.clientX, event.clientY)
}, { passive: false })

// Two fingers on a touch screen: `touch-action` in page.css leaves the pinch to the page.
let fingers = null
const spread = ({ touches: [one, two] }) => ({
  apart: Math.hypot(one.clientX - two.clientX, one.clientY - two.clientY), x: (one.clientX + two.clientX) / 2, y: (one.clientY + two.clientY) / 2,
})
for (const kind of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
  view.addEventListener(kind, (event) => {
    const last = fingers
    fingers = note && event.touches.length === 2 ? spread(event) : null
    if (kind === 'touchmove' && last?.apart && fingers?.apart) pinch(fingers.apart / last.apart, fingers.x, fingers.y)
  }, { passive: true })
}

async function stepZoom(larger) {
  const { worker } = note
  const shown = magnification()
  const step = await worker.call('zoom', shown, larger)
  if (note?.worker === worker && note.steps.includes(step)) setZoom(step)
}

new ResizeObserver(() => {
  if (!note) return
  if (!FITS.includes(zoomMenu.value)) view.style.setProperty('--unit', `${Number(zoomMenu.value) / devicePixelRatio}px`)
  restoreAnchor()
}).observe(view)

// MARK: Find

async function find() {
  const [finding, searched, text] = [finds += 1, note, query.value]
  if (!text.trim()) return clearFind()
  const places = await searched.worker.call('find', text).catch(() => null)
  // A later key or another note has its own answer.
  if (finding !== finds || searched !== note) return
  if (!places) return say(COPY.findFailed)
  note.places = places
  showSide(true)
  results.replaceChildren(...places.map(makeResult))
  for (const page of note.pages) mark(page)
  const first = places.findIndex(({ page }) => page >= note.page)
  showResult(places.length === 0 ? -1 : Math.max(first, 0))
}

function makeResult({ page, line }, index) {
  const button = element('button', { type: 'button', tabIndex: -1 },
    element('span', { className: 'line', textContent: line }),
    element('span', { className: 'on', textContent: COPY.page(page) }))
  button.addEventListener('click', () => {
    closeNarrowList()
    showResult(index)
  })
  return element('li', {}, button)
}

function clearFind() {
  finds += 1
  note.places = []
  note.at = -1
  results.replaceChildren()
  count.replaceChildren()
  for (const page of note.pages) mark(page)
  showSide(false)
  setCurrent(note.page)
}

/** The list beside the pages: the pages, or what Find gave. */
function showSide(finding) {
  note.finding = finding
  const shows = finding ? 'results' : sideView
  list.hidden = shows !== PAGES
  headings.hidden = shows !== HEADINGS
  stars.hidden = shows !== STARS
  results.hidden = !finding
  $('side-view').value = sideView
  $('side-view').hidden = finding
  $('side-title').classList.toggle('unseen', !finding)
  $('side-title').textContent = { results: COPY.resultsTitle, [PAGES]: COPY.pagesTitle, [HEADINGS]: COPY.headingsTitle, [STARS]: COPY.starsTitle }[shows]
  $('toggle').title = { results: COPY.resultList, [PAGES]: COPY.pageList, [HEADINGS]: COPY.headingList, [STARS]: COPY.starList }[shows]
  $('toggle').setAttribute('aria-label', $('toggle').title)
  const pagesWhere = (test) => note.words.flatMap((lines, page) => (test(lines) ? [page] : []))
  const [empty, failed] = [pagesWhere((lines) => lines?.length === 0), pagesWhere((lines) => lines === null)]
  const sentences = empty.length === note.words.length ? [COPY.nothingToFind]
    : [empty.length > 0 && COPY.without(empty), failed.length > 0 && COPY.wordsFailed(failed)]
  const headingsSaid = note.headingsFailed ? COPY.headingsFailed : note.headings?.length === 0 ? COPY.noHeadings : ''
  const starsSaid = note.starsFailed ? COPY.starsFailed : note.stars?.length === 0 ? COPY.noStars : ''
  $('side-note').textContent = finding ? sentences.filter(Boolean).join(' ') : { [HEADINGS]: headingsSaid, [STARS]: starsSaid }[shows] ?? ''
  $('side-note').hidden = !$('side-note').textContent
  if (shows === STARS) void drawStars()
}

/** The boxes over the found words of a page near the view. */
function mark(page) {
  page.marks.replaceChildren()
  if (!page.near) return
  for (const [index, { page: on, box: [x, y, width, height] }] of note.places.entries()) {
    if (on !== page.page) continue
    const box = element('div', { className: index === note.at ? 'found current' : 'found' })
    const part = (length, whole) => `${100 * length / whole}%`
    Object.assign(box.style, {
      left: part(x, page.width), top: part(y, page.height),
      width: part(width, page.width), height: part(height, page.height),
    })
    page.marks.append(box)
  }
}

function showResult(index) {
  const { places, pages, words } = note
  const failed = words.filter((lines) => lines === null).length
  const place = places[index]
  const spoken = place ? `, ${COPY.page(place.page)}: ${place.line}` : ''
  count.replaceChildren(words.every((lines) => lines?.length === 0) ? COPY.noWords : COPY.count(index, places.length),
    failed > 0 ? COPY.notRead(failed) : '', element('span', { className: 'unseen', textContent: spoken }))
  count.title = $('side-note').textContent
  const before = places[note.at]
  note.at = index
  if (before) mark(pages[before.page])
  if (!place) return
  showSpread(place.page)
  const page = pages[place.page]
  const [x, y, width, height] = place.box
  const { sheet } = page
  const scale = sheet.clientWidth / page.width
  scrollTo(sheet.offsetTop + (y + height / 2) * scale - view.clientHeight / 2,
    sheet.offsetLeft + (x + width / 2) * scale - view.clientWidth / 2)
  setCurrent(place.page)
  mark(page)
  select(results, index)
  void draw()
}

/** The next result, or with `by` -1 the one before; past an end, the other end. */
function stepResult(by) {
  const { length } = note.places
  if (length > 0) showResult((note.at + by + length) % length)
  else query.focus()
}

// MARK: Select

/**
 * How far from a stroke a click still takes it, and how far a press moves before it is a drag, in CSS
 * pixels, as the Mac's `SelectionLayer.reach` was.
 */
const REACH = 4
/** Room around a lifted element for the edge of its ink, and the thinnest path of a lifted stroke, in page pixels. */
const EDGE = 3
const THINNEST = 4
/** How far a lifted element's hole reaches past its ink, in CSS pixels (#1019). */
const HOLE_MARGIN = 2
/** No selection, as the reader's `click` answers it. */
const NONE = Object.freeze({ page: null, ids: [] })
/** The reason of a move that no target can name (`FAILURES.edit` of copy.js). */
const NO_TARGET = 'noTarget'

/** The page under a pointer, by its place: the paper lies under the ring of the focused view, so it is never the target. */
const pageAt = ({ clientX, clientY }) => note?.pages.find(({ near, sheet }) => {
  if (!near) return false
  const { left, top, right, bottom } = sheet.getBoundingClientRect()
  return clientX >= left && clientX < right && clientY >= top && clientY < bottom
})
const isField = (target) => Boolean(target?.closest?.('input, select, textarea'))
const sameSelection = (one, other) => one.page === other.page && one.ids.length === other.ids.length
  && one.ids.every((id, at) => id === other.ids[at])

/** A pointer's place on `page`, in the page's pixels. */
function pointOn({ sheet, width, height }, { clientX, clientY }) {
  const box = sheet.getBoundingClientRect()
  return { x: (clientX - box.left) * width / box.width, y: (clientY - box.top) * height / box.height }
}

/** The page's pixels in one CSS pixel, at the size the page is drawn now. */
const perPixel = ({ sheet, width }) => width / Math.max(sheet.getBoundingClientRect().width, 1)

/** The elements of page `page` of the open note, as the reader gives them, read once. */
function elementsOf(shown, page) {
  if (!shown.elements.has(page)) {
    shown.elements.set(page, shown.worker.call('elements', page).catch((error) => {
      shown.elements.delete(page)
      throw error
    }))
  }
  return shown.elements.get(page)
}

/**
 * Where a selection is now (#893): its target (#892), null on a page with no id, the frame of each element on
 * the open copy, and each element's box where the edits ahead put it, null once one of them deletes it.
 */
async function whereSelected(shown, { page, ids }) {
  const elements = await elementsOf(shown, page)
  const frames = ids.map((id) => elements.find(({ number }) => number === id)?.frame ?? null)
  const target = await shown.worker.call('target', page, ids)
  const boxes = target && shown.id ? await shown.worker.call('placed', target, await editsAhead(shown.id)) : frames
  return { target, frames, boxes, resizable: await resizable(shown, page, ids, boxes) }
}

/**
 * Whether the selection can be resized (#1011), by the core's refusal, asked of the reader with the frame left as it
 * is: a selection with a picture cannot yet, so it shows no handle.
 */
async function resizable(shown, page, ids, boxes) {
  if (ids.length === 0 || !boxes.every(Boolean)) return false
  const { right, bottom } = around(boxes)
  const asked = { page, ids, boxes, handle: 'bottomRight', x: right, y: bottom, keepRatio: false }
  const answer = await shown.worker.call('resize', asked).catch(() => null)
  return answer !== null && answer.refusal === null
}

/** Makes `selection` the open note's, says it to a screen reader, and draws it. */
async function setSelection(selection) {
  const shown = note
  if (sameSelection(selection, shown.selection)) return
  shown.selection = { page: selection.page ?? null, ids: selection.ids }
  if (shown.lifted && !sameSelection(shown.lifted.selection, shown.selection)) shown.lifted = null
  $('selection-said').textContent = COPY.selected(selection.ids.length, selection.page)
  await showSelection()
}

/** Draws the open note's selection, on its page only; it lies over the paper, so nothing else moves. */
function showSelection() {
  const shown = note
  const drawing = drawSelection(shown)
  // Not `drawing`: that flag is the pages' own drawing loop's, which a promise in it would stop (#1017).
  shown.selectionDrawn = drawing
  return drawing.finally(() => { if (shown.selectionDrawn === drawing) shown.selectionDrawn = null })
}

async function drawSelection(shown) {
  const { selection } = shown
  for (const page of shown.pages) {
    if (page.page !== selection.page) page.chosen.replaceChildren()
    if (page.page !== selection.page) page.grips.replaceChildren()
  }
  if (shown.parts && shown.parts.page !== shown.pages[selection.page]) shown.parts = null
  if (selection.page === null) return void delete view.dataset.handle
  let where
  try {
    where = await whereSelected(shown, selection)
  } catch (error) {
    return sayNotSelected(shown, selection.page, error)
  }
  if (shown !== note || !sameSelection(selection, shown.selection)) return
  shown.painted = { selection, target: where.target, boxes: where.boxes }
  // Whether the core resizes it, for the menu's Make Larger and Make Smaller (#1018).
  shown.resizable = { selection, can: where.resizable }
  paint(shown.pages[selection.page], where, shown.lifted)
  // What Align and Distribute would do, for their entries (#336), asked once the selection shows.
  const answer = where.boxes.every(Boolean) ? await shown.worker.call('arrange', { boxes: where.boxes }).catch(() => null) : null
  if (shown !== note || !sameSelection(selection, shown.selection)) return
  shown.arrangeable = { selection, answer }
  // Asked last, so the reader answers the selection's own questions first.
  if (shown.editable) partsOf(shown, shown.pages[selection.page]).catch(() => {})
}

/**
 * The ink and the template of `page` that a lift cuts the selection from (#852): drawn once the selection shows, and
 * kept while it stays on that page of that copy, so a drag moves at its first step and never waits for a page to be
 * drawn. They are two whole pages of pixels, let go once nothing on the page is selected.
 */
function partsOf(shown, page) {
  const { hash } = shown
  const { version } = page
  const kept = shown.parts
  if (kept?.page === page && kept.hash === hash && kept.version === version) return kept.drawn
  const drawn = Promise.all([PARTS.ink, PARTS.paper].map((part) => shown.worker.call('draw', page.page, part)))
  shown.parts = { page, hash, version, drawn }
  drawn.catch(() => { if (shown.parts?.drawn === drawn) shown.parts = null })
  return drawn
}

const sameBox = (one, other) => ['left', 'top', 'right', 'bottom'].every((side) => one[side] === other[side])

/**
 * The reader holds another copy of the open note, of SHA-256 `hash` and with `words`, after a send or an Undo (#314): the next
 * edit is made on it. An element can have another number there, so the selection is found again by the boxes it
 * was drawn at, and cleared when one is gone.
 */
async function renewed(hash, words) {
  const shown = note
  // A send can end before the selection is drawn: wait for it, so `painted` says what the reader sees (#1017).
  await shown.selectionDrawn?.catch(() => {})
  const { selection, painted } = shown
  Object.assign(shown, { hash, lifted: null, words })
  // Find and each page's words are those of the copy now held, not of the one opened first.
  for (const [at, lines] of words.entries()) setWords(shown.pages[at], lines)
  if (query.value.trim()) void find()
  if (shown.headingsAsked) void readHeadings()
  if (shown.starsAsked) void readStars()
  shown.elements.clear()
  if (selection.page === null) return
  let ids = []
  if (painted && sameSelection(painted.selection, selection)) {
    const elements = await elementsOf(shown, selection.page)
    const frames = elements.map(({ frame }) => frame)
    const boxes = painted.target
      ? await shown.worker.call('placed', { page: painted.target.page, elements: frames }, await editsAhead(shown.id)) : frames
    ids = painted.boxes.map((box) => box && elements[boxes.findIndex((one) => one && sameBox(one, box))]?.number)
  }
  if (shown !== note || !sameSelection(shown.selection, selection)) return
  if (ids.length === 0 || !ids.every(Boolean)) return setSelection(NONE)
  shown.selection = { page: selection.page, ids: ids.sort((one, other) => one - other) }
  const { drag } = shown
  if (drag) {
    drag.selection = shown.selection
    drag.ready = whereSelected(shown, drag.selection)
    drag.ready.catch(() => {})
  }
  await showSelection()
  if (drag?.moving) void lift(drag)
}

/** Draws the selection where the edits ahead put it now, a drag still under the pointer. */
async function selectionMoved() {
  // The end of a move draws it itself, once its edit is kept.
  if (!note || note.saving) return
  await showSelection()
  if (note?.drag) showMoved(note.drag)
  if (note?.resize) void showResized(note.resize)
}

const share = (length, whole) => `${100 * length / whole}%`
const around = (boxes) => ({
  left: Math.min(...boxes.map(({ left }) => left)), top: Math.min(...boxes.map(({ top }) => top)),
  right: Math.max(...boxes.map(({ right }) => right)), bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
})
const shifted = ({ left, top, right, bottom }, dx, dy) => ({ left: left + dx, top: top + dy, right: right + dx, bottom: bottom + dy })

/** Puts `node` over the box `box` of `page`, in shares of the page, so it follows every zoom. */
function placeBox(node, { left, top, right, bottom }, { width, height }) {
  Object.assign(node.style, {
    left: share(left, width), top: share(top, height), width: share(right - left, width), height: share(bottom - top, height),
  })
  return node
}

/**
 * Each handle of the selection frame (#1011): its name as the core's `ResizeHandle` reads it, and where it sits on the
 * frame, 0, 1/2 or 1 of the way across and down; its cursor is in page.css.
 */
const HANDLES = [
  ['topLeft', 0, 0], ['top', 0.5, 0], ['topRight', 1, 0], ['right', 1, 0.5],
  ['bottomRight', 1, 1], ['bottom', 0.5, 1], ['bottomLeft', 0, 1], ['left', 0, 0.5],
]

/** `box` mapped onto the frame `to` as it was in the frame `from`, as a resize or a move maps it; a side of no size keeps its scale. */
function mappedBox(box, from, to) {
  const scale = (whole, other) => (whole > 0 ? other / whole : 1)
  const [sx, sy] = [scale(from.right - from.left, to.right - to.left), scale(from.bottom - from.top, to.bottom - to.top)]
  return {
    left: to.left + (box.left - from.left) * sx, top: to.top + (box.top - from.top) * sy,
    right: to.left + (box.right - from.left) * sx, bottom: to.top + (box.bottom - from.top) * sy,
  }
}

/**
 * Draws a selection on its page: each element's box, around two or more a dashed frame, and on the frame the
 * handles that resize it (#1011). Once it was lifted, its ink is drawn where the edits ahead put it, mapped onto
 * the new frame, over its page's template where the copy has it.
 */
function paint(page, { frames, boxes, resizable: canResize }, lifted) {
  const shown = boxes.filter(Boolean)
  const lift = element('div', { className: 'lift' }, ...shown.map((box) => placeBox(element('div', { className: 'box' }), box, page)))
  if (shown.length > 1) lift.append(placeBox(element('div', { className: 'frame' }), around(shown), page))
  page.grips.style.transform = ''
  page.grips.replaceChildren()
  if (!(shown.length > 0 && canResize)) delete view.dataset.handle
  if (shown.length > 0 && canResize) {
    const frame = placeBox(element('div', { className: shown.length > 1 ? 'handles around' : 'handles' }), around(shown), page)
    for (const [name, x, y] of HANDLES) {
      const handle = element('div', { className: 'handle' })
      handle.dataset.handle = name
      handle.style.setProperty('--x', x)
      handle.style.setProperty('--y', y)
      frame.append(handle)
    }
    page.grips.append(frame)
  }
  const under = []
  if (lifted && shown.length > 0 && frames.every(Boolean)) {
    under.push(...lifted.holes.map(({ node, crop }) => placeBox(node, crop, page)))
    lift.prepend(placeBox(lifted.ink, mappedBox(lifted.crop, around(frames), around(shown)), page))
  }
  page.chosen.replaceChildren(...under, lift)
}

/** What a click at `at` on `page` selects, by the reader's rules: `{ selection, hit }`. */
const clickOn = (shown, page, at, adding) => shown.worker.call('click', {
  page: page.page, ...pointOn(page, at), tolerance: REACH * perPixel(page), adding, selection: shown.selection,
})

/**
 * Says why nothing on page `page` of `shown` can be selected, by the reader's cause (#459): a page whose elements
 * read, or a reader that cannot say, gives the failure of the call that asked.
 */
async function sayNotSelected(shown, page, error) {
  logFailure(error)
  const why = await shown.worker.call('unselectable', page)
    .then((found) => found?.cause ?? error.kind ?? 'damaged', (failure) => failure.kind ?? 'stopped')
  if (shown === note) say(COPY.selectFailure(why, page))
}

/** Check Note: the reader's check of the open note, and each page whose elements cannot be read (#891, #459). */
async function checkNote() {
  const shown = note
  if (!shown) return
  // A check that could not read the pages says so, never «no problem found».
  const unselectable = await shown.worker.call('unselectablePages').catch((error) => {
    logFailure(error)
    return null
  })
  if (shown === note) say(COPY.checked(shown.check, unselectable))
}

/** Select All on `page`, the page of the selection or, with none, the one pointed at or in view. */
async function selectAll(page) {
  const shown = note
  try {
    const selection = await shown.worker.call('selectAll', page)
    if (shown === note) await setSelection(selection)
  } catch (error) {
    await sayNotSelected(shown, page, error)
  }
}

// MARK: Move

/** The press of the pointer on a page, until it is released. */
let press = null
/**
 * The presses, each asked of the reader after the one before it ended: the reader answers a click after the mouse is
 * up, so a Shift-click right after a click adds to the selection that click made.
 */
let presses = Promise.resolve()

view.addEventListener('pointerdown', (event) => {
  if (!note || event.button !== 0 || event.ctrlKey || event.metaKey || note.drag || note.marquee || note.resize) return
  const at = { clientX: event.clientX, clientY: event.clientY }
  const handle = handleUnder(at)
  const page = handle ? note.pages[note.selection.page] : pageAt(event)
  if (!page || page.failure) return
  const pressed = { id: event.pointerId, page, start: at, last: at, shift: event.shiftKey, straight: event.shiftKey, free: event.altKey, up: false, shown: note, click: null }
  press = pressed
  if (handle) return void startResize(pressed, handle)
  presses = presses.then(() => pressOn(pressed)).catch(logFailure)
})

addEventListener('pointermove', (event) => {
  if (!press) pointAtHandles(event)
  if (press?.id !== event.pointerId) return
  press.last = { clientX: event.clientX, clientY: event.clientY }
  press.straight = event.shiftKey
  press.free = event.altKey
  const { drag, marquee, resize } = press.shown
  if (drag?.press === press) dragTo(drag)
  if (marquee?.press === press) marqueeTo(marquee)
  if (resize?.press === press) resizeTo(resize)
})

// Shift pressed or let go during a drag puts the selection on one line or frees it at once, not at the next move (#1012).
// Alt holds snapping off while it is down (#336), also at once.
for (const type of ['keydown', 'keyup']) {
  addEventListener(type, (event) => {
    if (event.key === 'Alt' && press && press.free !== event.altKey) {
      press.free = event.altKey
      if (press.shown.drag?.press === press) dragTo(press.shown.drag)
      // Alt alone would move the focus to the browser's menu on some systems, in the middle of a drag.
      if (press.shown.drag?.moving) event.preventDefault()
      return
    }
    if (event.key !== 'Shift' || !press || press.straight === event.shiftKey) return
    press.straight = event.shiftKey
    const { drag, resize } = press.shown
    if (drag?.press === press) dragTo(drag)
    // Shift on a corner keeps the proportions at once (#1011).
    if (resize?.press === press) resizeTo(resize)
  })
}

/** Releasing the pointer ends its press; the browser cancels one when it pans the view by touch instead. */
function letGo(event, cancelled) {
  const pressed = press
  if (pressed?.id !== event.pointerId) return
  press = null
  pressed.up = true
  pressed.cancelled = cancelled
  const { drag, marquee, resize } = pressed.shown
  if (drag?.press === pressed) void endDrag(drag, cancelled)
  if (marquee?.press === pressed) void endMarquee(marquee, cancelled)
  if (resize?.press === pressed) void endResize(resize, cancelled)
}
addEventListener('pointerup', (event) => letGo(event, false))
addEventListener('pointercancel', (event) => letGo(event, true))

/**
 * What a press selects, as the reader's `click` answers. A press on what is selected keeps the selection, so
 * a drag moves all of it, and a click there that does not move selects that element alone, as Preview does.
 * A press on an element can start a drag.
 */
async function pressOn(pressed) {
  const { page, shown } = pressed
  let clicked
  try {
    clicked = await clickOn(shown, page, pressed.start, pressed.shift)
  } catch (error) {
    await sayNotSelected(shown, page.page, error)
    return
  }
  // A press cancelled before this answer changes nothing (#1020).
  if (shown !== note || pressed.cancelled) return
  const { selection, hit } = clicked
  if (hit === null) return startMarquee(pressed, selection)
  const onSelection = hit !== null && shown.selection.page === page.page && shown.selection.ids.includes(hit)
  // Shift on what is selected can start a drag along one line; it takes the element out only if nothing moved (#1012).
  const held = hit !== null && (!pressed.shift || onSelection)
  if (onSelection) pressed.click = selection
  // Where a drag's selection is is asked before the selection is drawn, so it waits behind no drawing of a lift (#852);
  // a selection that changed meanwhile, by Select All or an edit, is not dragged with the boxes of another.
  const dragged = onSelection ? shown.selection : selection
  const ready = held ? whereSelected(shown, dragged) : null
  ready?.catch(() => {})
  if (!onSelection) await setSelection(selection)
  if (!held || shown !== note || !sameSelection(dragged, shown.selection)) return
  const drag = { press: pressed, page, selection: shown.selection, moving: false, wanted: null, moved: null, pending: null, done: false, ready }
  shown.drag = drag
  if (!pressed.up) view.setPointerCapture(pressed.id)
  dragTo(drag)
  // A quick drag can end before the reader answered the press: it ends here, as its release found no drag.
  if (pressed.up) await endDrag(drag, pressed.cancelled === true)
}

// MARK: Marquee

/**
 * A press on empty paper (#1010): released where it was, it is the click it was, `clicked` the selection the reader
 * gave it; dragged past REACH, it draws a rectangle, and its release selects what the reader's `rectangle` says it
 * touches, with Shift from the press added. Escape or a cancelled pointer keeps the selection as it was.
 */
async function startMarquee(pressed, clicked) {
  const { page, shown } = pressed
  const marquee = { press: pressed, page, clicked, from: pointOn(page, pressed.start), node: null, moved: false, ending: false }
  shown.marquee = marquee
  if (!pressed.up) view.setPointerCapture(pressed.id)
  marqueeTo(marquee)
  // A quick drag can end before the reader answered the press: it ends here, as its release found no marquee.
  if (pressed.up) await endMarquee(marquee, false)
}

/** The rectangle from the press to the pointer, in page pixels and kept on the page, as left, top, right and bottom. */
function marqueeRect({ page, from, press: { last } }) {
  const to = pointOn(page, last)
  const across = (one, other, most) => [Math.max(Math.min(one, other), 0), Math.min(Math.max(one, other), most)]
  const [left, right] = across(from.x, to.x, page.width)
  const [top, bottom] = across(from.y, to.y, page.height)
  return { left, top, right, bottom }
}

/** Follows the pointer: past REACH the rectangle shows, over the paper, so nothing else moves. */
function marqueeTo(marquee) {
  const { press: { start, last }, page } = marquee
  if (!marquee.moved) {
    if (Math.hypot(last.clientX - start.clientX, last.clientY - start.clientY) < REACH) return
    marquee.moved = true
    document.body.dataset.marking = ''
    getSelection()?.removeAllRanges()
    marquee.node = element('div', { className: 'marquee' })
    marquee.node.setAttribute('aria-hidden', 'true')
    page.sheet.append(marquee.node)
  }
  placeBox(marquee.node, marqueeRect(marquee), page)
}

/** Ends a marquee: the click it was, or what its rectangle touches; nothing when Escape or the browser cancelled it. */
async function endMarquee(marquee, cancelled) {
  if (marquee.ending) return
  marquee.ending = true
  const { press: { shown, id, shift }, page } = marquee
  if (view.hasPointerCapture(id)) view.releasePointerCapture(id)
  delete document.body.dataset.marking
  marquee.node?.remove()
  if (shown.marquee === marquee) shown.marquee = null
  if (shown !== note || cancelled) return
  if (!marquee.moved) return setSelection(marquee.clicked)
  try {
    const selection = await shown.worker.call('rectangle', { page: page.page, ...marqueeRect(marquee), adding: shift, selection: shown.selection })
    if (shown === note) await setSelection(selection)
  } catch (error) {
    await sayNotSelected(shown, page.page, error)
  }
}

/**
 * Follows the pointer: past REACH the selection is lifted and moves, kept on its page by the reader. A note
 * Ink Pages cannot edit says why in the bar, once a press, and nothing moves.
 */
function dragTo(drag) {
  const { press: { start, last, shown }, page } = drag
  const [dx, dy] = [last.clientX - start.clientX, last.clientY - start.clientY]
  if (!drag.moving) {
    if (Math.hypot(dx, dy) < REACH || drag.refused) return
    if (!shown.editable) {
      drag.refused = true
      return say(shown.check.problem ? COPY.readOnly(shown.check) : COPY.readOnlyAt(shown.route))
    }
    drag.moving = true
    document.body.dataset.moving = ''
    getSelection()?.removeAllRanges()
    void lift(drag)
  }
  const per = perPixel(page)
  // A drag snaps to the other elements and the page (#336), but while Alt is held.
  const snap = drag.press.free ? {} : { snap: { ids: drag.selection.ids, perPixel: per } }
  drag.wanted = { dx: Math.round(dx * per), dy: Math.round(dy * per), straight: drag.press.straight === true, ...snap }
  void follow(drag).catch(logFailure)
}

/** Asks the reader where the newest place the pointer asked for keeps the selection, one question at a time. */
function follow(drag) {
  drag.pending ??= (async () => {
    const { boxes } = await drag.ready
    // An element that an edit ahead deletes cannot move; the end of the drag says so.
    if (boxes.some((box) => box === null)) return
    while (drag.wanted && !drag.done) {
      const wanted = drag.wanted
      drag.wanted = null
      drag.moved = await drag.press.shown.worker.call('move', { page: drag.page.page, boxes, ...wanted })
      showMoved(drag)
    }
  })().finally(() => { drag.pending = null })
  return drag.pending
}

function showMoved({ moved, page, done }) {
  const lifted = page.chosen.querySelector('.lift')
  if (!lifted || !moved || done) return
  // The handles follow the selection they sit on.
  for (const layer of [lifted, page.grips]) layer.style.transform = `translate(${share(moved.dx, page.width)}, ${share(moved.dy, page.height)})`
  showGuides(page, moved.guides ?? [])
}

/**
 * The guides a dragged selection snapped to (#336), from the reader's `move`: a line over the paper at each side or
 * middle it meets, drawn over the selection and the elements on that line. None once the drag ends.
 */
function showGuides(page, guides) {
  const layer = page.chosen.querySelector('.guides') ?? page.chosen.appendChild(element('div', { className: 'guides' }))
  layer.replaceChildren(...guides.map(({ vertical, at, from, to }) => placeBox(
    element('div', { className: vertical ? 'guide down' : 'guide across' }),
    vertical ? { left: at, top: from, right: at, bottom: to } : { left: from, top: at, right: to, bottom: at }, page)))
}

/**
 * Lifts the selection off its page while it moves: its ink alone, cut along each element's shape, follows the
 * pointer, and the page's template covers where it was: on the kept copy and, once an edit ahead moved it, where
 * the page draws it now (#314).
 * shortcut: a stroke's shape is its path at the width its box leaves around it, as the Mac lifted it, so a
 * neighbor's ink that close lifts too, and its hole reaches `HOLE_MARGIN` further, so a neighbor's ink within that
 * margin is covered while it moves (#1019); a reader that draws a page without some elements would close both.
 */
async function lift(drag) {
  const { page, selection, press: { shown } } = drag
  // Its parts are drawn from the copy the reader holds: one that another copy replaced meanwhile lifts nothing (#508).
  const { hash } = shown
  let parts
  let by
  try {
    const { frames, boxes } = await drag.ready
    if (!frames.every(Boolean) || !boxes.every(Boolean)) return
    const [from, to] = [around(frames), around(boxes)]
    by = { dx: to.left - from.left, dy: to.top - from.top }
    const { lifted } = shown
    if (lifted && sameSelection(lifted.selection, selection) && lifted.dx === by.dx && lifted.dy === by.dy) return
    const [outlines, [ink, paper]] = await Promise.all([shown.worker.call('outlines', page.page, selection.ids), partsOf(shown, page)])
    parts = [outlines, ink, paper]
  } catch (error) {
    // The boxes still move; only the ink stays where it is.
    return logFailure(error)
  }
  if (shown !== note || shown.hash !== hash || !sameSelection(shown.selection, selection)) return
  shown.lifted = { selection, ...by, ...cut(page, ...parts, by) }
  if (drag.done) return void showSelection()
  if (drag.resized) return showResized(drag)
  paint(page, await drag.ready, shown.lifted)
  showMoved(drag)
}

/**
 * The ink of `page` inside the shapes of `outlines`, as a picture of the box around them, and its template in
 * the same shapes widened by `HOLE_MARGIN`, there and where the edits ahead put them, `by` further.
 */
function cut(page, outlines, ink, paper, by) {
  const box = around(outlines.map(({ frame }) => frame))
  // The view smooths the page as it scales it down, so the ink's edge spreads past the ink by a CSS pixel or more:
  // the hole reaches that far past it at the size the page is shown now (#1019, as #478 did on the Mac).
  const margin = Math.ceil(HOLE_MARGIN * perPixel(page))
  const within = (room) => ({
    left: Math.max(box.left - room, 0), top: Math.max(box.top - room, 0),
    right: Math.min(box.right + room, page.width), bottom: Math.min(box.bottom + room, page.height),
  })
  const shapes = (crop, widened) => {
    const canvas = new OffscreenCanvas(crop.right - crop.left, crop.bottom - crop.top)
    const drawn = canvas.getContext('2d')
    drawn.translate(-crop.left, -crop.top)
    Object.assign(drawn, { lineCap: 'round', lineJoin: 'round' })
    const grown = EDGE + widened
    for (const { frame, points, area } of outlines) {
      if (area || points.length < 2) {
        drawn.fillRect(frame.left - grown, frame.top - grown, frame.right - frame.left + 2 * grown, frame.bottom - frame.top + 2 * grown)
        continue
      }
      // The pen's width is what the stroke's box holds around its path.
      const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
      const spread = Math.min(frame.right - frame.left - (Math.max(...xs) - Math.min(...xs)), frame.bottom - frame.top - (Math.max(...ys) - Math.min(...ys)))
      drawn.lineWidth = Math.max(spread, THINNEST) + 2 * grown
      drawn.beginPath()
      drawn.moveTo(...points[0])
      for (const point of points.slice(1)) drawn.lineTo(...point)
      drawn.stroke()
    }
    return canvas
  }
  const picture = ({ rgba }, className, crop, mask, { left, top } = crop) => {
    const [width, height] = [crop.right - crop.left, crop.bottom - crop.top]
    const canvas = element('canvas', { width, height, className })
    const context = canvas.getContext('2d')
    context.putImageData(new ImageData(rgba, page.width, page.height), -left, -top, left, top, width, height)
    context.globalCompositeOperation = 'destination-in'
    context.drawImage(mask, 0, 0)
    return canvas
  }
  const crop = within(EDGE + THINNEST)
  const wide = within(EDGE + THINNEST + margin)
  const hole = shapes(wide, margin)
  const places = by.dx === 0 && by.dy === 0 ? [wide] : [wide, shifted(wide, by.dx, by.dy)]
  return {
    crop, ink: picture(ink, 'ink', crop, shapes(crop, 0)),
    holes: places.map((place) => ({ node: picture(paper, 'hole', wide, hole, place), crop: place })),
  }
}

/** Ends a drag: one edit once it moved the selection, none when Escape or the browser cancelled it. */
async function endDrag(drag, cancelled) {
  if (drag.ending) return
  drag.ending = true
  const { shown, id } = drag.press
  if (view.hasPointerCapture(id)) view.releasePointerCapture(id)
  delete document.body.dataset.moving
  if (drag.moving && !cancelled) await follow(drag).catch(logFailure)
  drag.done = true
  showGuides(drag.page, [])
  if (shown.drag === drag) shown.drag = null
  if (shown !== note) return
  if (drag.moving && !cancelled) return moveSelection(shown, drag)
  if (!cancelled && drag.press.click) await setSelection(drag.press.click)
  // Back where it was, as nothing was sent.
  await showSelection()
}

/**
 * Makes the one edit of a drag, through `edit` (#927): the target, the move's map as its effect (#893), and
 * the new boxes as the change, which the note's connection writes in its own form (`connection.js`).
 */
async function moveSelection(shown, drag) {
  const facts = { name: shown.name, route: shown.route }
  // A send since the press may have left another copy (#314): the edit is made on the one kept now.
  if (shown.id && (await noteOf(shown.id).catch(() => null))?.hash !== shown.hash) await followQueue().catch(logFailure)
  const { selection } = shown
  if (selection.page === null) return showSelection()
  const where = await whereSelected(shown, selection).catch(() => null)
  const gone = where?.boxes.some((box) => box === null)
  if (gone) say(COPY.editFailure({ reason: MISSING.element }, facts))
  if (!where || gone || !drag.moved) return showSelection()
  const { dx, dy } = drag.moved
  const moved = await shown.worker.call('move', { page: selection.page, boxes: where.boxes, dx, dy })
  if (moved.dx === 0 && moved.dy === 0) return showSelection()
  return placeSelection(shown, facts, selection, where, [1, 0, 0, 1, moved.dx, moved.dy], moved.boxes)
}

/**
 * Makes the one edit that puts the selected elements, whose places `where` gives, at `boxes`, by `effect`: a move's map,
 * or each element's own shift (#336). The note's connection writes `{ move }` in its own form (`connection.js`).
 */
async function placeSelection(shown, facts, selection, where, effect, boxes) {
  if (!where.target) {
    say(await holdsInserted(shown, selection) ? COPY.insertedWaits(shown.route === COMPUTER) : COPY.editFailure({ reason: NO_TARGET }, facts))
    return showSelection()
  }
  const keptAs = await keptId(shown)
  if (shown !== note) return
  if (!keptAs) {
    say(COPY.libraryFailure('notKept', shown.name))
    return showSelection()
  }
  shown.painted = { selection, target: where.target, boxes }
  await makeEdit(shown, facts, { note: shown.id, base: shown.hash, target: where.target, effect, change: { move: boxes } })
  if (shown === note) await showSelection()
}

// MARK: Align and Distribute

/** The names of Align and Distribute in `COMMANDS` (#336), each the core's name of what it does (`ElementArrange`). */
const ALIGNMENTS = ['left', 'center', 'right', 'top', 'middle', 'bottom']
const DISTRIBUTIONS = ['horizontally', 'vertically']

/** The reader's `arrange` for the open note's selection as it is drawn now, by name; null until it answered. */
function arranged() {
  const { selection, arrangeable } = note
  return selection.ids.length > 0 && arrangeable && sameSelection(arrangeable.selection, selection) ? arrangeable.answer : null
}

/**
 * Aligns or distributes the selection (#336), by the core's `ElementArrange` through the reader's `arrange`: one edit,
 * each element's shift as its effect, its new box in `{ move }`, as a drag makes. A selection already in place says so
 * and sends nothing.
 */
async function arrangeSelection(name) {
  const shown = note
  if (!shown || shown.selection.page === null || shown.marquee || shown.drag || shown.resize) return
  if (!shown.editable) return say(shown.check.problem ? COPY.readOnly(shown.check) : COPY.readOnlyAt(shown.route))
  const facts = { name: shown.name, route: shown.route }
  if (shown.id && (await noteOf(shown.id).catch(() => null))?.hash !== shown.hash) await followQueue().catch(logFailure)
  const { selection } = shown
  if (selection.page === null) return
  const where = await whereSelected(shown, selection).catch(() => null)
  const gone = where?.boxes.some((box) => box === null)
  if (gone) say(COPY.editFailure({ reason: MISSING.element }, facts))
  if (!where || gone) return showSelection()
  const shifts = (await shown.worker.call('arrange', { boxes: where.boxes }))[name]
  if (!shifts) return showSelection()
  if (shifts.every(([dx, dy]) => dx === 0 && dy === 0)) return say(COPY.arrangedAlready)
  const boxes = where.boxes.map(({ left, top, right, bottom }, at) => {
    const [dx, dy] = shifts[at]
    return { left: left + dx, top: top + dy, right: right + dx, bottom: bottom + dy }
  })
  return placeSelection(shown, facts, selection, where, shifts, boxes)
}

// MARK: Resize

/** How far past the paper's edge a handle shows and takes a press, in CSS pixels: `overflow-clip-margin` of page.css. */
const GRIPS_OUTSIDE = 8
/** Half the square a handle draws, in CSS pixels: a press inside the frame further in than this moves the selection. */
const HANDLE_HALF = 4
/** The least width or height of a frame, in CSS pixels, whose inside past two handles each way still moves it (#1035). */
const THIN_FRAME = 4 * HANDLE_HALF

const inside = ({ left, top, right, bottom }, { clientX, clientY }) => clientX >= left && clientX < right && clientY >= top && clientY < bottom

/** Where a press between the handles at the two given places, on one axis, moves the selection, in CSS pixels. */
function movesBetween(from, to) {
  if (to - from >= THIN_FRAME) return [from + HANDLE_HALF, to - HANDLE_HALF]
  const middle = (from + to) / 2
  return [middle - HANDLE_HALF, middle + HANDLE_HALF]
}

/**
 * The name of the handle of the selection frame under the pointer `at`, else null (#1011). The paper lies under the
 * ring of the focused view, so a handle is found by its place, never as the pointer's target; only where it shows,
 * a little past the paper's edge too, so the page under the pointer is not asked. The frame's inside, past the
 * square each handle draws, takes the press as a move, as in Figma, so a small selection can still be dragged.
 */
function handleUnder(at) {
  const page = note && note.selection.page !== null ? note.pages[note.selection.page] : null
  const handles = page?.grips.querySelectorAll('.handle') ?? []
  if (handles.length === 0) return null
  const sheet = page.sheet.getBoundingClientRect()
  const shows = { left: sheet.left - GRIPS_OUTSIDE, top: sheet.top - GRIPS_OUTSIDE, right: sheet.right + GRIPS_OUTSIDE, bottom: sheet.bottom + GRIPS_OUTSIDE }
  if (!inside(shows, at)) return null
  const middle = (name) => {
    const { left, top, width, height } = page.grips.querySelector(`[data-handle=${name}]`).getBoundingClientRect()
    return { x: left + width / 2, y: top + height / 2 }
  }
  const [from, to] = [middle('topLeft'), middle('bottomRight')]
  // A frame thinner than two handles on one side, a line across the page (#1035), keeps a band of two half handles
  // around its middle on that side, as wide as a click reaches (REACH), so a press on it still moves it.
  const [left, right] = movesBetween(from.x, to.x)
  const [top, bottom] = movesBetween(from.y, to.y)
  if (inside({ left, top, right, bottom }, at)) return null
  return [...handles].find((handle) => inside(handle.getBoundingClientRect(), at))?.dataset.handle ?? null
}

/** Shows the resize cursor of the handle under the pointer, as the view's own cursor. */
function pointAtHandles(event) {
  const handle = handleUnder(event)
  if (handle) view.dataset.handle = handle
  else delete view.dataset.handle
}

/** A map that changes nothing, in the helper's order. */
const SAME = [1, 0, 0, 1, 0, 0]

/**
 * A press on a handle of the selection frame (#1011): past REACH the selection is lifted and its frame follows the
 * pointer, by the reader's `resize` (the core's `ElementTransform`); Shift on a corner keeps the proportions. Its
 * release makes one edit; Escape or a cancelled pointer sends nothing. A note Ink Pages cannot edit says why, as
 * a drag does, and a selection with a picture says that it cannot be resized yet.
 */
function startResize(pressed, handle) {
  const { page, shown } = pressed
  const resize = { press: pressed, page, handle, selection: shown.selection, moving: false, wanted: false, resized: null, pending: null, done: false }
  resize.ready = whereSelected(shown, resize.selection)
  resize.ready.catch(() => {})
  shown.resize = resize
  view.setPointerCapture(pressed.id)
}

/**
 * The reader's question for a resize to the pointer, with `boxes` where the elements are now; for a run of steps by
 * keys or the menu (#1018), the page pixels it adds up to.
 */
const resizeAsked = ({ page, handle, selection, press: { last, straight }, stepped }, boxes) => (stepped
  ? { page: page.page, ids: selection.ids, boxes, step: stepped.by }
  : { page: page.page, ids: selection.ids, boxes, handle, ...pointOn(page, last), keepRatio: straight === true })

function resizeTo(resize) {
  const { press: { start, last, shown } } = resize
  if (!resize.moving) {
    if (Math.hypot(last.clientX - start.clientX, last.clientY - start.clientY) < REACH || resize.refused) return
    if (!shown.editable) {
      resize.refused = true
      return say(shown.check.problem ? COPY.readOnly(shown.check) : COPY.readOnlyAt(shown.route))
    }
    resize.moving = true
    document.body.dataset.resizing = resize.handle
    getSelection()?.removeAllRanges()
    void lift(resize)
  }
  resize.wanted = true
  void followResize(resize).catch(logFailure)
}

/** Asks the reader where the newest place of the pointer puts the frame, one question at a time. */
function followResize(resize) {
  resize.pending ??= (async () => {
    const { boxes } = await resize.ready
    // An element that an edit ahead deletes cannot be resized; the end of the drag says so.
    if (boxes.some((box) => box === null)) return
    while (resize.wanted && !resize.done && !resize.refused) {
      resize.wanted = false
      const asked = resizeAsked(resize, boxes)
      const resized = await resize.press.shown.worker.call('resize', asked)
      if (resized?.refusal) {
        resize.refused = true
        resize.resized = null
        say(COPY.resizeRefused)
        return void showSelection()
      }
      const { stepped } = resize
      if (stepped) {
        // A step past a limit (the smallest side, the page) changes nothing and is not kept, so the next press the
        // other way acts at once; a press made while the reader answered stays.
        const before = resize.resized?.boxes ?? boxes
        if (!resized || resized.boxes.every((box, at) => sameBox(box, before[at]))) {
          stepped.by -= asked.step - stepped.kept
          continue
        }
        stepped.kept = asked.step
      }
      if (resized) resize.resized = resized
      showResized(resize)
    }
  })().finally(() => { resize.pending = null })
  return resize.pending
}

async function showResized(resize) {
  const { page, resized, done, press: { shown } } = resize
  if (!resized || done || shown !== note) return
  const { frames } = await resize.ready
  if (!resize.done) paint(page, { frames, boxes: resized.boxes, resizable: true }, shown.lifted)
}

/** Ends a resize: one edit once it changed the frame, none when Escape or the browser cancelled it. */
async function endResize(resize, cancelled) {
  if (resize.ending) return
  resize.ending = true
  const { shown, id } = resize.press
  if (view.hasPointerCapture(id)) view.releasePointerCapture(id)
  delete document.body.dataset.resizing
  if (resize.moving && !cancelled) await followResize(resize).catch(logFailure)
  resize.done = true
  if (shown.resize === resize) shown.resize = null
  if (shown !== note) return
  if (resize.moving && !cancelled && !resize.refused && resize.resized) await resizeSelection(shown, resize)
  else await showSelection()
  // The handles are drawn again: the cursor follows the one under the pointer now, never the one it left (#1020).
  if (shown === note) pointAtHandles(resize.press.last)
}

/**
 * Makes the one edit of a resize, through `edit` (#927): the target, the core's map as its effect (#893), and
 * `{ resize, matrix, areas }` as the change, which the note's connection writes in its own form (`connection.js`).
 */
async function resizeSelection(shown, resize) {
  const facts = { name: shown.name, route: shown.route }
  // A send since the press may have left another copy (#314): the edit is made on the one kept now.
  if (shown.id && (await noteOf(shown.id).catch(() => null))?.hash !== shown.hash) await followQueue().catch(logFailure)
  const { selection } = shown
  if (selection.page === null || !sameSelection(selection, resize.selection)) return showSelection()
  const where = await whereSelected(shown, selection).catch(() => null)
  const gone = where?.boxes.some((box) => box === null)
  if (gone) say(COPY.editFailure({ reason: MISSING.element }, facts))
  if (!where || gone) return showSelection()
  const resized = await shown.worker.call('resize', resizeAsked(resize, where.boxes)).catch(logFailure)
  if (!resized || resized.matrix.every((value, at) => value === SAME[at])) return showSelection()
  if (resized.refusal) {
    say(COPY.resizeRefused)
    return showSelection()
  }
  if (!where.target) {
    say(await holdsInserted(shown, selection) ? COPY.insertedWaits(shown.route === COMPUTER) : COPY.editFailure({ reason: NO_TARGET }, facts))
    return showSelection()
  }
  const keptAs = await keptId(shown)
  if (shown !== note) return
  if (!keptAs) {
    say(COPY.libraryFailure('notKept', shown.name))
    return showSelection()
  }
  const elements = await elementsOf(shown, selection.page)
  const areas = selection.ids.map((id) => elements.find(({ number }) => number === id)?.kind !== 'stroke')
  shown.painted = { selection, target: where.target, boxes: resized.boxes }
  const kept = await makeEdit(shown, facts, {
    note: shown.id, base: shown.hash, target: where.target, effect: resized.matrix,
    change: { resize: resized.boxes, matrix: resized.matrix, areas },
  })
  if (kept && shown === note) $('selection-said').textContent = COPY.resized(selection.ids.length, selection.page)
  if (shown === note) await showSelection()
}

// MARK: Arrow keys

/** The quiet that ends a run of arrow presses, in milliseconds: the run is then one edit (#996). */
const ARROW_RUN_QUIET = 650
/** What is open over the page: a dialog or a menu, which keep their own keys. */
const OVERLAY = 'dialog[open], :popover-open'
/** What keeps its own keys, the arrows, Delete and the rest, over the page's: a field, a list and a menu. */
const KEEPS_KEYS = 'input, select, textarea, [contenteditable], ol, ul, [role=menu]'
const MOVES = { moveLeft: [-1, 0], moveRight: [1, 0], moveUp: [0, -1], moveDown: [0, 1] }

/**
 * Moves the selection one step by an arrow key or its menu entry (#996), as a drag that needs no pointer: the
 * core's step (the reader's `step`) adds up while presses follow each other, the lifted ink shows it, and one
 * edit is made once they stop, through the same `moveSelection` as a drag. Escape before that sends nothing.
 */
async function nudge(way, shift) {
  const shown = note
  if (!shown || shown.selection.page === null || shown.marquee || shown.resize || (shown.drag && !shown.drag.nudged)) return
  if (!shown.editable) return say(shown.check.problem ? COPY.readOnly(shown.check) : COPY.readOnlyAt(shown.route))
  const page = shown.pages[shown.selection.page]
  let drag = shown.drag
  if (!drag) {
    const press = { shown, up: true, click: null }
    drag = { press, page, selection: shown.selection, moving: true, wanted: null, moved: null, pending: null, done: false, nudged: { dx: 0, dy: 0, timer: null } }
    drag.ready = whereSelected(shown, drag.selection)
    drag.ready.catch(() => {})
    shown.drag = drag
    void lift(drag)
  }
  const size = await shown.worker.call('step', { perPixel: perPixel(page), shift })
  if (shown.drag !== drag || drag.done) return
  const run = drag.nudged
  run.dx += MOVES[way][0] * size
  run.dy += MOVES[way][1] * size
  drag.wanted = { dx: run.dx, dy: run.dy }
  void follow(drag).catch(logFailure)
  clearTimeout(run.timer)
  run.timer = setTimeout(() => void endNudge(drag, false), ARROW_RUN_QUIET)
}

/** Ends a run of arrow presses: one edit, or none when Escape came first. */
async function endNudge(drag, cancelled) {
  if (drag.ending) return
  drag.ending = true
  clearTimeout(drag.nudged.timer)
  const { shown } = drag.press
  if (!cancelled) await follow(drag).catch(logFailure)
  drag.done = true
  if (shown.drag === drag) shown.drag = null
  if (shown !== note) return
  if (!cancelled && drag.moved) return moveSelection(shown, drag)
  await showSelection()
}

/** The arrow keys move a selection; a field, a list, a menu and a dialog keep theirs, and so does a page with nothing selected. */
addEventListener('keydown', (event) => {
  const way = pressedOf(event, Object.keys(MOVES))
  if (!way || !note || event.defaultPrevented || document.body.dataset.view !== 'reading') return
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || note.selection.page === null) return
  if (!event.target.closest || event.target.closest(KEEPS_KEYS)
    || document.querySelector(OVERLAY) || note.marquee || note.resize || (note.drag && !note.drag.nudged)) return
  event.preventDefault()
  void nudge(way, event.shiftKey)
})

// MARK: Select by keys

/**
 * Tab goes from element to element in reading order (#916), over the reader's `stops`: Enter on the pages selects the
 * first one in view, or the one that was selected last there, so a command leaves the person at the same place; Tab and
 * Shift+Tab go on from it, over the pages, and Shift+Enter adds the next one of the page. With nothing selected Tab
 * leaves the pages as anywhere else, so the keyboard is never held.
 */
view.addEventListener('keydown', (event) => {
  if (!note || event.target !== view || event.defaultPrevented || event.isComposing || document.querySelector(OVERLAY)) return
  const way = pressedOf(event, ['chooseElement', 'nextElement', 'previousElement', 'addElement'])
  if (!way || (way === 'chooseElement') === (note.selection.page !== null)) return
  if (note.marquee || note.drag || note.resize) return
  event.preventDefault()
  const shown = note
  // One press after another, so two quick ones are two steps.
  shown.going = shown.going.then(() => goToElement(shown, way)).catch(logFailure)
})

/** The parts a page is cut in, across and down, to say where an element is. */
const THIRDS = 3

/** The first page that has a stop, `page` first and then a step `by` at a time: `{ page, stops }`, or null. */
async function stopsFrom(shown, page, by) {
  for (let at = page; shown.pages[at]; at += by) {
    let stops = []
    try {
      stops = await shown.worker.call('stops', at)
    } catch (error) {
      // A page that cannot be read says why, and the next one goes on.
      await sayNotSelected(shown, at, error)
    }
    if (stops.length > 0) return { page: at, stops }
  }
  return null
}

async function goToElement(shown, way) {
  const { selection } = shown
  if (shown !== note) return
  const by = way === 'previousElement' ? -1 : 1
  let found = await stopsFrom(shown, selection.page ?? shown.page, by)
  if (!found && selection.page === null) found = await stopsFrom(shown, 0, 1)
  if (!found) return announce(COPY.noElements)
  let at = 0
  if (selection.page === null) {
    if (shown.stop?.page === found.page) at = Math.min(shown.stop.at, found.stops.length - 1)
  } else if (found.page === selection.page) {
    const chosen = new Set(selection.ids)
    const holds = ({ ids }) => ids.some((id) => chosen.has(id))
    at = (by > 0 ? found.stops.findLastIndex(holds) : found.stops.findIndex(holds)) + by
    if (!found.stops[at]) {
      // A selection is on one page, so nothing of the next page is added to it.
      found = way === 'addElement' ? null : await stopsFrom(shown, selection.page + by, by)
      if (!found) return announce(by > 0 ? COPY.lastElement : COPY.firstElement)
      at = by > 0 ? 0 : found.stops.length - 1
    }
  }
  const [page, stop] = [shown.pages[found.page], found.stops[at]]
  if (shown !== note || !sameSelection(selection, shown.selection)) return
  const ids = way === 'addElement' ? [...new Set([...selection.ids, ...stop.ids])].sort((one, other) => one - other) : stop.ids
  shown.stop = { page: page.page, at }
  // In Single Page and Two Pages the element's page is turned to first.
  if (view.dataset.layout !== CONTINUOUS && page.section.hidden) choose(page.page)
  await setSelection({ page: page.page, ids })
  if (shown !== note) return
  showInView(page, stop.box)
  const third = (middle, whole) => Math.min(Math.floor(THIRDS * middle / whole), THIRDS - 1)
  const place = COPY.elementPlace(third((stop.box.left + stop.box.right) / 2, page.width), third((stop.box.top + stop.box.bottom) / 2, page.height))
  const said = COPY.element({ ...stop, count: stop.ids.length }, place, page.page, at, found.stops.length)
  announce(way === 'addElement' ? COPY.elementAdded(said, ids.length) : said)
}

// MARK: Resize by keys

/** Whether the core resizes the open note's selection, as its last drawing found it (#1011); null before that. */
function canResize() {
  const { selection, resizable } = note
  return selection.ids.length > 0 && resizable && sameSelection(resizable.selection, selection) ? resizable.can : null
}

/**
 * Makes the selection one step larger or smaller by a key or its menu entry (#1018), as a resize that needs no
 * pointer: the core's step (the reader's `step`, as the arrow keys move by) adds up while presses follow each other,
 * the reader's `resize` gives the frame (the core's `ElementTransform.stepped`: the proportions and the top-left
 * corner kept), the lifted ink shows it, and one edit is made once they stop, through the same `resizeSelection` as
 * a drag on a handle. Escape before that sends nothing. A selection with a picture says that it cannot be resized yet.
 */
async function stepSize(larger) {
  const shown = note
  if (!shown || shown.selection.page === null || shown.marquee || shown.drag || (shown.resize && !shown.resize.stepped)) return
  if (!shown.editable) return say(shown.check.problem ? COPY.readOnly(shown.check) : COPY.readOnlyAt(shown.route))
  const page = shown.pages[shown.selection.page]
  let resize = shown.resize
  if (!resize) {
    const press = { shown, up: true }
    resize = {
      press, page, handle: null, selection: shown.selection, moving: true, wanted: false, resized: null, pending: null, done: false,
      stepped: { by: 0, kept: 0, timer: null },
    }
    resize.ready = whereSelected(shown, resize.selection)
    resize.ready.catch(() => {})
    shown.resize = resize
    const where = await resize.ready.catch(() => null)
    if (!where?.resizable) {
      if (where?.boxes.every(Boolean)) say(COPY.resizeRefused)
      return void endStep(resize, true)
    }
    void lift(resize)
  }
  const size = await shown.worker.call('step', { perPixel: perPixel(page), shift: false })
  if (shown.resize !== resize || resize.done || resize.ending) return
  const run = resize.stepped
  run.by += larger ? size : -size
  resize.wanted = true
  void followResize(resize).catch(logFailure)
  clearTimeout(run.timer)
  run.timer = setTimeout(() => void endStep(resize, false), ARROW_RUN_QUIET)
}

/** Ends a run of steps: one edit once it changed the frame, none when Escape came first. */
async function endStep(resize, cancelled) {
  if (resize.ending) return
  resize.ending = true
  clearTimeout(resize.stepped.timer)
  const { shown } = resize.press
  if (!cancelled) await followResize(resize).catch(logFailure)
  resize.done = true
  if (shown.resize === resize) shown.resize = null
  if (shown !== note) return
  if (!cancelled && !resize.refused && resize.resized) return resizeSelection(shown, resize)
  await showSelection()
}

/** Shift and Alt with an arrow key resize a selection; a field, a list, a menu and a dialog keep theirs. */
addEventListener('keydown', (event) => {
  // Up and Right make it larger, Down and Left smaller, as a slider's arrow keys do (WAI-ARIA slider pattern).
  const size = pressedOf(event, ['larger', 'smaller'])
  if (!size || !note || event.defaultPrevented || document.body.dataset.view !== 'reading') return
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.isComposing || note.selection.page === null) return
  if (!event.target.closest || event.target.closest(KEEPS_KEYS)
    || document.querySelector(OVERLAY) || note.marquee || note.drag || (note.resize && !note.resize.stepped)) return
  event.preventDefault()
  void stepSize(size === 'larger')
})

/**
 * Makes `made` through `edit`, saying why when it is not kept, and resolves whether it was kept; the selection is not
 * drawn again while it is made.
 */
async function makeEdit(shown, facts, made) {
  shown.saving = true
  try {
    await edit(made)
    return true
  } catch (error) {
    if (error.kind !== EDITING_OFF) say(COPY.editFailure({ reason: error.kind }, facts))
    return false
  } finally {
    shown.saving = false
  }
}

/** Whether `selection` holds a picture an edit ahead inserts (#264): no target names it until it is sent. */
async function holdsInserted(shown, { page, ids }) {
  const elements = await elementsOf(shown, page).catch(() => [])
  return elements.some(({ number, inserted }) => inserted && ids.includes(number))
}

// MARK: Delete, Backspace and Cut

/**
 * Delete, Backspace and Cut (#883) remove the selection as one edit through `edit`: its target, `'removed'` as its
 * effect (#893) and the boxes it removes as `{ remove }`, which each connection writes in its own form
 * (`connection.js`). Undo (#314) puts back all of its elements at once, as it does for any edit.
 * A removal the shared writer refuses (a picture, a text box, a shape) is refused here, before the clipboard or the
 * queue: the reader's `copy` is asked once, over the copy the selection was made on, so the page keeps no rule of
 * which kinds are deleted. Cut copies first, and removes nothing when the clipboard refuses.
 * shortcut: the asking writes the whole note once more; measure it against the 3 s ceiling (#263) and ask
 * the reader for the one answer when a page of 500 strokes needs it.
 */
async function removeSelection(cut) {
  const shown = note
  const { selection } = shown
  if (selection.page === null || shown.removing) return
  if (!shown.editable) return say(shown.check.problem ? COPY.readOnly(shown.check) : COPY.readOnlyAt(shown.route))
  const facts = { name: shown.name, route: shown.route }
  shown.removing = true
  try {
    // A send since the selection may have left another copy (#314): the edit is made on the one kept now.
    if (shown.id && (await noteOf(shown.id).catch(() => null))?.hash !== shown.hash) await followQueue().catch(logFailure)
    const where = await whereSelected(shown, selection)
    if (where.boxes.some((box) => box === null)) return say(COPY.editFailure({ reason: MISSING.element }, facts))
    if (!where.target) return say(await holdsInserted(shown, selection) ? COPY.insertedWaits(shown.route === COMPUTER) : COPY.editFailure({ reason: NO_TARGET }, facts))
    const keptAs = await keptId(shown)
    if (shown !== note) return
    if (!keptAs) return say(COPY.libraryFailure('notKept', shown.name))
    const { refused } = await shown.worker.call('copy', [{ target: where.target, effect: 'removed' }])
    if (refused.length > 0) return say(COPY.deleteRefused)
    if (cut && !await copyToClipboard(shown, selection)) return say(COPY.cutFailed)
    say('')
    const edited = { selection, count: selection.ids.length }
    shown.painted = { selection, target: where.target, boxes: where.boxes }
    const kept = await makeEdit(shown, facts, {
      note: shown.id, base: shown.hash, target: where.target, effect: 'removed', change: { remove: where.frames },
    })
    // A removal not kept removed nothing (#1004): makeEdit said why, and the selection stays.
    if (!kept || shown !== note) return
    await setSelection(NONE)
    $('selection-said').textContent = COPY.removed(edited.count, selection.page)
  } catch (error) {
    logFailure(error)
    say(COPY.editFailure({ reason: 'notSaved' }, facts))
  } finally {
    shown.removing = false
  }
}

/**
 * The attribute that marks what Ink Pages cut or copied (#883) in the clipboard's HTML: its value is the reader's
 * clipping of the selection, which its own paste writes back (#327).
 */
const INK_MARK = 'data-ink-pages'

/** `text` as the value of an HTML attribute in double quotes. */
const attributeValue = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')

/**
 * Puts the selection on the clipboard, and resolves to the reader's clipping once the clipboard took it, else to null: a picture of it, its ink alone and
 * cut along each shape, for any app; the same picture as HTML marked with the reader's clipping, for Ink Pages' own
 * paste (#327); and the words the tablet recognized inside it as plain text, when it recognized any. Each is promised
 * to the clipboard in the same step, so the key press that asked for it still counts when the page is drawn.
 * shortcut: the clipping holds strokes and pictures alone, as the shared writer inserts no text box or shape yet;
 * the paste names what it left out.
 */
async function copyToClipboard(shown, selection) {
  const page = shown.pages[selection.page]
  const clipping = shown.worker.call('clipping', page.page, selection.ids).catch((error) => {
    logFailure(error)
    return null
  })
  const picture = (async () => {
    const parts = await Promise.all([
      shown.worker.call('outlines', page.page, selection.ids),
      shown.worker.call('draw', page.page, PARTS.ink), shown.worker.call('draw', page.page, PARTS.paper),
    ])
    const { ink } = cut(page, ...parts, { dx: 0, dy: 0 })
    return new Promise((done, fail) => ink.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'))
  })()
  // The same picture as HTML, marked as Ink Pages' own, so its paste can tell its cut from a picture (#881); other apps
  // paste the picture from either.
  const marked = picture.then(async (blob) => {
    const address = await new Promise((done, fail) => {
      const reading = new FileReader()
      reading.addEventListener('load', () => done(reading.result))
      reading.addEventListener('error', () => fail(reading.error))
      reading.readAsDataURL(blob)
    })
    const value = attributeValue(JSON.stringify(await clipping))
    return new Blob([`<img ${INK_MARK}="${value}" alt="" src="${address}">`], { type: 'text/html' })
  })
  // A selection the reader cannot read into a clipping is not copied at all, so no paste of it fails later.
  const found = await clipping
  if (!found) return null
  try {
    const kinds = { 'image/png': picture, 'text/html': marked, ...(found.text && { 'text/plain': new Blob([found.text], { type: 'text/plain' }) }) }
    await navigator.clipboard.write([new ClipboardItem(kinds)])
    return found
  } catch (error) {
    logFailure(error)
    return null
  }
}

/**
 * Copy (#327): the selection on the clipboard, as Cut puts it, and nothing removed; a note that takes no edit is
 * copied too, as what it holds is the person's own.
 */
async function copySelection() {
  const shown = note
  const { selection } = shown
  if (selection.page === null) return
  const copied = await copyToClipboard(shown, selection)
  if (shown !== note) return
  if (!copied) return say(COPY.copyFailed)
  // A copy of shapes alone is a picture for other apps: the bar says Ink Pages cannot paste it.
  say(copied.elements.length === 0 && !copied.text ? COPY.copiedAsPicture(copied.held) : '')
  announce(COPY.copied(selection.ids.length, selection.page))
}

/** Duplicate (#335): the selection once more on its page, one step beside it, selected; a run of them is evenly spaced. */
async function duplicateSelection() {
  const shown = note
  const { page, ids } = shown.selection
  if (page === null) return
  try {
    const clipping = await shown.worker.call('clipping', shown.pages[page].page, ids)
    if (shown === note) await pasteClipping(clipping, null, page)
  } catch (error) {
    logFailure(error)
    say(COPY.duplicateFailed)
  }
}

/** Says `text` to a screen reader, also when it is the sentence said last, which a live region would not repeat. */
function announce(text) {
  $('selection-said').textContent = ''
  requestAnimationFrame(() => {
    $('selection-said').textContent = text
  })
}

// MARK: Convert to Text

const convertAsk = $('convert')

/**
 * Convert to Text (#342): a dialog shows the words the tablet recognized inside the selection, the reader's `convert`
 * (the core's `TextConversion`), in a field the person corrects, and asks whether the handwriting is replaced or
 * kept; nothing changes before Convert, and Escape and Cancel change nothing. A selection with no recognized word says
 * so and leaves the field empty to type in.
 * shortcut: the optional reader of handwriting the tablet did not read is offered here once it exists (#975).
 */
async function askConvert() {
  const shown = note
  const { selection } = shown
  if (selection.page === null || convertAsk.open) return
  const blocked = insertBlocked(shown)
  if (blocked) return say(blocked)
  const found = await shown.worker.call('convert', { page: selection.page, ids: selection.ids }).catch((error) => {
    logFailure(error)
    return null
  })
  if (shown !== note) return
  if (!found) return say(COPY.convertUnread)
  convertAsk.selection = selection
  const words = {
    title: COPY.convertTitle, detail: found.recognized ? COPY.convertFound : COPY.convertNone, 'text-label': COPY.convertTextLabel,
    'ink-legend': COPY.convertInk, 'replace-label': COPY.convertReplace, 'keep-label': COPY.convertKeep,
    cancel: COPY.convertCancel, go: COPY.convertGo, notice: '',
  }
  for (const [part, said] of Object.entries(words)) $(`convert-${part}`).textContent = said
  $('convert-text').removeAttribute('aria-invalid')
  $('convert-text').value = found.text
  $('convert-replace').checked = true
  convertAsk.returnValue = 'cancel'
  convertAsk.showModal()
  $('convert-text').focus()
}

$('convert-cancel').addEventListener('click', () => convertAsk.close('cancel'))
$('convert').addEventListener('submit', (event) => {
  event.preventDefault()
  const text = $('convert-text').value.trimEnd()
  const refuse = (sentence) => {
    $('convert-notice').textContent = sentence
    $('convert-text').setAttribute('aria-invalid', 'true')
    $('convert-text').focus()
  }
  if (text.trim() === '') return refuse(COPY.convertEmpty)
  if (text.length > EDIT_LIMITS.text.most) return refuse(COPY.convertTooLong(EDIT_LIMITS.text.most))
  if (convertAsk.busy) return
  convertAsk.busy = true
  void convertSelection(convertAsk.selection, text, $('convert-keep').checked).then((refusal) => {
    if (refusal) {
      $('convert-notice').textContent = refusal
      return
    }
    convertAsk.close('go')
  }).finally(() => {
    convertAsk.busy = false
  })
})

/**
 * Makes the text box of Convert to Text as one edit through `edit`, and resolves to a sentence for the dialog when it
 * made none. Replaced, the edit is the removal of the selection with the text box inserted after it: its target,
 * `'removed'` as its effect and `{ remove, insert }` as its change, so one Undo brings the handwriting back (its backup
 * once sent, as for any removal); the writer's own refusal is asked first with the reader's `copy`, as Delete asks it.
 * Kept, it is an insert alone, as a paste is. The text box is then selected.
 */
async function convertSelection(selection, text, keepInk) {
  const shown = note
  if (!shown || shown.inserting) return null
  const blocked = insertBlocked(shown)
  if (blocked) return blocked
  const facts = { name: shown.name, route: shown.route }
  shown.inserting = true
  try {
    if (shown.id && (await noteOf(shown.id).catch(() => null))?.hash !== shown.hash) await followQueue().catch(logFailure)
    const where = await whereSelected(shown, selection)
    if (where.boxes.some((box) => box === null)) return COPY.editFailure({ reason: MISSING.element }, facts)
    if (!keepInk && !where.target) return await holdsInserted(shown, selection) ? COPY.insertedWaits(shown.route === COMPUTER) : COPY.editFailure({ reason: NO_TARGET }, facts)
    const keptAs = await keptId(shown)
    if (shown !== note) return null
    if (!keptAs) return COPY.libraryFailure('notKept', shown.name)
    const { element } = await shown.worker.call('convert', { page: selection.page, ids: selection.ids, text, keepInk })
    const made = keepInk
      ? { target: await shown.worker.call('target', selection.page, []), effect: null, change: { insert: [element] } }
      : { target: where.target, effect: 'removed', change: { remove: where.frames, insert: [element] } }
    if (!made.target) return COPY.editFailure({ reason: NO_TARGET }, facts)
    if (!keepInk) {
      const { refused } = await shown.worker.call('copy', [{ target: made.target, effect: 'removed', insert: [element] }])
      if (refused.length > 0) return COPY.convertKeepOnly
    }
    if (shown !== note) return null
    say('')
    const kept = await makeEdit(shown, facts, { note: shown.id, base: shown.hash, ...made })
    if (!kept || shown !== note) return null
    // What was just drawn is the last of what the edits ahead insert on its page.
    shown.elements.delete(selection.page)
    const added = (await elementsOf(shown, selection.page)).filter(({ inserted }) => inserted).slice(-1)
    await setSelection(added.length > 0 ? { page: selection.page, ids: added.map(({ number }) => number) } : NONE)
    if (added.length > 0) showInView(shown.pages[selection.page], around(added.map(({ frame }) => frame)))
    $('selection-said').textContent = COPY.converted(selection.page, !keepInk)
    return null
  } catch (error) {
    logFailure(error)
    return COPY.editFailure({ reason: 'notSaved' }, facts)
  } finally {
    shown.inserting = false
  }
}

/**
 * The keys of the commands (#883, #327): Delete or Backspace remove, Control or Command with X cuts and with C copies.
 * A field, a list, a menu and a dialog keep their own keys, so typing and picking never remove the selection.
 */
addEventListener('keydown', (event) => {
  if (!note || event.defaultPrevented || document.body.dataset.view !== 'reading' || event.altKey || event.isComposing) return
  const command = pressedOf(event, ['cut', 'copy', 'delete'])
  if (!command) return
  if (!event.target.closest || event.target.closest(KEEPS_KEYS)
    || document.querySelector(OVERLAY) || note.selection.page === null) return
  event.preventDefault()
  void (command === 'copy' ? copySelection() : removeSelection(command === 'cut'))
})

// MARK: Commands

const menu = $('edit-menu')
const insertMenu = $('insert-menu')
const downloadMenu = $('download-menu')
/** The bar's menus, each with the button that opens it. */
const MENUS = [[menu, $('edit')], [insertMenu, $('insert')], [downloadMenu, $('download')]]
// A shell that keeps no edit offers no way to make one: the bar shows no Edit, Insert, Undo or Redo (#997).
for (const id of ['edit', 'insert', 'undo', 'redo']) $(id).hidden = !shell.offers.keep
/**
 * The commands of what is selected (#898), in the order of the menu: one list feeds the bar's Edit and the
 * context menu, so the two never differ. Each one is one entry: its name in `COPY.commands`, its keys, if any,
 * whether it can run now, why not when it says so under its name (#1018), and what it does on `page`, the page
 * of the selection, else the page pointed at or in view. Insert has its own button and list (#919); Undo and Redo are in the bar (`undo.js`).
 */
const COMMANDS = [
  { name: 'cut', can: () => note.selection.ids.length > 0, run: () => removeSelection(true) },
  { name: 'copy', can: () => note.selection.ids.length > 0, run: () => copySelection() },
  // No keys: Control+D and Command+D are Brave's own, which save a bookmark.
  { name: 'duplicate', can: () => note.selection.ids.length > 0, run: () => duplicateSelection() },
  { name: 'delete', can: () => note.selection.ids.length > 0, run: () => removeSelection(false) },
  { name: 'convertText', can: () => note.selection.ids.length > 0, run: () => askConvert() },
  ...Object.keys(MOVES).map((name) => ({
    name, can: () => note.selection.ids.length > 0, run: () => nudge(name, false),
  })),
  ...[['larger', true], ['smaller', false]].map(([name, larger]) => ({
    name,
    can: () => canResize() === true,
    why: () => (canResize() === false ? COPY.resizeWhy : null),
    run: () => stepSize(larger),
  })),
  ...[[ALIGNMENTS, 'align', 'alignWhy'], [DISTRIBUTIONS, 'distribute', 'distributeWhy']].flatMap(([names, prefix, reason]) => names.map((name) => ({
    name: `${prefix}${name[0].toUpperCase()}${name.slice(1)}`,
    can: () => Boolean(arranged()?.[name]),
    // Said once under the last of its group, while too few elements are selected.
    why: () => (arranged() && !arranged()[name] ? COPY[reason] : null),
    run: () => arrangeSelection(name),
  }))),
  { name: 'selectAll', can: () => true, run: (page) => selectAll(page) },
  { name: 'deselect', can: () => note.selection.ids.length > 0, run: () => setSelection(NONE) },
  // A page command (#341): named for the page it acts on, and dimmed with the core's reason, as the menu opened.
  {
    name: 'turnPage', can: () => turning?.can === true, why: () => turning?.why ?? null, busy: () => turning?.asking === true,
    label: () => (turning ? COPY.turnTo(turning.landscape) : COPY.commands.turnPage), run: (page) => turnOn(page),
  },
]
/** What Turn Page says for the page the open Edit menu acts on (`turnEntry`), asked as the menu opens (#341); `asking` until the answer. */
let turning = null
/** The openings of the Edit menu: one asked again before the last one answered shows alone. */
let menuOpenings = 0
/**
 * What the Insert button lists (#919), in its order: one entry each, its name in `COPY.inserts` and what it does.
 * Only what works is listed: typed text joins once the shared writer writes it in the browser (#976). Pages with
 * Background (#340) acts on the page the open list was opened on.
 */
const INSERTS = [
  { name: 'picture', run: () => choosePicture() },
  { name: 'backgrounds', run: () => chooseBackgrounds(note, backgroundsLike) },
]
/** The page that Pages with Background makes new pages like, as the Insert list opened (#340). */
let backgroundsLike = 0
/** The openings of the Insert list: an answer for one opened before the last one is dropped. */
let insertOpenings = 0
/**
 * What Download a Copy lists (#901), in its order: one entry each, its name in `COPY.downloads` and what it does. The
 * note's file is the copy of #887; the others are what the page shows, and the text, which names the pages not read (#941).
 */
const DOWNLOADS = [
  { name: 'note', run: () => downloadCopy() },
  { name: 'joined', run: () => chooseJoined() },
  { name: 'png', run: () => exportPage() },
  { name: 'pdf', run: () => exportNote(EXPORTS.pdf) },
  // Shown only while the page list selects several pages (#920).
  { name: 'selectedPdf', run: () => exportNote(EXPORTS.pdf, note.picked.pages) },
  { name: 'text', run: () => exportNote(EXPORTS.text) },
  { name: 'copyText', run: () => exportNote(EXPORTS.copy) },
]
/** The page the open menu was opened on, for a command when nothing is selected. */
let menuPage = null
/** The space between the menu and the window's edge, and between Edit and the menu under it, in CSS pixels. */
const MENU_MARGIN = 16
const MENU_GAP = 4

for (const command of COMMANDS) {
  const keys = element('span', { className: 'keys', textContent: KEYS[command.name] ? keysShown(command.name, isMac)[0] : '' })
  keys.setAttribute('aria-hidden', 'true')
  // Why it cannot run, under its name, for a command that says so (#1018).
  const why = command.why && element('span', { className: 'why', id: `command-why-${command.name}`, hidden: true })
  const item = element('button', { type: 'button', tabIndex: -1 }, element('span', { textContent: COPY.commands[command.name] }), keys, ...(why ? [why] : []))
  item.setAttribute('role', 'menuitem')
  if (KEYS[command.name]) item.setAttribute('aria-keyshortcuts', KEYS[command.name])
  item.dataset.command = command.name
  item.addEventListener('click', () => {
    if (item.getAttribute('aria-disabled') === 'true') return
    const page = note.selection.page ?? menuPage ?? note.page
    menu.hidePopover()
    void command.run(page)
  })
  menu.append(item)
}

for (const entry of INSERTS) {
  // Why nothing can be inserted, under the entry's name: the reason the note already has (#919).
  const why = element('span', { className: 'why', id: `insert-why-${entry.name}`, hidden: true })
  const item = element('button', { type: 'button', tabIndex: -1 }, element('span', { textContent: COPY.inserts[entry.name] }), why)
  item.setAttribute('role', 'menuitem')
  item.dataset.insert = entry.name
  item.addEventListener('click', () => {
    if (item.getAttribute('aria-disabled') === 'true') return
    insertMenu.hidePopover()
    void entry.run()
  })
  insertMenu.append(item)
}

for (const entry of DOWNLOADS) {
  const item = element('button', { type: 'button', tabIndex: -1 }, element('span', { textContent: COPY.downloads[entry.name] }))
  item.setAttribute('role', 'menuitem')
  item.setAttribute('aria-disabled', 'false')
  item.dataset.download = entry.name
  // Selected Pages as PDF shows only while the page list selects several pages (#920).
  item.hidden = entry.name === 'selectedPdf'
  item.addEventListener('click', () => {
    downloadMenu.hidePopover()
    void entry.run()
  })
  downloadMenu.append(item)
}

/** The id of the table in the reader's list: the one entry that asks for rows and columns first (#351). */
const TABLE = 'table'
/** The lines a table has besides one for each row and each column: its two outer edges. */
const TABLE_EDGES = 2
let shapesListed = false

/**
 * Adds the shapes and the table to the Insert menu, one item for each id the reader lists, under a separator; the
 * page names no shape (#351). It runs once, with the first note that opens the menu: the list is the core's.
 */
async function fillShapes(shown) {
  if (shapesListed) return
  const ids = await shown.worker.call('shapes')
  if (shapesListed) return
  shapesListed = true
  const rule = element('div', {})
  rule.setAttribute('role', 'separator')
  insertMenu.append(rule)
  for (const id of ids) {
    const why = element('span', { className: 'why', id: `insert-why-${id}`, hidden: true })
    const item = element('button', { type: 'button', tabIndex: -1 }, element('span', { textContent: COPY.inserts[id] }), why)
    item.setAttribute('role', 'menuitem')
    item.dataset.insert = id
    item.addEventListener('click', () => {
      if (item.getAttribute('aria-disabled') === 'true') return
      insertMenu.hidePopover()
      if (id === TABLE) askTable()
      else void pasteClipping({ elements: [], held: [] }, { id })
    })
    insertMenu.append(item)
  }
}

/** The items of a menu, in their order. */
const itemsOf = (which) => [...which.querySelectorAll('[role=menuitem]:not([hidden])')]

/**
 * Shows the menu `which` at `anchor`, a point of the window; the focus goes to its first item that can run, and
 * back to `opener`, its button in the bar, else where it was, when it closes. Its button says it is open only when it
 * opened it.
 */
function showMenu(which, anchor, opener = null) {
  closeMenu()
  // A press on the button gives it the focus, as a click does, so the browser gives it back there.
  opener?.focus()
  which.returnTo = opener ?? document.activeElement
  which.showPopover()
  const { width, height } = which.getBoundingClientRect()
  const left = Math.max(Math.min(anchor.x, innerWidth - width - MENU_MARGIN), MENU_MARGIN)
  const top = anchor.y + height <= innerHeight - MENU_MARGIN ? anchor.y : Math.max(anchor.y - height, MENU_MARGIN)
  Object.assign(which.style, { left: `${left}px`, top: `${top}px` })
  for (const [one, button] of MENUS) button.setAttribute('aria-expanded', String(one === which && opener === button))
  ;(itemsOf(which).find((item) => item.getAttribute('aria-disabled') === 'false') ?? itemsOf(which)[0]).focus()
}

/** Opens the Edit menu at `anchor`, a point of the window, for the commands of `page`; `opener` is the bar's Edit. */
function openMenu(anchor, page, opener = null) {
  if (!note || !shell.offers.keep) return
  const shown = note
  const opening = (menuOpenings += 1)
  const turned = shown.selection.page ?? page ?? shown.page
  menuPage = page
  // Turn Page asks the reader, which writes the turned note to know: the menu does not wait for it (#341).
  turning = { landscape: toLandscape(shown, turned), can: false, why: null, asking: true }
  markCommands()
  showMenu(menu, anchor, opener)
  void turnOf(shown, turned).then((answer) => {
    if (shown !== note || opening !== menuOpenings || !menu.matches(':popover-open')) return
    turning = answer
    markCommands()
  })
}

/** Dims each command of the Edit menu that cannot run now, with the reason under it for one that says so. */
function markCommands() {
  const whys = COMMANDS.map((command) => command.why?.() ?? null)
  for (const [at, command] of COMMANDS.entries()) {
    const item = menu.children[at]
    item.setAttribute('aria-disabled', String(!command.can()))
    if (command.label) item.firstChild.textContent = command.label()
    if (command.busy?.()) item.setAttribute('aria-busy', 'true')
    else item.removeAttribute('aria-busy')
    const reason = item.querySelector('.why')
    if (!reason) continue
    // Entries next to each other with one reason show it once, under the last; each is described by it.
    let last = at
    while (whys[at] && whys[last + 1] === whys[at]) last += 1
    Object.assign(reason, { textContent: whys[at] ?? '', hidden: !whys[at] || last !== at })
    if (whys[at]) item.setAttribute('aria-describedby', menu.children[last].querySelector('.why').id)
    else item.removeAttribute('aria-describedby')
  }
}

/**
 * Opens the Insert menu under its button. On a note that cannot take an edit each entry is dimmed and says why,
 * in the menu, which covers the pages and never moves them (#919).
 */
async function openInsertMenu() {
  if (!note) return
  await fillShapes(note).catch(() => say(COPY.insertShapesFailed))
  if (!note) return
  const why = insertBlocked(note)
  // The reason shows once, under the last entry, and describes each one (the list has many entries, #351).
  const items = itemsOf(insertMenu)
  const last = items.at(-1).querySelector('.why')
  for (const item of items) {
    const reason = item.querySelector('.why')
    Object.assign(reason, { textContent: reason === last ? (why ?? '') : '', hidden: !why || reason !== last })
    item.setAttribute('aria-disabled', String(Boolean(why)))
    item.removeAttribute('aria-busy')
    if (why) item.setAttribute('aria-describedby', last.id)
    else item.removeAttribute('aria-describedby')
  }
  // Pages with Background asks the reader and the queue: the list does not wait for them (#340).
  const shown = note
  const opening = (insertOpenings += 1)
  backgroundsLike = shown.selection.page ?? shown.page
  const entry = insertMenu.querySelector('[data-insert=backgrounds]')
  if (!why) markEntry(entry, { can: false, why: null, busy: true })
  const { left, bottom } = $('insert').getBoundingClientRect()
  showMenu(insertMenu, { x: left, y: bottom + MENU_GAP }, $('insert'))
  if (why) return
  const answer = await backgroundsEntry(shown, backgroundsLike).catch((error) => {
    if (!error.kind) logFailure(error)
    return { can: false, why: COPY.backgroundsFailure(error.kind, shown) }
  })
  if (shown === note && opening === insertOpenings && insertMenu.matches(':popover-open')) markEntry(entry, answer)
}

/** Marks an entry of a menu that `can` run or not, `busy` while it is asked, with `why` under its name when it says so. */
function markEntry(item, { can, why, busy = false }) {
  item.setAttribute('aria-disabled', String(!can))
  if (busy) item.setAttribute('aria-busy', 'true')
  else item.removeAttribute('aria-busy')
  const reason = item.querySelector('.why')
  Object.assign(reason, { textContent: why ?? '', hidden: !why })
  if (why) item.setAttribute('aria-describedby', reason.id)
  else item.removeAttribute('aria-describedby')
}

function closeMenu() {
  for (const [one] of MENUS) if (one.matches(':popover-open')) one.hidePopover()
}

for (const [which, button] of MENUS) {
  which.addEventListener('toggle', (event) => {
    if (event.newState !== 'closed') return
    button.setAttribute('aria-expanded', 'false')
    // Escape, a command or Tab leave the focus where it was; a click elsewhere keeps the focus it gave.
    if (which.contains(document.activeElement) || document.activeElement === document.body) {
      (which.returnTo?.isConnected ? which.returnTo : view).focus()
    }
  })

  // The arrows, Home and End move in the menu; Tab closes it, as Escape does.
  which.addEventListener('keydown', (event) => {
    const items = itemsOf(which)
    const at = items.indexOf(document.activeElement)
    const last = items.length - 1
    const to = { nextItem: at === last ? 0 : at + 1, previousItem: at <= 0 ? last : at - 1, firstItem: 0, lastItem: last }[pressedOf(event, ITEM_KEYS)]
    if (to !== undefined) {
      event.preventDefault()
      items[to].focus()
    } else if (event.key === 'Tab') {
      event.preventDefault()
      which.hidePopover()
    }
  })

  // The bar's button opens its menu under it, and closes it when it is open: a press on it while open closes it first.
  let openAtPress = false
  button.addEventListener('pointerdown', () => { openAtPress = which.matches(':popover-open') })
  button.addEventListener('click', () => {
    const wasOpen = openAtPress || which.matches(':popover-open')
    openAtPress = false
    if (wasOpen) return closeMenu()
    if (which === insertMenu) return openInsertMenu()
    const { left, bottom } = button.getBoundingClientRect()
    if (which === downloadMenu) {
      // An export already on its way takes no second one.
      if (note && button.getAttribute('aria-disabled') !== 'true') showMenu(downloadMenu, { x: left, y: bottom + MENU_GAP }, button)
      return
    }
    openMenu({ x: left, y: bottom + MENU_GAP }, null, button)
  })
}

/** A right click on a page selects what is under it, unless it is selected, and opens the menu there. */
async function contextOn(page, at) {
  const shown = note
  try {
    const { selection, hit } = await clickOn(shown, page, at, false)
    const onSelection = hit !== null && shown.selection.page === page.page && shown.selection.ids.includes(hit)
    if (shown === note && !onSelection) await setSelection(selection)
  } catch (error) {
    await sayNotSelected(shown, page.page, error)
  }
  if (shown === note) openMenu({ x: at.clientX, y: at.clientY }, page.page)
}

/** The keyboard's menu key and Shift+F10 open the menu under the selection, else at the top of the pages in view. */
function openMenuByKeys() {
  const { selection, pages, page } = note
  const shown = selection.page === null ? [] : [...pages[selection.page].chosen.querySelectorAll('.box')].map((box) => box.getBoundingClientRect())
  const pane = view.getBoundingClientRect()
  const x = shown.length > 0 ? Math.min(...shown.map(({ left }) => left)) : pane.left + MENU_MARGIN
  const y = shown.length > 0 ? Math.max(...shown.map(({ bottom }) => bottom)) : pane.top + MENU_MARGIN
  openMenu({ x: Math.min(Math.max(x, pane.left), pane.right), y: Math.min(Math.max(y, pane.top), pane.bottom) }, page)
}

view.addEventListener('keydown', (event) => {
  if (!note || !pressed(event, 'menu')) return
  event.preventDefault()
  openMenuByKeys()
})

view.addEventListener('contextmenu', (event) => {
  if (!note) return
  // The keys that opened the menu may open the browser's own too: one menu is open at a time.
  if (menu.matches(':popover-open')) return event.preventDefault()
  const page = pageAt(event)
  if (!page || page.failure) return
  event.preventDefault()
  void contextOn(page, { clientX: event.clientX, clientY: event.clientY })
})

// Escape ends a drag and sends nothing, and a marquee keeping the selection as it was (#1010); with neither, it
// clears the selection. A field, a dialog and a menu keep their own Escape.
addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !note || document.body.dataset.view !== 'reading') return
  if (note.marquee) {
    event.preventDefault()
    press = null
    return void endMarquee(note.marquee, true)
  }
  if (press && !note.drag && !note.resize) {
    // A press the reader has not answered yet (#1020): it ends as cancelled when the answer comes.
    event.preventDefault()
    press.up = press.cancelled = true
    press = null
    return
  }
  if (note.drag?.nudged) {
    event.preventDefault()
    return void endNudge(note.drag, true)
  }
  if (note.resize?.stepped) {
    event.preventDefault()
    return void endStep(note.resize, true)
  }
  if (note.resize) {
    event.preventDefault()
    press = null
    return void endResize(note.resize, true)
  }
  if (note.drag) {
    event.preventDefault()
    press = null
    return void endDrag(note.drag, true)
  }
  if (isField(event.target) || document.querySelector(OVERLAY) || note.selection.page === null) return
  event.preventDefault()
  void setSelection(NONE)
})

// MARK: Insert

/**
 * The most an inserted picture's PNG may be, as base64: the size limit of one edit (`MOST_CHANGE` of queue.js), less
 * room for the rest of the edit. A larger one is made smaller until it fits (#264).
 */
const MOST_PICTURE = MOST_CHANGE - 16 * 1024
/** How many times a picture is made smaller to fit, and the share it keeps of each step's guess, so the next one fits. */
const SHRINKS = 6
const SHRINK = 0.9
/** The kind of an inserted picture, as the shared writer and the tablet's helper read it. */
const PICTURE = 'picture'

// MARK: Turn a page

/** What Turn Page says for page `page` of `shown` (#341): on a note that takes no edit, the reason the page has. */
async function turnOf(shown, page) {
  const landscape = toLandscape(shown, page)
  if (!shown.editable) return { landscape, can: false, why: insertBlocked(shown) }
  try {
    return await turnEntry(shown, page)
  } catch (error) {
    if (!error.kind) logFailure(error)
    return { landscape, can: false, why: COPY.turnFailure(error.kind, shown) }
  }
}

/**
 * Turn Page to Landscape or Portrait (#341), on page `page` of the open note: `turnPage` replaces the note, and the
 * page lays it out again (`follow` of undo.js), the turned page in view. Ink that would leave the page is selected and
 * named in the bar, and nothing changes.
 */
async function turnOn(page) {
  const shown = note
  if (shown.turning) return
  shown.turning = true
  const wait = setTimeout(() => { if (shown === note) say(COPY.turning(page)) }, QUIET_WAIT)
  try {
    const done = await turnPage(shown, page, { module, ask: askEditing })
    clearTimeout(wait)
    if (shown !== note) return
    if (!done) return say()
    if (done.refusal) return say(done.refusal)
    if (done.hidden) {
      await setSelection({ page, ids: done.hidden })
      const frames = (await elementsOf(shown, page)).filter(({ number }) => done.hidden.includes(number)).map(({ frame }) => frame)
      if (shown === note && frames.length > 0) showInView(shown.pages[page], around(frames))
      // The arrow keys move the selection from the pages, as the sentence asks.
      if (shown === note) view.focus()
      return say(COPY.turnHides(done.hidden.length, page, done.landscape))
    }
    await followQueue()
    if (note === shown) return say()
    choose(page)
    announce(COPY.turned(page, done.landscape))
  } catch (error) {
    if (!error.kind) logFailure(error)
    if (shown === note) say(COPY.turnFailure(error.kind, shown))
  } finally {
    clearTimeout(wait)
    shown.turning = false
  }
}

/** Why the open note takes no insert: the reason the page already has, or none (#919). */
function insertBlocked(shown) {
  if (!shown.editable) return shown.check.problem ? COPY.readOnly(shown.check) : COPY.readOnlyAt(shown.route)
  if (shown.copyOnly) return COPY.insertCopyOnly(shown.name)
  return null
}

/** Insert › Picture…: the system's own file dialog, for pictures. */
function choosePicture() {
  $('picture').value = ''
  $('picture').click()
}

/**
 * Each page seen in the view, for the core's place rule (#881): its place, the part of it that is seen in page pixels,
 * and how much of the view it fills, in CSS pixels.
 */
function seenPages() {
  const pane = view.getBoundingClientRect()
  return note.pages.flatMap((page) => {
    if (!page.near || page.failure) return []
    const box = page.sheet.getBoundingClientRect()
    const [left, top] = [Math.max(box.left, pane.left), Math.max(box.top, pane.top)]
    const [right, bottom] = [Math.min(box.right, pane.right), Math.min(box.bottom, pane.bottom)]
    if (right <= left || bottom <= top) return []
    const [across, down] = [page.width / box.width, page.height / box.height]
    const at = (length, scale, most) => Math.min(Math.max(Math.round(length * scale), 0), most)
    return [{
      page: page.page, area: (right - left) * (bottom - top),
      seen: {
        left: at(left - box.left, across, page.width), top: at(top - box.top, down, page.height),
        right: at(right - box.left, across, page.width), bottom: at(bottom - box.top, down, page.height),
      },
    }]
  })
}

/** `picture` drawn at the size of `box`, in the Manta's greys by the core's tone rule: a grey PNG's bytes. */
async function tonedPicture(shown, picture, { left, top, right, bottom }) {
  const [width, height] = [right - left, bottom - top]
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, 0, 0, width, height)
  return shown.worker.call('toned', context.getImageData(0, 0, width, height).data, width, height)
}

/** Scrolls the view so that `box` of `page`, in page pixels, is in it, when it is not whole already. */
function showInView(page, { left, top, right, bottom }) {
  const sheet = page.sheet.getBoundingClientRect()
  const pane = view.getBoundingClientRect()
  const [across, down] = [sheet.width / page.width, sheet.height / page.height]
  const seen = { left: sheet.left + left * across, top: sheet.top + top * down, right: sheet.left + right * across, bottom: sheet.top + bottom * down }
  if (seen.left >= pane.left && seen.right <= pane.right && seen.top >= pane.top && seen.bottom <= pane.bottom) return
  scrollTo(view.scrollTop + (seen.top + seen.bottom) / 2 - (pane.top + pane.bottom) / 2,
    view.scrollLeft + (seen.left + seen.right) / 2 - (pane.left + pane.right) / 2)
}

/**
 * Inserts the picture `file` (#264): placed by the core's one rule, at `dropped`, the point of the window it was
 * dropped at, else in the middle of what is seen of the page that fills more of the view (#881); made to fit the
 * page's safe area and the size limit of an edit, and said when it was made smaller; in the Manta's greys. It is
 * one edit through `edit`, drawn at once, then selected and in view; Undo takes it back.
 */
async function insertPicture(file, dropped = null) {
  const shown = note
  if (!shown || shown.inserting) return
  const blocked = insertBlocked(shown)
  if (blocked) return say(blocked)
  const facts = { name: shown.name, route: shown.route }
  shown.inserting = true
  let picture = null
  try {
    const keptAs = await keptId(shown)
    if (shown !== note) return
    if (!keptAs) return say(COPY.libraryFailure('notKept', shown.name))
    try {
      picture = await createImageBitmap(file)
    } catch {
      return say(COPY.pictureUnread(file.name))
    }
    const under = dropped && pageAt(dropped)
    const at = under && !under.failure ? { page: under.page, ...pointOn(under, dropped) } : null
    const seen = seenPages()
    let made = null
    let widest = null
    for (let tries = 0; tries < SHRINKS && !made; tries += 1) {
      const placed = await shown.worker.call('place', { seen, at, width: picture.width, height: picture.height, widest })
      if (!placed) return say(COPY.noPageSeen)
      const png = base64(await tonedPicture(shown, picture, placed.box))
      const wide = placed.box.right - placed.box.left
      if (png.length <= MOST_PICTURE) made = { ...placed, png }
      else widest = Math.max(Math.floor(wide * Math.sqrt(MOST_PICTURE / png.length) * SHRINK), 1)
    }
    if (!made) return say(COPY.pictureTooLarge(file.name))
    // A send since the note opened may have left another copy (#314): the edit is made on the one kept now.
    if ((await noteOf(shown.id).catch(() => null))?.hash !== shown.hash) await followQueue().catch(logFailure)
    if (shown !== note) return
    const target = await shown.worker.call('target', made.page, [])
    if (!target) return say(COPY.editFailure({ reason: NO_TARGET }, facts))
    const insert = [{ kind: PICTURE, rect: made.box, png: made.png }]
    say('')
    const kept = await makeEdit(shown, facts, { note: shown.id, base: shown.hash, target, effect: null, change: { insert } })
    if (!kept || shown !== note) return
    const { left, top, right, bottom } = made.box
    const [width, height] = [right - left, bottom - top]
    // The picture just drawn is the last one the edits ahead insert on its page.
    shown.elements.delete(made.page)
    const added = (await elementsOf(shown, made.page)).findLast(({ inserted }) => inserted)
    if (added) await setSelection({ page: made.page, ids: [added.number] })
    showInView(shown.pages[made.page], made.box)
    if (width < picture.width) say(COPY.pictureSmaller(width, height, widest !== null))
    $('selection-said').textContent = COPY.pictureInserted(made.page)
  } catch (error) {
    logFailure(error)
    say(COPY.editFailure({ reason: 'notSaved' }, facts))
  } finally {
    picture?.close()
    shown.inserting = false
  }
}

$('picture').addEventListener('change', ({ target }) => { if (target.files[0]) void insertPicture(target.files[0]) })

const isOwnCut = (html) => html.includes(INK_MARK)

/** The clipping in the clipboard's HTML that Ink Pages cut or copied, or null for one it cannot read (#327). */
function clippingIn(html) {
  try {
    const value = new DOMParser().parseFromString(html, 'text/html').querySelector(`[${INK_MARK}]`)?.getAttribute(INK_MARK)
    const clipping = JSON.parse(value ?? 'null')
    return Array.isArray(clipping?.elements) && Array.isArray(clipping.held) ? clipping : null
  } catch {
    return null
  }
}

/**
 * Pastes what Ink Pages cut or copied (#327), on this note or another: its strokes and pictures as they were laid
 * out, by the core's place rule (`InsertPlace.clipping`), at the middle of what is seen of the page that fills more of
 * the view (#881). It is one edit through `edit`, drawn at once, then selected and in view; Undo takes it back. A text
 * box or a shape in it is named and left out; a clipping larger than the page's safe area is refused.
 * Duplicate (#335) is a paste in every way but its place, beside the selection, and its words: `copyOn` is its page.
 */
async function pasteClipping({ elements, held }, shape = null, copyOn = null) {
  const shown = note
  if (!shown || shown.inserting) return
  const blocked = insertBlocked(shown)
  if (blocked) return say(blocked)
  const twice = copyOn !== null
  const sayHeld = twice ? COPY.duplicateHeld : COPY.pasteHeld
  if (!shape && elements.length === 0) return say(sayHeld(held, false))
  const facts = { name: shown.name, route: shown.route }
  shown.inserting = true
  try {
    const keptAs = await keptId(shown)
    if (shown !== note) return
    if (!keptAs) return say(COPY.libraryFailure('notKept', shown.name))
    // A shape or a table of Insert (#351) is made and placed by the reader, and then is a paste in every other way.
    const pasted = twice ? await shown.worker.call('duplicate', { page: copyOn, elements, last: shown.duplicated ?? null })
      : await shown.worker.call(shape ? 'shape' : 'paste', { seen: seenPages(), ...(shape ?? { elements }) })
    if (!pasted && twice) return say(COPY.duplicateNoRoom)
    if (!pasted) return say(seenPages().length === 0 ? COPY.noPageSeen : shape ? COPY.shapeTooLarge : COPY.pasteTooLarge)
    // A send since the note opened may have left another copy (#314): the edit is made on the one kept now.
    if ((await noteOf(shown.id).catch(() => null))?.hash !== shown.hash) await followQueue().catch(logFailure)
    if (shown !== note) return
    const target = await shown.worker.call('target', pasted.page, [])
    if (!target) return say(COPY.editFailure({ reason: NO_TARGET }, facts))
    say('')
    const change = { insert: pasted.elements }
    const kept = await makeEdit(shown, facts, { note: shown.id, base: shown.hash, target, effect: null, change })
    if (!kept || shown !== note) return
    if (twice) shown.duplicated = pasted.last // the next one in a row keeps its step
    // What was just drawn is the last of what the edits ahead insert on its page.
    shown.elements.delete(pasted.page)
    const count = pasted.elements.length
    const added = (await elementsOf(shown, pasted.page)).filter(({ inserted }) => inserted).slice(-count)
    if (added.length > 0) await setSelection({ page: pasted.page, ids: added.map(({ number }) => number) })
    if (added.length > 0) showInView(shown.pages[pasted.page], around(added.map(({ frame }) => frame)))
    if (held.length > 0) say(sayHeld(held, true))
    $('selection-said').textContent = shape ? COPY.shapeInserted(COPY.inserts[shape.id], pasted.page)
      : (twice ? COPY.duplicated : COPY.pasted)(count, pasted.page)
  } catch (error) {
    logFailure(error)
    say(COPY.editFailure({ reason: 'notSaved' }, facts))
  } finally {
    shown.inserting = false
  }
}

const tableAsk = $('table')

/**
 * Insert › Table… asks for its rows and columns in a dialog (#351). A table has a line for each edge of a cell, and one
 * edit holds at most `EDIT_LIMITS.elements.most` elements, so the dialog refuses more before anything is made; Escape
 * and Cancel change nothing.
 */
function askTable() {
  const most = EDIT_LIMITS.elements.most
  $('table-title').textContent = COPY.tableTitle
  $('table-detail').textContent = COPY.tableDetail(most)
  $('table-rows-label').textContent = COPY.tableRows
  $('table-columns-label').textContent = COPY.tableColumns
  $('table-cancel').textContent = COPY.tableCancel
  $('table-go').textContent = COPY.tableInsert
  $('table-notice').textContent = ''
  for (const field of [$('table-rows'), $('table-columns')]) { field.removeAttribute('aria-invalid'); field.max = String(most - 1 - TABLE_EDGES) }
  tableAsk.returnValue = 'cancel'
  tableAsk.showModal()
  $('table-rows').focus()
}

$('table-cancel').addEventListener('click', () => tableAsk.close('cancel'))
$('table').addEventListener('submit', (event) => {
  event.preventDefault()
  const [rows, columns] = [$('table-rows'), $('table-columns')].map((field) => Number(field.value))
  const whole = (value) => Number.isInteger(value) && value >= 1
  const most = EDIT_LIMITS.elements.most
  const refuse = (sentence, fields) => {
    $('table-notice').textContent = sentence
    for (const field of [$('table-rows'), $('table-columns')]) field.setAttribute('aria-invalid', String(fields.includes(field)))
    fields[0].focus()
  }
  const both = [$('table-rows'), $('table-columns')]
  if (!whole(rows) || !whole(columns)) return refuse(COPY.tableNeedsNumbers, both.filter((field) => !whole(Number(field.value))))
  if (rows + columns + TABLE_EDGES > most) return refuse(COPY.tableTooMany(most), both)
  tableAsk.close('go')
  void pasteClipping({ elements: [], held: [] }, { id: TABLE, rows, columns })
})

/**
 * Paste on the page in view (#881), by Control or Command with V: what Ink Pages cut or copied lands as it was laid
 * out (#327), a picture by the same rule as a pick. Plain text (until #976) and anything else are refused with one
 * sentence, and nothing changes. A field keeps its own paste.
 */
addEventListener('paste', (event) => {
  if (!note || document.body.dataset.view !== 'reading' || isField(event.target)
    || event.target.closest?.('[contenteditable]') || document.querySelector('dialog[open]')) return
  event.preventDefault()
  const data = event.clipboardData
  const pictures = [...(data?.files ?? [])].filter(({ type }) => type.startsWith('image/'))
  const html = data?.getData('text/html') ?? ''
  if (isOwnCut(html)) {
    const clipping = clippingIn(html)
    return clipping ? void pasteClipping(clipping) : say(COPY.pasteCut)
  }
  if (pictures.length === 1) return void insertPicture(pictures[0])
  if (pictures.length > 1) return say(COPY.onePicture)
  say(data?.getData('text/plain') ? COPY.pasteText : COPY.pasteNothing)
})

// MARK: Sync

const said = $('sync-said')

/**
 * The status line of the open note (#448): Synced, Sending, Waiting or Cannot Sync, from its edits in the
 * queue and its recent sends, with the list of those sends behind the button. A note with neither shows no
 * line; one only on this computer says Not Downloaded or Downloaded once it has an edit (#683).
 */
async function showSync() {
  const shown = note
  let kept = null
  if (shown?.id) {
    try {
      kept = await syncOf(shown.id)
    } catch (error) {
      // The line keeps what it showed: a state it cannot read is never shown as Synced.
      logFailure(error)
      return
    }
  }
  if (shown !== note) return
  // A note only on this computer has no connection: its line says whether a downloaded copy holds its edits (#683).
  const state = kept && (kept.route === COMPUTER ? downloadState(kept.edits, kept.downloaded) : syncState(kept.edits, kept.events))
  const { route, events } = kept ?? {}
  // The line keeps its height with no state, so the pages never move when one comes (#826); empty, it is no landmark.
  $('sync-state').hidden = !state
  $('sync').inert = !state
  if (!state) {
    delete $('sync').dataset.state
    // The last edit discarded: its result stays on its row until the list is closed (#838).
    if ([...discards.values()].some((one) => one.note === shown?.id)) return void showUnsent(shown, route, [])
    $('sync-edits').replaceChildren()
    $('sync-edits-title').hidden = true
    if ($('sync-events').matches(':popover-open')) $('sync-events').hidePopover()
    said.textContent = ''
    return
  }
  const failure = state.edit ? COPY.editFailure(state.edit, { name: shown.name, route }) : ''
  $('sync').dataset.state = state.is
  $('sync-state').querySelector('use').setAttribute('href', `#icon-${state.is}`)
  $('sync-word').textContent = COPY.sync(state)
  // A screen reader hears the state when it changes, Cannot Sync with its sentence and its action.
  const sentence = COPY.syncSaid(state, route, failure)
  if (said.textContent !== sentence) said.textContent = sentence
  $('sync-failure').textContent = failure
  $('sync-failure').hidden = !failure
  showUnsent(shown, route, kept.edits)
  $('sync-list').replaceChildren(...events.map((event) => element('li', {},
    element('span', { textContent: COPY.syncEvent(event) }),
    element('time', { dateTime: new Date(event.at).toISOString(), textContent: COPY.syncTime(event.at) }))))
  $('sync-none').hidden = events.length > 0
}

/**
 * The edits of the open note not on the far side yet, each with Discard (#838), and the edits discarded in this
 * list, each with what happened to it, said on its own row; the rows go when the list closes.
 */
const discards = new Map()
function showUnsent(shown, route, queued) {
  const open = queued.filter((edit) => !discards.has(edit.key) && (edit.state !== STATE.refused || edit.reason !== REFUSED.changed))
  const rows = [...open.map((edit) => ({ edit })), ...[...discards.values()].filter((one) => one.note === shown.id)]
  $('sync-edits-title').hidden = rows.length === 0
  $('sync-edits-title').textContent = COPY.syncEditsTitle
  // The list is drawn again at each change: the row that has the keyboard's focus keeps it.
  const focused = document.activeElement?.closest('#sync-edits li')?.dataset.key
  $('sync-edits').replaceChildren(...rows.map((row) => unsentRow(shown, route, row)))
  const row = [...$('sync-edits').children].find((one) => one.dataset.key === focused)
  if (row) (row.querySelector('button') ?? row).focus()
}

/** One row: the edit's name and Discard; once discarded, the result, and Undo when the edit is already there. */
function unsentRow(shown, route, { edit, key = edit?.key, name = COPY.editName(edit.effect, insertedBy(edit.change)), said: result = null, undo = false, again = false }) {
  const discard = element('button', { type: 'button', textContent: COPY.discard, ariaLabel: COPY.discardLabel(name) })
  discard.addEventListener('click', () => void discardRow(shown, route, key, name, discard))
  const row = element('li', { tabIndex: -1 }, element('span', { textContent: name }))
  row.dataset.key = key
  if (result === null) {
    row.append(element('span', { className: 'acts' }, discard))
    return row
  }
  row.append(element('p', { className: 'said', role: 'status', textContent: result }))
  if (again) row.append(element('span', { className: 'acts' }, discard))
  if (undo) {
    const button = element('button', { type: 'button', textContent: COPY.discardUndo })
    button.addEventListener('click', () => { $('undo').click(); discards.delete(key); void showSync() })
    row.querySelector('p').after(element('span', { className: 'acts' }, button))
  }
  return row
}

/** Discards the edit `key`, which waits for a send to end, and says what happened on its row. */
async function discardRow(shown, route, key, name, button) {
  button.closest('li').focus() // a disabled button would drop the keyboard's focus
  button.disabled = true
  button.textContent = COPY.discarding
  let found
  try {
    found = await discardEdit(key)
  } catch (error) {
    logFailure(error)
    discards.set(key, { note: shown.id, key, name, said: COPY.discarded.failed })
    return void showSync()
  }
  const words = COPY.discarded
  const said = { removed: words.removed, sent: words.sent(route), unknown: words.unknown(route), pending: words.pending }[found]
  if (found === DISCARDED.removed) await discarded(key).catch(logFailure)
  const undo = found === DISCARDED.sent && await undoTakes(key).catch(() => false)
  discards.set(key, { note: shown.id, key, name, said, undo, again: found === DISCARDED.pending })
  void showSync()
}

$('sync-events').addEventListener('toggle', (event) => {
  if (event.newState === 'closed') { discards.clear(); void showSync() }
})
$('sync-state').title = COPY.syncShow
$('sync-title').textContent = COPY.syncTitle
$('sync-none').textContent = COPY.syncNone
// The queue announces each change, from the background worker or another tab.
new BroadcastChannel(CHANNEL).addEventListener('message', () => void showSync())

// MARK: Library

const removing = $('remove')
let shownLibrary = 0
/** The filters of the library (#333), the same over every place. */
let filter = { ...NO_FILTER }
/** The kept notes as last read, and their rows by id, so a filter keeps each row and its picture. */
let keptNotes = []
let rows = new Map()
/** The other places, by route: `looking`, `off`, `noList`, `out` or `listed`, with the notes they gave. */
const places = new Map()
/** The addresses of the pictures shown, given back when the list is made again. */
let pictures = []

/** The kept notes, the other places, the space they use and what removing the extension does, on the first screen. */
async function showLibrary() {
  const showing = shownLibrary += 1
  const [notes, used] = await Promise.all([listNotes(), space()])
  if (showing !== shownLibrary) return
  for (const address of pictures) URL.revokeObjectURL(address)
  pictures = []
  pictured.disconnect()
  keptNotes = notes
  rows = new Map(notes.map((one) => [one.id, keptRow(one)]))
  everyNote = null
  showPlaces()
  if (searchAll.value.trim()) void searchEverywhere()
  $('space').textContent = COPY.space(used)
  const low = await lowSpace().catch(() => null)
  $('library-low-space').textContent = low === null ? '' : COPY.lowSpace(low)
  markBackups($('save-backups'), used.backups)
  // Each other place answers in its own time: a slow one never holds the notes of this computer.
  for (const connection of Object.values(destinations)) void lookIn(connection, showing)
}

/** Asks one connection for its notes; one that is off, needs its setup, fails or has no list says so in its own list. */
async function lookIn(connection, showing) {
  const { route } = connection
  if (!places.has(route)) places.set(route, { state: 'looking', notes: [] })
  showPlaces()
  let place
  try {
    const { is, ended } = await connection.state()
    // A session that ended by itself says to sign in again (#363).
    place = is === STATES.on ? { state: 'listed', ...await connection.list() } : { state: is, ...(ended && { kind: SIGNED_OUT }), notes: [] }
  } catch (error) {
    place = { state: error.kind === 'unsupported' ? 'noList' : 'out', kind: error.kind, notes: [] }
  }
  if (showing !== shownLibrary) return
  places.set(route, place)
  // A row offers Send only to a place that listed its notes (#504); a row whose places did not change keeps its
  // buttons, and one that held the focus gives it to the new button of the same place, else to its ×.
  for (const kept of keptNotes) {
    const row = rows.get(kept.id)
    const shown = [...row.querySelectorAll('.send')]
    const now = takers(kept)
    if (shown.map((button) => button.dataset.route).join(' ') === now.join(' ')) continue
    const focused = shown.find((button) => button === document.activeElement)?.dataset.route
    for (const button of shown) button.remove()
    const made = sendButtons(kept)
    row.querySelector('.remove').before(...made)
    if (focused) (made.find((button) => button.dataset.route === focused) ?? row.querySelector('.remove')).focus()
  }
  showPlaces()
}

/** Every list under the filters, each with its count. */
function showPlaces() {
  const filtered = active(filter)
  const own = apply(keptNotes, filter)
  // Rows put back in the list lose the focus; a button of one that stays takes it again (#504).
  const focused = $('kept').contains(document.activeElement) ? document.activeElement : null
  $('kept').replaceChildren(...own.kept.map(({ id }) => rows.get(id)))
  if (focused?.isConnected) focused.focus({ preventScroll: true })
  $('computer-count').textContent = COPY.listed(own, filtered, COMPUTER)
  $('places').replaceChildren(...[...places].map(([route, place]) => placeList(route, place, filtered)))
  // The first screen stays as it is until a note is kept or a place that is on has answered.
  $('library').hidden = keptNotes.length === 0 && [...places.values()].every(({ state }) => [STATES.off, STATES.needs, 'looking'].includes(state))
}

function placeList(route, { state, kind, notes, more }, filtered) {
  const title = element('h3', { textContent: COPY.placeName(route) })
  const words = {
    looking: COPY.placeLooking, [STATES.off]: COPY.placeOff(route), [STATES.needs]: kind ? COPY.connectionFailure(kind, route) : COPY.placeNeeds(route),
    noList: COPY.placeNoList(route), out: COPY.connectionFailure(kind, route),
  }[state] ?? null
  // A place's list gives names only so far: no star and no date (#493, #363).
  const shown = apply(notes, filter, { starred: false, date: false })
  const said = words ?? [COPY.listed(shown, filtered, route), more ? COPY.moreThere : ''].filter(Boolean).join(' ')
  const count = element('p', { className: 'count' })
  count.setAttribute('role', 'status')
  const items = element('ul', {}, ...(words ? [] : shown.kept.map((one) => placeRow(route, one))))
  const section = element('section', { className: 'place' }, title, count, items)
  sayIn(count, said)
  section.dataset.route = route
  section.dataset.state = state
  if (state === 'out') {
    const again = element('button', { type: 'button', textContent: COPY.reload })
    again.addEventListener('click', () => void lookIn(destinations[route], shownLibrary))
    section.append(again)
  }
  return section
}

/** A picture's place in a row; the picture of the first page comes when the row is near the view. */
function cover() {
  const picture = element('img', { className: 'cover', alt: '', decoding: 'async' })
  picture.setAttribute('aria-hidden', 'true')
  return picture
}

const pictured = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue
    pictured.unobserve(target)
    const kept = keptNotes.find(({ id }) => id === target.dataset.note)
    if (!kept) continue
    coverOf(kept, module).then((blob) => {
      const address = URL.createObjectURL(blob)
      pictures.push(address)
      target.src = address
    }, () => { target.title = COPY.noCover })
  }
}, { root: $('start'), rootMargin: '50% 0%' })

function keptRow(kept) {
  // A narrow window shortens both lines; each title holds its line whole, as the note's name does (#885).
  const picture = cover()
  picture.dataset.note = kept.id
  pictured.observe(picture)
  const open = element('button', { type: 'button', className: 'kept-note' }, picture,
    element('span', { className: 'words' },
      element('span', { className: 'name', textContent: kept.name, title: kept.name }),
      element('span', { className: 'detail', textContent: COPY.kept(kept), title: COPY.kept(kept) })))
  open.addEventListener('click', () => void openKept(kept))
  const star = element('button', { type: 'button', className: 'star' }, starIcon())
  showStar(star, kept)
  star.addEventListener('click', () => void toggleStar(star, kept))
  // The same × as the message bar's Close.
  const remove = element('button', { type: 'button', className: 'icon remove' }, $('dismiss').querySelector('svg').cloneNode(true))
  remove.title = COPY.removeNote(kept.name)
  remove.setAttribute('aria-label', remove.title)
  remove.addEventListener('click', () => askRemove(kept))
  const versions = kept.backups > 0 ? [element('button', { type: 'button', className: 'versions', textContent: COPY.versions, title: COPY.versionsOf(kept.name) })] : []
  for (const button of versions) {
    button.setAttribute('aria-label', button.title)
    button.addEventListener('click', () => void askVersions(kept))
  }
  // The two copies of a note changed on both sides (#909), from either row.
  const compare = kept.conflict ? [element('button', { type: 'button', className: 'compare', textContent: COPY.compare, title: COPY.compareOf(kept.name) })] : []
  for (const button of compare) {
    button.setAttribute('aria-label', button.title)
    button.addEventListener('click', () => void askCompare(kept))
  }
  return element('li', {}, open, star, ...sendButtons(kept), ...compare, ...versions, remove)
}

/** Compare… of a kept note with two copies (#909): what differs, and the choice of a copy, both or a page. */
async function askCompare(kept) {
  try {
    await showComparison(kept, { module, done: (sentence) => void showLibrary().then(() => say(sentence)) })
  } catch (error) {
    logFailure(error)
    say(COPY.libraryFailure(error.kind, kept.name))
  }
}

/** Versions… of a kept note (#515): one opens as a note of its own, one comes back in the note's place. */
async function askVersions(kept) {
  try {
    await showVersions(kept, { module, open: (file) => void open(file), changed: () => void showLibrary() })
  } catch (error) {
    logFailure(error)
    say(COPY.libraryFailure(error.kind, kept.name))
  }
}

// MARK: Send a whole note

/** The connections a kept note can be sent to now: they listed their notes and save whole ones (#504). */
const takers = (kept) => [...places].filter(([route, { state, folder }]) => state === 'listed' && typeof folder === 'string'
  && route !== kept.route && destinations[route]?.stage && !destinations[route].readOnly).map(([route]) => route)

function sendButtons(kept) {
  return takers(kept).map((route) => {
    // The × of the message bar, drawn with the icon of Send.
    const icon = $('dismiss').querySelector('svg').cloneNode(true)
    icon.querySelector('use').setAttribute('href', '#icon-send')
    const button = element('button', { type: 'button', className: 'icon send' }, icon)
    button.dataset.route = route
    button.title = COPY.sendNote(kept.name, route)
    button.setAttribute('aria-label', button.title)
    button.addEventListener('click', () => askSend(kept, route))
    return button
  })
}

const sending = $('send')
/** The sends running, as `<note id> <route>`: a second send of the same note there waits for the first (#504). */
const sends = new Set()
// Its form's own submit closes it with the button's value; Escape and Cancel leave it 'cancel'.

/** The folders of a connection's Note folder that hold a listed note, the Note folder first, relative to it. */
function foldersOf({ folder, notes }) {
  const inside = notes.map(({ where }) => where.slice(folder.length).split('/').slice(0, -1).join('/'))
  return ['', ...new Set(inside.filter(Boolean).toSorted())]
}

/** Asks where to send a kept note, then sends it; a name taken there asks again, Keep Both or Replace. */
function askSend(kept, route) {
  if (sends.has(`${kept.id} ${route}`)) return say(COPY.sendBusy(kept.name, route))
  const place = places.get(route)
  $('send-title').textContent = COPY.sendTitle(kept.name, route)
  $('send-detail').textContent = COPY.sendDetail
  $('send-folder').replaceChildren(...foldersOf(place).map((one) => element('option', { value: one, textContent: COPY.folderName(one) })))
  for (const part of [$('send-folder'), $('send-folder-label')]) part.hidden = false
  $('send-replace').hidden = true
  $('send-go').textContent = COPY.send
  sending.returnValue = 'cancel'
  sending.onclose = () => {
    // A close queued before the dialog opened again belongs to the ask before, and a second close finds no handler:
    // either would send twice (#504).
    if (sending.open) return
    sending.onclose = null
    if (sending.returnValue === 'send') void sendKept(kept, route, place.folder, $('send-folder').value)
  }
  sending.showModal()
}

/**
 * A name in `folder` that no listed note of the place has and no send tried: «Name 2.note», «Name 3.note», and so
 * on, always from the kept note's own name, so a second ask never offers «Name 2 2.note».
 */
function freeName(place, folder, name, tried) {
  const taken = new Set(place.notes.map(({ where }) => where))
  const stem = name.replace(/\.note$/u, '')
  for (let count = 2; ; count += 1) {
    const one = `${stem} ${count}.note`
    if (!tried.has(one) && !taken.has(`${place.folder}${folder ? `${folder}/` : ''}${one}`)) return one
  }
}

/**
 * Sends a kept note whole to `folder` of a connection, through `save.js`: written beside, read back and put in
 * place in one step, so a transfer that stops leaves no part of a note there. A note of that name is never
 * replaced unless the person chose Replace, and its digest is the one Ink Pages looked at.
 */
async function sendKept(kept, route, root, folder, { name = kept.name, replacing = null, tried = new Set() } = {}) {
  const connection = destinations[route]
  const where = `${root}${folder ? `${folder}/` : ''}${name}`
  const running = `${kept.id} ${route}`
  if (sends.has(running)) return say(COPY.sendBusy(kept.name, route))
  sends.add(running)
  say(COPY.sending(name, route))
  try {
    const { copy } = await noteOf(kept.id)
    const bytes = new Uint8Array(await copy.arrayBuffer())
    const done = await replaceNote(connection, { note: where, before: replacing, bytes, backUp: async () => {} })
    if (done === 'changed') {
      const there = await connection.look(where).catch(() => null)
      if (there === kept.hash) return say(COPY.sentAlready(name, folder, route))
      return askTaken(kept, route, root, folder, name, there, tried.add(name))
    }
    say(COPY.sent(name, folder, route))
  } catch (error) {
    logFailure(error)
    say(error instanceof SaveError ? COPY.sendFailed(error.kind, name, route) : COPY.connectionFailure(error.kind, route))
  } finally {
    sends.delete(running)
  }
  void lookIn(connection, shownLibrary)
}

function askTaken(kept, route, root, folder, name, there, tried) {
  const place = places.get(route)
  const copy = freeName(place, folder, kept.name, tried)
  $('send-title').textContent = COPY.sendTaken(name, folder)
  $('send-detail').textContent = COPY.sendTakenDetail(copy, there !== null)
  for (const part of [$('send-folder'), $('send-folder-label')]) part.hidden = true
  // Replace only the note Ink Pages looked at: one that changed since is asked about again.
  $('send-replace').hidden = there === null
  $('send-go').textContent = COPY.keepBoth
  sending.returnValue = 'cancel'
  sending.onclose = () => {
    if (sending.open) return
    sending.onclose = null
    if (sending.returnValue === 'send') void sendKept(kept, route, root, folder, { name: copy, tried })
    if (sending.returnValue === 'replace') void sendKept(kept, route, root, folder, { name, replacing: there, tried })
  }
  sending.showModal()
}

const starIcon = () => $('starred').querySelector('svg').cloneNode(true)

function showStar(star, { name, starred }) {
  star.setAttribute('aria-pressed', String(starred))
  star.title = starred ? COPY.unstar(name) : COPY.star(name)
  star.setAttribute('aria-label', COPY.star(name))
}

async function toggleStar(star, kept) {
  const starred = !kept.starred
  try {
    await starNote(kept.id, starred)
    kept.starred = starred
    showStar(star, kept)
    showPlaces()
  } catch (error) {
    logFailure(error)
    say(COPY.starFailure(kept.name))
  }
}

function placeRow(route, { where, name }) {
  const picture = cover()
  picture.title = COPY.noCover
  const open = element('button', { type: 'button', className: 'kept-note' }, picture,
    element('span', { className: 'words' }, element('span', { className: 'name', textContent: name, title: name })))
  open.addEventListener('click', () => void openListed(route, where, name))
  return element('li', {}, open)
}

async function openListed(route, where, name) {
  const file = `${name}.note`
  const wait = setTimeout(() => { $('opening').textContent = COPY.reading(route, file) }, QUIET_WAIT)
  try {
    const { bytes } = await destinations[route].read(where)
    await open(new File([bytes], file), { route, where })
  } catch (error) {
    logFailure(error)
    say(COPY.connectionFailure(error.kind, route))
  } finally {
    clearTimeout(wait)
  }
}

async function openKept({ id, name, route, where }) {
  try {
    const { copy } = await noteOf(id)
    await open(new File([copy], name), { route, where })
  } catch (error) {
    say(COPY.libraryFailure(error.kind, name))
    void showLibrary()
  }
}

// MARK: Search all notes

const searchAll = $('search-all')
/** The search over every kept note's words (`loadIndex`), loaded at the first search after the library changed. */
let everyNote = null
let searches = 0

/**
 * Searches every kept note with Find's rule (#519) and lists each line found in place of the library's lists. It
 * never asks a connection: it names the notes it could not search, and counts the listed notes kept elsewhere.
 */
async function searchEverywhere() {
  const [searching, text] = [searches += 1, searchAll.value]
  const searched = Boolean(text.trim())
  for (const part of [$('filters'), $('kept').closest('.place'), $('places')]) part.hidden = searched
  $('found').hidden = !searched
  if (!searched) return $('found-list').replaceChildren()
  let found
  // The first search after the library changed reads every kept note's words first.
  if (!everyNote) $('found-count').textContent = COPY.searching
  try {
    everyNote ??= loadIndex()
    found = (await everyNote).find(text)
  } catch (error) {
    everyNote = null
    if (searching !== searches) return
    logFailure(error)
    $('found-count').textContent = COPY.searchFailed
    $('found-note').textContent = ''
    $('found-list').replaceChildren()
    return
  }
  if (searching !== searches) return
  const { places: lines, complete, notSearched, unread } = found
  const names = (ids) => ids.map((id) => keptNotes.find((one) => one.id === id)?.name).filter(Boolean)
  const kept = new Set(keptNotes.map(({ route, where }) => `${route} ${where}`))
  // A list that holds only the first notes (`more`) says «at least»; a place whose list failed says so.
  const elsewhere = [...places].flatMap(([route, { state, notes, more }]) => {
    if (state === 'out') return [COPY.notListed(route)]
    const far = state === 'listed' ? notes.filter(({ where }) => !kept.has(`${route} ${where}`)).map(({ name }) => name) : []
    return far.length > 0 ? [COPY.notHere(route, far, more)] : []
  })
  $('found-count').textContent = COPY.found(lines.length, new Set(lines.map(({ note }) => note)).size, complete)
  $('found-note').textContent = [notSearched.length > 0 && COPY.noWordsIn(names(notSearched)),
    unread.length > 0 && COPY.unreadIn(names(unread)), ...elsewhere].filter(Boolean).join(' ')
  $('found-list').replaceChildren(...lines.map((line) => foundRow(line, text)))
  const first = $('found-list').querySelector('button')
  if (first) first.tabIndex = 0
}

function foundRow(place, text) {
  // One Tab stop for the whole list, as Find's: the arrows, Home and End move in it.
  const button = element('button', { type: 'button', tabIndex: -1 },
    element('span', { className: 'line', textContent: place.line }),
    element('span', { className: 'on', textContent: COPY.foundOn(place.name, place.page) }))
  button.addEventListener('click', () => void openFound(place, text))
  return element('li', {}, button)
}

/** Opens the note of a line found and shows Find's result on that line, else the first on its page. */
async function openFound({ note: id, page, line }, text) {
  const kept = keptNotes.find((one) => one.id === id)
  if (!kept) return
  const before = note
  await openKept(kept)
  if (!note || note === before) return
  query.value = text
  await find()
  const { places: found } = note
  const at = found.findIndex((one) => one.page === page && one.line === line)
  if (found.length > 0) showResult(at >= 0 ? at : Math.max(0, found.findIndex((one) => one.page === page)))
}

moveByKeys($('found-list'), () => {})
// The line the arrows reached is the one Tab comes back to.
$('found-list').addEventListener('focusin', ({ target }) => {
  for (const button of $('found-list').querySelectorAll('[tabindex="0"]')) button.tabIndex = -1
  target.tabIndex = 0
})
searchAll.addEventListener('input', () => void searchEverywhere())
searchAll.form.addEventListener('submit', (event) => {
  event.preventDefault()
  $('found-list').querySelector('button')?.focus()
})

/** Asks in a dialog; Cancel is the default and Escape cancels. */
function askRemove(kept) {
  $('remove-title').textContent = COPY.removeTitle(kept.name)
  $('remove-detail').textContent = COPY.removeDetail(kept.backups)
  removing.returnValue = 'cancel'
  removing.onclose = async () => {
    if (removing.returnValue !== 'remove') return
    try {
      await removeNote(kept.id)
      await forgetCover(kept.hash).catch(logFailure)
    } catch (error) {
      say(COPY.libraryFailure(error.kind, kept.name))
    }
    await showLibrary()
  }
  removing.showModal()
}

/** The filters, from their controls; a range shows its two days only while it is chosen. */
function readFilters() {
  filter = {
    keyword: $('keyword').value, starred: $('starred').getAttribute('aria-pressed') === 'true',
    date: $('date').value, from: $('first-day').value, to: $('last-day').value,
  }
  $('range').hidden = filter.date !== 'range'
  showPlaces()
}

$('keyword').addEventListener('input', readFilters)
$('keyword').addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  $('keyword').value = ''
  readFilters()
})
$('filters').addEventListener('submit', (event) => event.preventDefault())
$('starred').addEventListener('click', () => {
  $('starred').setAttribute('aria-pressed', String($('starred').getAttribute('aria-pressed') !== 'true'))
  readFilters()
})
for (const id of ['date', 'first-day', 'last-day']) $(id).addEventListener('change', readFilters)

/** Save Backups… is dimmed, with its reason in its title, while there is no backup. */
function markBackups(button, backups) {
  button.setAttribute('aria-disabled', String(backups === 0))
  button.title = backups === 0 ? COPY.noBackups : ''
}

/** Gives every backup as files in one ZIP; `button` is the Save Backups… that was chosen, the library's or the notice's. */
async function saveBackups(button) {
  if (button.getAttribute('aria-disabled') === 'true') return
  // Every backup is read once for the ZIP: some seconds for 500 MB.
  const label = button.textContent
  button.setAttribute('aria-disabled', 'true')
  button.textContent = COPY.savingBackups
  try {
    const { file } = await backupsZip()
    const address = URL.createObjectURL(file)
    element('a', { href: address, download: COPY.backupsName(new Date()) }).click()
    // The download has its own copy once it started.
    setTimeout(() => URL.revokeObjectURL(address), LINK_LIFE)
  } catch (error) {
    logFailure(error)
    say(COPY.backupsFailed)
  } finally {
    button.textContent = label
    await showLibrary()
  }
}

/** The bar's sentence while pages with a background are added, once it takes longer than QUIET_WAIT (#340). */
let backgroundsWait = null
const chooseBackgrounds = startBackgrounds({
  module, ask: askEditing, note: () => note,
  adding: (shown, count) => {
    clearTimeout(backgroundsWait)
    backgroundsWait = setTimeout(() => { if (shown === note) say(COPY.backgroundsAdding(count)) }, QUIET_WAIT)
  },
  added: async (shown, { at, count, refusal }) => {
    clearTimeout(backgroundsWait)
    if (shown !== note) return
    if (refusal) return say(refusal)
    // A note of more pages is laid out again whole (`follow` of undo.js), the first new page in view.
    await followQueue().catch(logFailure)
    say()
    if (!note) return
    if (note !== shown) choose(Math.min(at, note.pages.length - 1))
    announce(COPY.backgroundsAdded(count, at))
  },
  failed: (shown, kind) => {
    clearTimeout(backgroundsWait)
    if (shown === note) say(COPY.backgroundsFailure(kind, shown))
  },
})
startExport({ module, wanted: () => new Set(apply(keptNotes, filter).kept.map(({ id }) => id)), changed: () => void showLibrary() })

for (const id of ['save-backups', 'editing-backups']) $(id).addEventListener('click', () => void saveBackups($(id)))
// Another tab may have kept or removed a note meanwhile, and a connection may be back: its waiting edits leave (#360).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  void draw()
  void shell.send()
  void showLibrary()
  void showSync()
  void askChanged()
})

// MARK: Editing

const editing = $('editing')
/** The notice while it is open, so that edits made meanwhile ask once. */
let asking = null

/**
 * Shows the one notice before the first edit (#927): editing is a beta, a backup is made before each edit,
 * where the backups are, and that removing the extension deletes them, with Save Backups…. Resolves true
 * once Turn On Editing is kept; Cancel and Escape resolve false.
 */
function askEditing() {
  asking ??= new Promise((resolve) => {
    $('editing-title').textContent = COPY.editingTitle
    $('editing-detail').replaceChildren(...COPY.editingDetail.map((line) => element('p', { textContent: line })))
    void space().then(({ backups }) => markBackups($('editing-backups'), backups), logFailure)
    editing.returnValue = 'cancel'
    editing.onclose = () => resolve(editing.returnValue === 'on' && turnOnEditing().then(() => true, (error) => {
      logFailure(error)
      say(COPY.turnFailed)
      return false
    }))
    editing.showModal()
  }).finally(() => { asking = null })
  return asking
}

/**
 * The one way the page makes an edit (#927), as `saveEdit` takes it. Before the person turned editing on, the
 * background worker keeps no edit: the notice opens then, and the edit is kept once they turn it on. Rejects
 * EDITING_OFF when they do not; reading goes on either way.
 */
export const edit = (change, key = crypto.randomUUID()) => made(change, key, () => keepEdit(change, key))

async function keepEdit(change, key) {
  try {
    return await saveEdit(change, key)
  } catch (error) {
    if (error.kind !== EDITING_OFF || !await askEditing()) throw error
    return saveEdit(change, key)
  }
}

// Each edit drawn at once, a refused one taken back, and Undo and Redo (#314): undo.js, over this page's parts.
followEdits({
  current: () => note,
  redraw: (pages) => {
    for (const one of note?.pages ?? []) {
      if (pages !== null && !pages.includes(one.page)) continue
      drawAgain(one)
      // A page drawn with other edits ahead can hold another picture they insert (#264).
      note.elements.delete(one.page)
    }
    void draw()
  },
  remark: (page, words, on) => {
    const shown = note?.pages[page]
    if (!shown || shown.remarks.includes(words) === on) return
    shown.remarks = on ? [...shown.remarks, words] : shown.remarks.filter((one) => one !== words)
    describe(shown)
  },
  show: (page) => choose(page),
  renewed,
  moved: () => void selectionMoved(),
  reopen: ({ copy, route, where }) => open(new File([copy], note.name), { route, where }),
})

// MARK: Download a Copy

const unwritten = $('unwritten')

/**
 * Downloads a copy of the open note with its edits waiting written in (#887), from the reader's `copy`,
 * which reads the copy back and checks it first: a copy that fails is never downloaded. An edit the copy
 * cannot hold is named before, with Download Anyway and Cancel. The note, its kept copy and the queue do
 * not change, and a copy only reads, so nothing more is asked.
 */
async function downloadCopy() {
  const shown = note
  const button = $('download')
  if (!shown || button.getAttribute('aria-disabled') === 'true') return
  button.setAttribute('aria-disabled', 'true')
  try {
    const edits = shown.id ? await editsToCopy(shown.id) : []
    const { bytes, refused } = await shown.worker.call('copy', edits)
    if (shown !== note || (refused.length > 0 && !await askWithout(COPY.unwrittenTitle(shown.name, refused.length), refused.map(COPY.unwritten), COPY.unwrittenDetail(refused.length)))) return
    downloadFile(bytes, COPY.copyName(shown.name))
    if (shown.route === COMPUTER && shown.id) await keptDownloaded(shown, edits, refused)
  } catch (error) {
    logFailure(error)
    if (shown === note) say(COPY.copyFailure(error.kind, shown.name))
  } finally {
    button.removeAttribute('aria-disabled')
  }
}

/** Join with Another Note… (#338): asks for the note whose pages come after the open note's. */
function chooseJoined() {
  $('join').value = ''
  $('join').click()
}

$('join').addEventListener('change', ({ target }) => { if (target.files[0]) void downloadJoined(target.files[0]) })

/**
 * Downloads one note made of the open note, with its edits waiting written in as Download a Copy writes them, and
 * then every page of the note of `file`, each with its ink, text, template, Headings, keywords, stars and links
 * (#338). The core writes and proves it (the reader's `join`); notes whose pages cannot go together are refused in
 * the bar with the reason, and nothing is downloaded. Neither note, nor the queue, changes.
 */
async function downloadJoined(file) {
  const shown = note
  const button = $('download')
  if (!shown || button.getAttribute('aria-disabled') === 'true') return
  button.setAttribute('aria-disabled', 'true')
  const other = file.name
  try {
    const edits = shown.id ? await editsToCopy(shown.id) : []
    const { bytes, pages, refusal, refused } = await shown.worker.call('join', edits, file)
    if (shown !== note) return
    if (refusal) {
      say(COPY.joinRefused(refusal, shown.name, other))
      return
    }
    if (refused.length > 0 && !await askWithout(COPY.unwrittenTitle(shown.name, refused.length), refused.map(COPY.unwritten), COPY.unwrittenDetail(refused.length))) return
    const name = COPY.joinedName(shown.name, other)
    downloadFile(bytes, name)
    say(COPY.joined(name, shown.name, shown.pages.length, other, pages))
  } catch (error) {
    logFailure(error)
    if (shown === note) say(COPY.joinFailure(error.kind, shown.name, other))
  } finally {
    button.removeAttribute('aria-disabled')
  }
}

/**
 * Keeps which edits of a note only on this computer the downloaded copy holds (#683), every one of `edits` but
 * those `refused` names, so the line and the library say so after a restart too. A failure leaves the note as
 * not downloaded, which is true of no file it cannot name, and says so.
 */
async function keptDownloaded(shown, edits, refused) {
  const left = new Set(refused.map(({ edit }) => edit))
  try {
    await markDownloaded(shown.id, edits.filter((_, at) => !left.has(at)).map(({ key }) => key))
  } catch (error) {
    logFailure(error)
    if (shown === note) say(COPY.downloadedNotKept(shown.name))
  }
  void showSync()
  void showLibrary()
}

/**
 * Asks in a dialog whether to go on without what `lines` names, under `title`, with `detail` under them: the edits a
 * copy cannot hold (#887), or what an export (#901) or a print (#939) leaves out. Cancel is the default and Escape
 * cancels; `anyway` is the word of the other button.
 */
function askWithout(title, lines, detail, anyway = COPY.downloadAnyway) {
  $('unwritten-title').textContent = title
  $('unwritten-list').replaceChildren(...lines.map((line) => element('li', { textContent: line })))
  $('unwritten-detail').textContent = detail
  $('unwritten-go').textContent = anyway
  unwritten.returnValue = 'cancel'
  return new Promise((resolve) => {
    unwritten.addEventListener('close', () => resolve(unwritten.returnValue === 'anyway'), { once: true })
    unwritten.showModal()
  })
}

// MARK: Export

/** What an export of the whole note gives (#901): a PDF, a text file, or the text on the clipboard. */
const EXPORTS = Object.freeze({ pdf: 'pdf', text: 'text', copy: 'copy' })

/** Downloads `bytes` as `name`, through a link that lives as long as the download needs. */
function downloadFile(bytes, name) {
  const address = URL.createObjectURL(new Blob([bytes]))
  element('a', { href: address, download: name }).click()
  // The download has its own copy once it started.
  setTimeout(() => URL.revokeObjectURL(address), LINK_LIFE)
}

/**
 * Runs `body` on the open note with Download a Copy dimmed, so one export runs at a time; a failure says so in the
 * bar, in `COPY.exportFailure`'s words, and changes nothing.
 */
async function exporting(body) {
  const shown = note
  const button = $('download')
  if (!shown || button.getAttribute('aria-disabled') === 'true') return
  button.setAttribute('aria-disabled', 'true')
  try {
    await body(shown)
  } catch (error) {
    logFailure(error)
    if (shown === note) say(COPY.exportFailure(error.kind, shown.name))
  } finally {
    button.removeAttribute('aria-disabled')
  }
}

/**
 * Asks before an export without what it leaves out (#901): the edits ahead the pages `pages` do not draw yet, and the
 * pages in `failed`, `{ page, kind }`, that cannot be drawn whole. Resolves whether to go on.
 */
function askLeftOut(shown, pages, failed) {
  const on = new Set(pages)
  const edits = notDrawn(shown).filter(({ page }) => on.has(page))
  const lines = [...failed.map(COPY.pageLeftOut), ...edits.map(COPY.unwritten)]
  return lines.length === 0 || askWithout(COPY.exportWithoutTitle(shown.name, lines.length), lines, COPY.exportWithoutDetail(lines.length))
}

/** Downloads the page in view as a PNG of the pixels it shows, with the edits ahead drawn as the page draws them (#901). */
function exportPage() {
  return exporting(async (shown) => {
    const { page, width, height } = shown.pages[shown.page]
    let png
    try {
      png = await shown.worker.call('png', page, width, height)
    } catch (error) {
      // A page that cannot be drawn whole is named, and nothing is downloaded.
      if (shown === note && error.kind) return say(COPY.pageLeftOut({ page, kind: error.kind }))
      throw error
    }
    if (shown !== note || !await askLeftOut(shown, [page], [])) return
    downloadFile(png, COPY.exportName(shown.name, 'png', page))
  })
}

/**
 * Exports the whole note as `kind` of EXPORTS: a PDF of what the pages show with the recognized words as text, or the
 * text, as a file or on the clipboard. What it leaves out is named before (#901), and the pages whose words were not
 * read after, in Find's own words (#941).
 */
function exportNote(kind, only = null) {
  return exporting(async (shown) => {
    const { unread } = await shown.worker.call('exportFacts')
    let bytes
    if (kind === EXPORTS.pdf) {
      const chosen = only && new Set(only)
      const pages = shown.pages.filter(({ page }) => !chosen || chosen.has(page)).map(({ page, width, height }) => ({ page, width, height }))
      const made = await shown.worker.call('pdf', pages)
      if (shown !== note || !await askLeftOut(shown, pages.map(({ page }) => page), made.failed)) return
      if (!made.bytes) return say(COPY.nothingExported(shown.name))
      bytes = made.bytes
    } else {
      bytes = noteText(shown.words, unread, COPY.unreadLine)
    }
    if (shown !== note) return
    // As Copy does (#327): the system's clipboard, plain text only.
    if (kind === EXPORTS.copy) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([bytes], { type: 'text/plain' }) })])
    else downloadFile(bytes, COPY.exportName(shown.name, kind))
    const [failed, empty] = [unread.filter((page) => shown.words[page] === null), unread.filter((page) => shown.words[page] !== null)]
    const leftOut = [empty.length > 0 && COPY.without(empty), failed.length > 0 && COPY.wordsFailed(failed)].filter(Boolean)
    const said = [kind === EXPORTS.copy && COPY.textCopied(shown.name), ...leftOut].filter(Boolean).join(' ')
    if (said) say(said)
  })
}

// MARK: Print

const [printing, onPaper] = [$('printing'), $('paper')]

/**
 * Print… (#939): every page of the open note drawn for the paper first, by its worker, from the copy the view draws
 * with the edits ahead, with the progress and Cancel in a dialog; what the paper leaves out is named before the print
 * window. That window shows only `#paper`, one picture of each page on a sheet of its own (page.css); the pictures
 * are PNG files, so a long note holds no canvas for each page. Cancel, Escape or another note prints nothing.
 */
async function printNote() {
  const shown = note
  const button = $('print')
  if (!shown || button.getAttribute('aria-disabled') === 'true') return
  button.setAttribute('aria-disabled', 'true')
  clearPaper()
  const sheets = []
  try {
    const partial = await drawForPaper(shown, sheets)
    if (partial === null) return
    if (sheets.length === 0) return say(COPY.printFailure('noPage', shown.name))
    if (!await askUnprinted(shown, partial) || shown !== note) return
    // The print window shows only pictures the browser has read.
    await Promise.all(sheets.map((sheet) => sheet.decode()))
    if (shown !== note) return
    onPaper.replaceChildren(...sheets)
    print()
  } catch (error) {
    logFailure(error)
    clearPaper()
    if (shown === note) say(COPY.printFailure(error.kind, shown.name))
  } finally {
    printing.close()
    for (const sheet of sheets) if (!sheet.isConnected) URL.revokeObjectURL(sheet.src)
    button.removeAttribute('aria-disabled')
  }
}

/**
 * Draws each page of `shown` for the paper into `sheets`, the progress in the dialog: the pages not drawn whole,
 * `[{ page, kind }]`, `kind` null for one drawn without its template; null once the dialog closed, by Cancel, by
 * Escape or by another note, whose `show` ends this note's worker with no answer.
 */
async function drawForPaper(shown, sheets) {
  const progress = $('printing-progress')
  $('printing-title').textContent = COPY.printingTitle(shown.name)
  $('printing-cancel').textContent = COPY.cancel
  progress.max = shown.pages.length
  printing.showModal()
  const closed = new Promise((resolve) => { printing.addEventListener('close', resolve, { once: true }) })
  const partial = []
  for (const { page, width, height } of shown.pages) {
    progress.value = page
    $('printing-count').textContent = COPY.printingCount(page, shown.pages.length)
    try {
      const drawn = await Promise.race([shown.worker.call('printPage', page, width, height), closed])
      if (!printing.open) return null
      const sheet = element('img', { src: URL.createObjectURL(drawn.png), alt: COPY.page(page) })
      if (width > height) sheet.className = 'landscape'
      sheets.push(sheet)
      if (drawn.templateMissing) partial.push({ page, kind: null })
    } catch (error) {
      // A reader that stopped draws no page after it: the print fails, and no page is blamed.
      if (!error.kind || error.kind === 'stopped') throw error
      partial.push({ page, kind: error.kind })
    }
  }
  if (!printing.open) return null
  printing.close()
  return partial
}

/**
 * Asks before a print what it leaves out: the pages of `partial`, and the edits ahead the pages do not draw yet,
 * which the paper cannot hold either (#901). Resolves whether to print.
 */
function askUnprinted(shown, partial) {
  const edits = notDrawn(shown)
  if (partial.length + edits.length === 0) return true
  const pages = new Set([...partial, ...edits].map(({ page }) => page))
  return askWithout(COPY.unprintedTitle(shown.name, pages.size), [...partial.map(COPY.unprinted), ...edits.map(COPY.unwritten)],
    COPY.unprintedDetail({
      left: partial.some(({ kind }) => kind !== null), bare: partial.some(({ kind }) => kind === null), edits: edits.length > 0,
    }), COPY.printAnyway)
}

/** Takes the pictures of the last print off the paper, and lets their files go. */
function clearPaper() {
  for (const { src } of onPaper.querySelectorAll('img')) URL.revokeObjectURL(src)
  onPaper.replaceChildren()
}
addEventListener('afterprint', clearPaper)

// MARK: Settings

/** Shows Settings in place of Start; Done or Escape goes back, and Start shows what changed. */
function openSettings() {
  document.body.dataset.view = 'settings'
  document.title = COPY.settings
  void showSettings().finally(() => $('settings-done').focus())
}

function closeSettings() {
  document.body.dataset.view = 'start'
  document.title = 'Ink Pages'
  if (location.hash) history.replaceState(null, '', location.pathname)
  void showLibrary()
  $('open-settings').focus()
}

startSettings()
startHelp([$('open-help'), $('reading-help')])
$('open-settings').textContent = COPY.settings
$('open-settings').addEventListener('click', openSettings)
$('settings-done').addEventListener('click', closeSettings)
$('settings').addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeSettings()
})

// MARK: Controls

function chooseFile() {
  $('file').value = ''
  $('file').click()
}

for (const button of document.querySelectorAll('[data-open]')) button.addEventListener('click', chooseFile)
$('file').addEventListener('change', ({ target }) => { if (target.files[0]) void open(target.files[0]) })
$('check').addEventListener('click', () => void checkNote())
$('print').textContent = COPY.print
$('print').addEventListener('click', () => void printNote())
$('dismiss').addEventListener('click', () => {
  say()
  view.focus()
})
$('toggle').addEventListener('click', () => {
  showList(side.hidden)
  if (!side.hidden) select(results.hidden ? list : results, results.hidden ? note.page : note.at)
})
$('smaller').addEventListener('click', () => void stepZoom(false))
$('larger').addEventListener('click', () => void stepZoom(true))
zoomMenu.addEventListener('change', () => setZoom(zoomMenu.value))
query.addEventListener('input', () => void find())
query.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    query.value = ''
    clearFind()
  } else if (pressed(event, 'previousResult')) {
    event.preventDefault()
    stepResult(-1)
  }
})
query.form.addEventListener('submit', (event) => {
  event.preventDefault()
  stepResult(1)
})
$('previous').addEventListener('click', () => stepResult(-1))

addEventListener('keydown', (event) => {
  if (pressed(event, 'settings') && document.body.dataset.view === 'start') {
    event.preventDefault()
    openSettings()
  } else if (pressed(event, 'open')) {
    event.preventDefault()
    chooseFile()
  } else if (pressed(event, 'find') && note) {
    event.preventDefault()
    query.select()
  } else if (pressed(event, 'print') && note && document.body.dataset.view === 'reading') {
    // The browser's own print would give an empty sheet, as only Print… fills the paper (#939).
    event.preventDefault()
    if (!document.querySelector('dialog[open]')) void printNote()
  } else if (pressed(event, 'selectAll') && note && document.body.dataset.view === 'reading' && !isField(event.target)
    && !document.querySelector('dialog[open]')) {
    // Select All selects what is on the page of the selection, else the page in view (#898).
    event.preventDefault()
    void selectAll(note.selection.page ?? note.page)
  }
})

// MARK: Drop

const holdsFile = (event) => event.dataTransfer?.types.includes('Files')
addEventListener('dragover', (event) => {
  if (!holdsFile(event)) return
  event.preventDefault()
  document.body.dataset.dragging = ''
})
addEventListener('dragleave', (event) => { if (!event.relatedTarget) delete document.body.dataset.dragging })
// A picture dropped on an open note is inserted where it was dropped (#264); any other file opens as a note.
addEventListener('drop', (event) => {
  if (!holdsFile(event)) return
  event.preventDefault()
  delete document.body.dataset.dragging
  const files = [...event.dataTransfer.files]
  const pictures = files.filter(({ type }) => type.startsWith('image/'))
  if (note && document.body.dataset.view === 'reading' && pictures.length > 0) {
    if (files.length === 1) void insertPicture(files[0], { clientX: event.clientX, clientY: event.clientY })
    else say(COPY.onePicture)
    return
  }
  if (files.length === 1) void open(files[0])
  else say(COPY.oneNote)
})

/** Where the page remembers the note read last, its id and its name (#867). */
const LAST_NOTE = 'lastNote'

/** Whether the opening under way is the page's own: the person's first act in the library ends it. */
let reopening = false
for (const act of ['input', 'click']) {
  $('start').addEventListener(act, () => {
    if (openings > Number(reopening)) return
    openings += 1
    $('opening').textContent = ''
  }, { capture: true, once: true })
}

/**
 * The note read last opens again when the page starts (#867). With none, or once the person used the library,
 * opened a file or Settings, the library stays; a note that was removed or cannot be opened says one sentence
 * over the library.
 */
async function reopenLast() {
  const last = JSON.parse(localStorage.getItem(LAST_NOTE))
  const chosen = () => openings > 0 || document.body.dataset.view !== 'start'
  if (!last || chosen()) return
  reopening = true
  try {
    const { route, where } = keptNotes.find(({ id }) => id === last.id)
    const { copy } = await noteOf(last.id)
    if (!chosen()) await open(new File([copy], last.name), { route, where })
  } catch (error) {
    logFailure(error)
    localStorage.removeItem(LAST_NOTE)
    if (!chosen()) say(COPY.lastNoteGone(last.name))
  } finally {
    reopening = false
  }
}

// The view of the pages chosen last (#937).
readLayout().catch(logFailure)
// The list's width dragged last (#826).
setSideWidth(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--side')) * sideLimits().rem)
readSideWidth().catch(logFailure)
// Edits waiting since Brave was closed leave when a page opens, as at Brave's start (#971).
void shell.send()
// `page.html#settings` opens on Settings.
if (location.hash === '#settings') openSettings()
// Ready once every part has drawn or failed, never before the slowest.
Promise.allSettled([showLibrary(), document.body.dataset.view === 'settings' && showSettings()])
  .then((parts) => { void reopenLast(); return parts })
  .then((parts) => parts.filter(({ status }) => status === 'rejected').forEach(({ reason }) => logFailure(reason)))
  .finally(() => { document.documentElement.dataset.ready = 'true' })

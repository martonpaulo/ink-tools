// The page: opens one note, shows its pages and finds its words (#970). The note is read in worker.js;
// every rule about notes, words and zoom is in the reader. An opened note is kept in the extension's
// own storage, which the first screen lists (#971); nothing is sent. Every edit the page makes goes
// through `edit`, which shows the notice before the first one (#927).
import { COPY } from './copy.js'
import { coverOf, forgetCover } from './covers.js'
import { STATES } from './connection.js'
import { destinations } from './destinations.js'
import { turnOnEditing } from './editing.js'
import { active, apply, NO_FILTER } from './filters.js'
import { backupsZip, COMPUTER, keepNote, listNotes, noteOf, removeNote, space, starNote } from './library.js'
import { NoteWorker } from './note-worker.js'
import { EDITING_OFF, editsToCopy, saveEdit } from './queue.js'
import { showSettings, startSettings } from './settings.js'
import { CHANNEL, syncOf, syncState } from './sync.js'

/** The most the browser gives one file's bytes in memory, with room for the reader's own copy. */
const MOST_BYTES = 512 * 1024 * 1024
/** A wait shorter than this, in ms, shows nothing. */
const QUIET_WAIT = 300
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

const $ = (id) => document.getElementById(id)
const [view, side, list, results] = [$('pages'), $('side'), $('list'), $('results')]
const [query, count, zoomMenu] = [$('query'), $('count'), $('zoom')]
const narrow = matchMedia('(width <= 40rem)')

let openings = 0
let finds = 0
/** The note on screen: its worker, its pages and what Find gave. */
let note = null

const module = WebAssembly.compileStreaming(fetch('page-reader.wasm'))
module.catch((error) => {
  console.error(error)
  say(COPY.failure('start'))
})

function element(tag, properties = {}, ...children) {
  const made = Object.assign(document.createElement(tag), properties)
  made.append(...children)
  return made
}

/** Says a sentence where the person looks: under the first screen's words, or in the bar over the note. */
function say(sentence = '') {
  $('start-notice').textContent = note ? '' : sentence
  $('bar').hidden = !note || !sentence
  $('bar-notice').textContent = note ? sentence : ''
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
    if (opening !== openings) return worker.end()
    show(file.name, worker, opened, from.route)
    void keep(file, opened, from)
  } catch (error) {
    worker?.end()
    if (opening === openings) say(COPY.failure(error.kind, file.name))
  } finally {
    clearTimeout(wait)
    if (opening === openings) $('opening').textContent = ''
  }
}

/** Keeps the opened note in the library; a failure says so over the note, which stays open. */
async function keep(file, { hash, words }, { route, where }) {
  const shown = note
  try {
    const id = await keepNote({ name: file.name, copy: file, hash, words, route, where })
    // The status line follows the kept note: its edits and its sends are kept by its id (#448).
    if (shown === note) {
      note.id = id
      localStorage.setItem(LAST_NOTE, JSON.stringify({ id, name: file.name }))
      void showSync()
    }
  } catch (error) {
    console.error(error)
    say(COPY.libraryFailure(error.kind, file.name))
  }
  void showLibrary()
}

function show(name, worker, { pages, words, steps, check }, route) {
  note?.worker.end()
  near.disconnect()
  nearInList.disconnect()
  note = { name, worker, steps, words, check, route, pages: [], places: [], at: -1, page: 0, drawing: false }
  note.pages = pages.map(makePage)
  void showSync()
  document.body.dataset.view = 'reading'
  document.title = COPY.title(name)
  $('name').textContent = $('name').title = name
  // A note the reader cannot write again unchanged says why at once (#891).
  say(check.problem ? COPY.readOnly(check) : '')
  view.replaceChildren(...note.pages.map(({ section }) => section))
  list.replaceChildren(...note.pages.map(({ item }) => item))
  zoomMenu.replaceChildren(...[...zoomMenu.options].filter(({ value }) => FITS.includes(value)),
    ...steps.map((step) => element('option', { value: String(step), textContent: COPY.percent(step) })))
  showList(!narrow.matches)
  setZoom(FIT_WIDTH)
  query.value = ''
  clearFind()
  scrollTo(0)
  for (const { section, item } of note.pages) {
    near.observe(section)
    nearInList.observe(item)
  }
  view.focus()
}

function makePage({ width, height }, page) {
  const lines = note.words[page]
  const canvas = element('canvas', { width: 0, height: 0 })
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', COPY.page(page))
  const marks = element('div')
  marks.setAttribute('aria-hidden', 'true')
  const text = element('div', { className: 'unseen' }, ...(lines ?? []).map((line) => element('p', { textContent: line })))
  const sheet = element('div', { className: 'sheet' }, canvas, marks, text)
  const caption = element('h2')
  const section = element('section', { className: 'page' }, caption, sheet)
  const thumbnail = element('canvas', { width: 0, height: 0 })
  thumbnail.setAttribute('aria-hidden', 'true')
  const button = element('button', { type: 'button', tabIndex: -1 }, thumbnail, element('span', { textContent: String(page + 1) }))
  const remarks = lines === null ? [COPY.wordsNotRead] : lines.length === 0 ? [COPY.noWords] : []
  const made = {
    page, width, height, canvas, marks, sheet, section, caption, thumbnail, button, remarks,
    item: element('li', {}, button), near: false, nearInList: false, drawn: false, pictured: false, failure: null,
  }
  for (const node of [section, button]) {
    node.style.setProperty('--width', width)
    node.style.setProperty('--height', height)
  }
  button.addEventListener('click', () => choose(page))
  describe(made)
  return made
}

/** A page's caption and its name in the list say the same. */
function describe({ page, caption, button, remarks }) {
  caption.textContent = [COPY.page(page), ...remarks].join(' · ')
  button.setAttribute('aria-label', [COPY.page(page), ...remarks].join(', '))
  button.title = remarks.join(', ')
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
const nearInList = watch(side, 'item', (page, isNear) => { page.nearInList = isNear })

function release(page) {
  page.canvas.width = page.canvas.height = 0
  page.drawn = false
}

/** The page to draw next: one in view, the nearest to the current page first, then a thumbnail. */
function nextToDraw({ pages, page: current }) {
  const nearest = (one, other) => Math.abs(one.page - current) - Math.abs(other.page - current)
  const waiting = pages.filter(({ failure }) => !failure)
  return waiting.filter((page) => page.near && !page.drawn).sort(nearest)[0]
    ?? waiting.filter((page) => page.nearInList && !page.pictured).sort(nearest)[0]
}

/** Draws one page after another, so that the page in view never waits for the ones passed by. */
async function draw() {
  const drawing = note
  if (!drawing || drawing.drawing) return
  drawing.drawing = true
  for (let page; drawing === note && (page = nextToDraw(drawing));) {
    try {
      const { rgba, templateMissing } = await drawing.worker.call('draw', page.page)
      if (drawing === note) put(page, rgba, templateMissing)
    } catch (error) {
      page.failure = error.kind
      page.sheet.append(element('p', { className: 'notice', textContent: COPY.pageFailure(error.kind) }))
      page.canvas.remove()
    }
  }
  drawing.drawing = false
}

function put(page, rgba, templateMissing) {
  const { canvas, width, height } = page
  Object.assign(canvas, { width, height })
  canvas.getContext('2d', { alpha: false }).putImageData(new ImageData(rgba, width, height), 0, 0)
  page.drawn = true
  if (!page.pictured) {
    const { thumbnail } = page
    thumbnail.width = parseFloat(getComputedStyle(thumbnail).width) * THUMBNAIL_SCALE || 0
    if (thumbnail.width > 0) {
      thumbnail.height = Math.round(thumbnail.width * height / width)
      const context = thumbnail.getContext('2d', { alpha: false })
      context.imageSmoothingQuality = 'high'
      context.drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height)
      page.pictured = true
    }
  }
  if (templateMissing && !page.remarks.includes(COPY.templateMissing)) {
    page.remarks.push(COPY.templateMissing)
    describe(page)
  }
  if (!page.near) release(page)
}

// MARK: Move

/** The scroll place this code set last: the page it chose stays the current one there. */
let settled = null
/** What the view shows, kept when the size changes: the page at its top and how far down it, and its middle across. */
let anchor = { page: 0, part: 0, across: 1 / 2 }

function scrollTo(top, left = view.scrollLeft) {
  view.scrollTo({ top, left, behavior: 'instant' })
  settled = view.scrollTop
  keepAnchor()
}

function keepAnchor() {
  const top = view.scrollTop
  const page = note.pages.findLast(({ section }) => section.offsetTop <= top) ?? note.pages[0]
  if (!page) return
  const { offsetTop, offsetHeight } = page.section
  anchor = {
    page: page.page, part: (top - offsetTop) / Math.max(offsetHeight, 1),
    across: (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth,
  }
}

function restoreAnchor() {
  const page = note?.pages[anchor.page]
  if (!page || view.clientHeight === 0) return
  scrollTo(page.section.offsetTop + anchor.part * page.section.offsetHeight,
    anchor.across * view.scrollWidth - view.clientWidth / 2)
}

function setCurrent(page) {
  note.page = page
  $('place').textContent = $('place').title = COPY.place(page, note.pages.length, note.route)
  select(list, page)
}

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
}

// A window made narrow keeps showing the page, not the list that would cover it.
narrow.addEventListener('change', () => { if (note) showList(!narrow.matches) })

view.addEventListener('scroll', () => {
  if (!note || view.clientHeight === 0) return
  if (settled !== null && Math.abs(view.scrollTop - settled) < SAME_PLACE) return
  settled = null
  keepAnchor()
  const middle = view.scrollTop + view.clientHeight / 2
  const page = note.pages.findLast(({ section }) => section.offsetTop <= middle)
  if (page && page.page !== note.page) setCurrent(page.page)
}, { passive: true })

/** The arrows, Home and End move in a list and show what they reach; Tab leaves it. */
function moveByKeys(items, go) {
  items.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const last = items.children.length - 1
    const at = [...items.children].findIndex((item) => item.contains(document.activeElement))
    const to = { ArrowDown: Math.min(at + 1, last), ArrowUp: Math.max(at - 1, 0), Home: 0, End: last }[event.key]
    if (to === undefined) return
    event.preventDefault()
    items.children[to].firstElementChild.focus()
    if (!narrow.matches) go(to)
  })
}
moveByKeys(list, choose)
moveByKeys(results, showResult)

// MARK: Zoom

function setZoom(value) {
  const step = FITS.includes(value) ? null : Number(value)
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
}

async function stepZoom(larger) {
  const { worker, pages, page } = note
  const { sheet, width } = pages[page]
  const shown = FITS.includes(zoomMenu.value)
    ? sheet.clientWidth * devicePixelRatio / width : Number(zoomMenu.value)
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
  list.hidden = finding
  results.hidden = !finding
  $('side-title').textContent = finding ? COPY.resultsTitle : COPY.pagesTitle
  $('toggle').title = finding ? COPY.resultList : COPY.pageList
  $('toggle').setAttribute('aria-label', $('toggle').title)
  const pagesWhere = (test) => note.words.flatMap((lines, page) => (test(lines) ? [page] : []))
  const [empty, failed] = [pagesWhere((lines) => lines?.length === 0), pagesWhere((lines) => lines === null)]
  const sentences = empty.length === note.words.length ? [COPY.nothingToFind]
    : [empty.length > 0 && COPY.without(empty), failed.length > 0 && COPY.wordsFailed(failed)]
  $('side-note').textContent = sentences.filter(Boolean).join(' ')
  $('side-note').hidden = !finding || !$('side-note').textContent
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

// MARK: Sync

const said = $('sync-said')

/**
 * The status line of the open note (#448): Synced, Sending, Waiting or Cannot Sync, from its edits in the
 * queue and its recent sends, with the list of those sends behind the button. A note with neither, such as
 * one only on this computer, shows no line.
 */
async function showSync() {
  const shown = note
  let kept = null
  if (shown?.id) {
    try {
      kept = await syncOf(shown.id)
    } catch (error) {
      // The line keeps what it showed: a state it cannot read is never shown as Synced.
      console.error(error)
      return
    }
  }
  if (shown !== note) return
  const state = kept && syncState(kept.edits, kept.events)
  const { route, events } = kept ?? {}
  $('sync').hidden = !state
  if (!state) {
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
  $('sync-list').replaceChildren(...events.map((event) => element('li', {},
    element('span', { textContent: COPY.syncEvent(event) }),
    element('time', { dateTime: new Date(event.at).toISOString(), textContent: COPY.syncTime(event.at) }))))
  $('sync-none').hidden = events.length > 0
}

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
  showPlaces()
  $('space').textContent = COPY.space(used)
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
    const { is } = await connection.state()
    place = is === STATES.on ? { state: 'listed', ...await connection.list() } : { state: is, notes: [] }
  } catch (error) {
    place = { state: error.kind === 'unsupported' ? 'noList' : 'out', kind: error.kind, notes: [] }
  }
  if (showing !== shownLibrary) return
  places.set(route, place)
  showPlaces()
}

/** Every list under the filters, each with its count. */
function showPlaces() {
  const filtered = active(filter)
  const own = apply(keptNotes, filter)
  $('kept').replaceChildren(...own.kept.map(({ id }) => rows.get(id)))
  $('computer-count').textContent = COPY.listed(own, filtered, COMPUTER)
  $('places').replaceChildren(...[...places].map(([route, place]) => placeList(route, place, filtered)))
  // The first screen stays as it is until a note is kept or a place that is on has answered.
  $('library').hidden = keptNotes.length === 0 && [...places.values()].every(({ state }) => [STATES.off, STATES.needs, 'looking'].includes(state))
}

function placeList(route, { state, kind, notes, more }, filtered) {
  const title = element('h3', { textContent: COPY.placeName(route) })
  const words = {
    looking: COPY.placeLooking, [STATES.off]: COPY.placeOff(route), [STATES.needs]: COPY.placeNeeds(route),
    noList: COPY.placeNoList(route), out: COPY.connectionFailure(kind, route),
  }[state] ?? null
  // A place's list gives names only so far: no star and no date (#493, #363).
  const shown = apply(notes, filter, { starred: false, date: false })
  const count = element('p', { className: 'count', textContent: words ?? [COPY.listed(shown, filtered, route), more ? COPY.moreThere : ''].filter(Boolean).join(' ') })
  count.setAttribute('role', 'status')
  const items = element('ul', {}, ...(words ? [] : shown.kept.map((one) => placeRow(route, one))))
  const section = element('section', { className: 'place' }, title, count, items)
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
  return element('li', {}, open, star, remove)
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
    console.error(error)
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
    console.error(error)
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

/** Asks in a dialog; Cancel is the default and Escape cancels. */
function askRemove(kept) {
  $('remove-title').textContent = COPY.removeTitle(kept.name)
  $('remove-detail').textContent = COPY.removeDetail(kept.backups)
  removing.returnValue = 'cancel'
  removing.onclose = async () => {
    if (removing.returnValue !== 'remove') return
    try {
      await removeNote(kept.id)
      await forgetCover(kept.hash).catch(console.error)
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
    console.error(error)
    say(COPY.backupsFailed)
  } finally {
    button.textContent = label
    await showLibrary()
  }
}

for (const id of ['save-backups', 'editing-backups']) $(id).addEventListener('click', () => void saveBackups($(id)))
// Another tab may have kept or removed a note meanwhile, and a connection may be back: its waiting edits leave (#360).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  chrome.runtime.sendMessage({ call: 'send' }).catch(() => {})
  void showLibrary()
  void showSync()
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
    void space().then(({ backups }) => markBackups($('editing-backups'), backups), console.error)
    editing.returnValue = 'cancel'
    editing.onclose = () => resolve(editing.returnValue === 'on' && turnOnEditing().then(() => true, (error) => {
      console.error(error)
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
export async function edit(change, key = crypto.randomUUID()) {
  try {
    return await saveEdit(change, key)
  } catch (error) {
    if (error.kind !== EDITING_OFF || !await askEditing()) throw error
    return saveEdit(change, key)
  }
}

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
    if (shown !== note || (refused.length > 0 && !await askUnwritten(shown.name, refused))) return
    const address = URL.createObjectURL(new Blob([bytes]))
    element('a', { href: address, download: COPY.copyName(shown.name) }).click()
    // The download has its own copy once it started.
    setTimeout(() => URL.revokeObjectURL(address), LINK_LIFE)
  } catch (error) {
    console.error(error)
    if (shown === note) say(COPY.copyFailure(error.kind, shown.name))
  } finally {
    button.removeAttribute('aria-disabled')
  }
}

/** Asks in a dialog whether to download a copy without the edits `refused`; Cancel is the default and Escape cancels. */
function askUnwritten(name, refused) {
  $('unwritten-title').textContent = COPY.unwrittenTitle(name, refused.length)
  $('unwritten-list').replaceChildren(...refused.map((one) => element('li', { textContent: COPY.unwritten(one) })))
  $('unwritten-detail').textContent = COPY.unwrittenDetail(refused.length)
  unwritten.returnValue = 'cancel'
  return new Promise((resolve) => {
    unwritten.addEventListener('close', () => resolve(unwritten.returnValue === 'download'), { once: true })
    unwritten.showModal()
  })
}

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
$('check').addEventListener('click', () => say(COPY.checked(note.check)))
$('download').addEventListener('click', () => void downloadCopy())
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
  } else if (event.key === 'Enter' && event.shiftKey) {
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
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
  if (event.key === ',' && document.body.dataset.view === 'start') {
    event.preventDefault()
    openSettings()
  } else if (event.key === 'o') {
    event.preventDefault()
    chooseFile()
  } else if (event.key === 'f' && note) {
    event.preventDefault()
    query.select()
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
addEventListener('drop', (event) => {
  if (!holdsFile(event)) return
  event.preventDefault()
  delete document.body.dataset.dragging
  const { files } = event.dataTransfer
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
    console.error(error)
    localStorage.removeItem(LAST_NOTE)
    if (!chosen()) say(COPY.lastNoteGone(last.name))
  } finally {
    reopening = false
  }
}

// Edits waiting since Brave was closed leave when a page opens, as at Brave's start (#971).
chrome.runtime.sendMessage({ call: 'send' }).catch(() => {})
// `page.html#settings` opens on Settings.
if (location.hash === '#settings') openSettings()
// Ready once every part has drawn or failed, never before the slowest.
Promise.allSettled([showLibrary(), document.body.dataset.view === 'settings' && showSettings()])
  .then((parts) => { void reopenLast(); return parts })
  .then((parts) => parts.filter(({ status }) => status === 'rejected').forEach(({ reason }) => console.error(reason)))
  .finally(() => { document.documentElement.dataset.ready = 'true' })

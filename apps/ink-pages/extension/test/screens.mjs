// Which screens of the extension a change can affect, the approved pictures of the main ones, and the
// measured layout check that renders.mjs --check runs (#885).
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { rawPixels } from '../../scripts/lib/png.mjs'

export const ROOT = path.resolve(import.meta.dirname, '../../../..')
const APP = 'apps/ink-pages'
const EXTENSION = `${APP}/extension`

/** Every screen renders.mjs draws, in its order. */
export const SCREENS = [
  'start', 'start-notice', 'reading', 'list', 'list-width', 'pages-selected', 'pages-selected-menu', 'stars', 'no-stars', 'find', 'results', 'no-words', 'fit-page', 'largest', 'single-page', 'two-pages', 'read-only', 'unreadable', 'checked', 'download',
  'download-menu', 'joined', 'join-refused', 'export-left-out', 'exported', 'printing', 'print-unprinted',
  'notice', 'library', 'search-all', 'send', 'send-taken', 'library-filters', 'export-notes', 'export-notes-done', 'free-space', 'low-space', 'versions', 'help', 'help-keys', 'learn-more', 'library-copies', 'compare', 'compare-keep', 'remove', 'editing', 'selected', 'moving', 'snapping', 'resizing', 'resize-small', 'resize-edge', 'resize-keys', 'marquee', 'menu', 'edit-menu', 'turn-menu', 'turn-refused', 'turn-hides', 'turning', 'turned', 'turn-failed', 'backgrounds-menu', 'backgrounds-refused', 'backgrounds-fitting', 'backgrounds-preview', 'backgrounds-none', 'backgrounds-cancelled', 'backgrounds-adding', 'backgrounds-added', 'backgrounds-failed', 'delete-refused', 'convert', 'convert-none', 'convert-refused', 'cut-failed', 'settings', 'settings-details', 'settings-developer', 'developer-structure', 'pair', 'pair-failed',
  'settings-paired', 'settings-off', 'forget', 'start-tablet-failed', 'cloud-sign-in', 'cloud-code', 'cloud-refused', 'cloud-signed-in',
  'cloud-again', 'synced', 'sync-sending', 'sync-waiting', 'sync-cannot', 'sync-unsent', 'sync-discarded',
  'not-downloaded', 'downloaded',
  'edit-waiting', 'insert-menu', 'insert-read-only', 'inserted', 'ink-pasted', 'insert-table', 'insert-table-refused', 'shape-inserted', 'edit-refused',
]
/** The main screens: only these have approved pictures, light and dark, at the default size (owner, 2026-12-15). */
export const MAIN = ['start', 'reading', 'results', 'library']
/** The size of the approved pictures. */
export const APPROVED_SIZE = 'default'
export const APPROVED = path.join(import.meta.dirname, 'approved')
/** Only the repository's fonts, the covers' own (design/covers/render.mjs), so text has the same pixels everywhere. */
export const FONTS = path.join(ROOT, 'design/fonts/fonts.conf')

const OPENS = SCREENS.filter((screen) => screen !== 'start')
const START = ['start']
/** The screens of Settings, of a tablet that does not answer (#921, #493), and of signing in to Supernote Cloud (#363). */
const CONNECTED = ['settings', 'settings-details', 'pair', 'pair-failed', 'settings-paired', 'settings-off', 'forget', 'start-tablet-failed',
  'cloud-sign-in', 'cloud-code', 'cloud-refused', 'cloud-signed-in', 'cloud-again']
/** Developer Tools in Settings, and Note Structure of a kept note (#767). */
const DEVELOPER = ['settings-developer', 'developer-structure']
/** A selection on a page, while it moves, snaps (#336) or is resized (#1011), resized by keys (#1018), its menu (#898), a selection rectangle (#1010), Delete and Cut that remove nothing (#883), and Convert to Text (#342). */
const SELECT = ['selected', 'moving', 'snapping', 'resizing', 'resize-small', 'resize-edge', 'resize-keys', 'marquee', 'menu', 'edit-menu', 'delete-refused', 'convert', 'convert-none', 'convert-refused', 'cut-failed']
/** The two copies of a note changed on both sides, side by side, and Keep This Copy, which asks first (#909). */
const COMPARE = ['compare', 'compare-keep']
/** The status line of an open note and its recent sends (#448). */
const SYNC = ['synced', 'sync-sending', 'sync-waiting', 'sync-cannot', 'sync-unsent', 'sync-discarded', 'not-downloaded', 'downloaded']
/** An edit drawn at once with Undo, and a refused one with Try Again (#314). */
const EDITS = ['edit-waiting', 'edit-refused']
/** Turn Page in the Edit menu, dimmed with its reason, the ink it would take off the page, under way, done and failed (#341). */
const TURN = ['turn-menu', 'turn-refused', 'turn-hides', 'turning', 'turned', 'turn-failed']
/** Pages with Background (#340): its entry, dimmed beside a landscape page, the pictures fitted, their previews, none read, Cancel, being added, added and failed. */
const BACKGROUNDS = ['backgrounds-menu', 'backgrounds-refused', 'backgrounds-fitting', 'backgrounds-preview', 'backgrounds-none', 'backgrounds-cancelled', 'backgrounds-adding', 'backgrounds-added', 'backgrounds-failed']
/** The Insert list, on a note that takes an edit and on one that does not (#919), a picture inserted (#264), ink pasted (#327), and a shape and a table (#351). */
const INSERT = ['insert-menu', 'insert-read-only', 'inserted', 'ink-pasted', 'insert-table', 'insert-table-refused', 'shape-inserted']
/**
 * Each input of the screens, by path from the repository root, with the screens it can change and why. The
 * longest path that starts a file wins. A part that the page or its worker loads draws the first screen at
 * least, which proves the extension still opens.
 */
const RULES = [
  { paths: [`${EXTENSION}/dom.js`], screens: SCREENS, why: 'the helpers that every part is drawn with' },
  { paths: [`${EXTENSION}/page.html`], screens: SCREENS, why: 'the markup of every screen' },
  { paths: [`${EXTENSION}/page.css`], screens: SCREENS, why: 'the styles of every screen' },
  { paths: [`${EXTENSION}/page.js`], screens: SCREENS, why: 'the code of every screen' },
  { paths: [`${EXTENSION}/copy.js`], screens: SCREENS, why: 'the words of every screen' },
  { paths: [`${EXTENSION}/shells/extension/manifest.json`], screens: SCREENS, why: 'the permissions and code policy every screen runs under' },
  { paths: [`${EXTENSION}/icons/`], screens: ['start', 'start-notice', 'library', 'search-all', 'library-filters', 'library-copies', 'remove'], why: 'the icon on the first screen' },
  {
    paths: [`${EXTENSION}/note-worker.js`, `${EXTENSION}/worker.js`, `${EXTENSION}/reader.js`],
    screens: OPENS, why: 'the reader that every note opened goes through',
  },
  {
    paths: [`${APP}/Sources/`, `${APP}/NoteFormat/`, `${APP}/Package.swift`, `${APP}/scripts/lib/wasm.sh`],
    screens: OPENS, why: 'the reader, built into page-reader.wasm',
  },
  { paths: [`${APP}/NoteFormat/Tests/`], screens: [], why: 'a test of the reader' },
  { paths: [`${APP}/NoteFormat/Tests/NoteFormatTests/Fixtures/`], screens: OPENS, why: 'the sample notes the screens open' },
  {
    paths: [`${EXTENSION}/library.js`, `${EXTENSION}/store.js`],
    screens: ['start', 'reading', 'library', 'search-all', 'library-filters', 'library-copies', ...COMPARE, 'remove', ...SYNC, ...EDITS, ...DEVELOPER], why: 'keeps each note opened, which the first screen and Note Structure list, its sends, its history, the two copies of a note changed on both sides and the lines Developer Tools keep',
  },
  {
    paths: [`${EXTENSION}/covers.js`, `${EXTENSION}/filters.js`],
    screens: ['start', 'library', 'search-all', 'library-filters', 'library-copies', 'remove'], why: 'the pictures and the filters of the library',
  },
  {
    paths: [
      `${EXTENSION}/shells/extension/`, `${EXTENSION}/shell.js`, `${EXTENSION}/aim.js`,
      `${EXTENSION}/edit-limits.js`,
    ],
    screens: START, why: 'loaded with the extension, and no screen shows what it does yet',
  },
  {
    paths: [`${EXTENSION}/developer.js`, `${EXTENSION}/log.js`],
    screens: ['start', ...DEVELOPER], why: 'Developer Tools and the lines they keep for Export Logs (#767)',
  },
  { paths: [`${EXTENSION}/export.js`], screens: ['start', 'reading', 'download-menu', 'export-left-out', 'exported'], why: 'the text and the PDF an export gives, loaded by the note\'s worker (#901, #941)' },
  { paths: [`${EXTENSION}/exporting.js`, `${EXTENSION}/export-notes.js`, `${EXTENSION}/zip.js`], screens: ['start', 'library', 'export-notes', 'export-notes-done'], why: 'Export Notes: its dialog, its files and their ZIP (#914)' },
  { paths: [`${EXTENSION}/help.js`, `${EXTENSION}/helping.js`], screens: ['start', 'help', 'help-keys', 'learn-more'], why: 'Help and Learn More (#910)' },
  { paths: [`${EXTENSION}/backups.js`], screens: ['start', 'library', 'free-space', 'low-space'], why: 'which backups may leave and when the space is low (#523)' },
  { paths: [`${EXTENSION}/versions.js`], screens: ['start', 'versions'], why: 'the versions of a note (#515)' },
  { paths: [`${EXTENSION}/compare.js`], screens: ['start', ...COMPARE], why: 'the two copies of a note changed on both sides, side by side (#909)' },
  { paths: [`${EXTENSION}/turning.js`], screens: ['start', 'edit-menu', ...TURN, 'backgrounds-menu', 'backgrounds-adding', 'backgrounds-added', 'backgrounds-failed'], why: 'Turn Page, its reasons and its save, which Pages with Background shares (#341, #340)' },
  { paths: [`${EXTENSION}/backgrounds.js`], screens: ['start', 'insert-menu', ...BACKGROUNDS], why: 'Pages with Background: its entry, its dialog and its save (#340)' },
  { paths: [`${EXTENSION}/keys.js`], screens: ['start', 'help-keys', 'menu', 'edit-menu'], why: 'the keys that Help and the menus show (#910)' },
  { paths: [`${EXTENSION}/save.js`], screens: ['start', 'send', 'send-taken', 'turning', 'turned', 'turn-failed', 'backgrounds-adding', 'backgrounds-added', 'backgrounds-failed'], why: 'sends a whole note (#504), a page turned (#341) and pages with a background (#340)' },
  { paths: [`${EXTENSION}/search.js`], screens: ['start', 'search-all'], why: 'the search over every kept note (#519)' },
  { paths: [`${EXTENSION}/queue.js`], screens: ['start', 'download', ...COMPARE, 'editing', ...SELECT, ...SYNC, ...EDITS, 'inserted'], why: 'the waiting edits, which Download a Copy and the comparison of two copies write, the sends the status line shows, the refusal that opens the notice, where the edits ahead put a selection, and the size limit of an inserted picture' },
  {
    paths: [`${EXTENSION}/undo.js`, `${EXTENSION}/history.js`],
    screens: ['start', 'reading', ...SELECT, ...EDITS, 'inserted', 'export-left-out', 'turned', 'backgrounds-added'], why: 'the edits drawn at once with the selection over them, the refusal over the pages, Undo and Redo, a page turned or pages added laid out again, and the edits an export names',
  },
  { paths: [`${EXTENSION}/editing.js`], screens: ['start', 'editing'], why: 'the choice to edit, which the notice before the first edit turns on' },
  { paths: [`${EXTENSION}/helper-request.js`], screens: ['start', 'inserted', 'ink-pasted'], why: 'the request of an edit that the tablet and the shared writer read, the base64 of an inserted picture, and a paste split into calls' },
  { paths: [`${EXTENSION}/settings.js`, `${EXTENSION}/report.js`], screens: ['start', ...CONNECTED, ...DEVELOPER], why: 'the code of Settings, with its Report a Bug link (#659) and Developer Tools (#767)' },
  { paths: [`${EXTENSION}/sync.js`], screens: ['start', ...SYNC], why: 'the state of the status line and its recent sends' },
  {
    paths: [
      `${EXTENSION}/connection.js`, `${EXTENSION}/destinations.js`, `${EXTENSION}/paired.js`, `${EXTENSION}/tablet.js`,
      `${EXTENSION}/cloud.js`, `${EXTENSION}/md5.js`,
    ],
    screens: ['start', ...CONNECTED], why: 'the connections that Settings and the library show',
  },
  { paths: [`${EXTENSION}/shells/plain/`], screens: [], why: 'the plain shell, which only its own test loads' },
  { paths: [`${EXTENSION}/store/`], screens: [], why: 'the store\'s text and package, which no screen shows' },
  { paths: [`${EXTENSION}/AGENTS.md`, `${EXTENSION}/CLAUDE.md`], screens: [], why: 'guidance' },
  { paths: [`${EXTENSION}/test/`], screens: [], why: 'a test of another part' },
  { paths: [`${EXTENSION}/test/pictures.mjs`], screens: BACKGROUNDS, why: 'the pictures that the screens of Pages with Background pick (#340)' },
  {
    paths: [
      `${EXTENSION}/test/renders.mjs`, `${EXTENSION}/test/screens.mjs`, `${EXTENSION}/test/driver.mjs`,
      `${EXTENSION}/test/samples.mjs`, `${EXTENSION}/test/fake-cloud.mjs`, `${EXTENSION}/test/approved/`, `${APP}/scripts/lib/png.mjs`,
      `${APP}/scripts/extension.sh`, `${APP}/scripts/brave.sh`, 'trials/brave-extension/open.mjs', 'design/fonts/',
    ],
    screens: SCREENS, why: 'the drawing and comparing itself',
  },
]

/** The rule of one file, by its path from the repository root; none for a file no screen reads. */
export function rule(file) {
  let found
  for (const one of RULES) {
    for (const start of one.paths) {
      const matches = start.endsWith('/') ? file.startsWith(start) : file === start
      if (matches && (!found || start.length > found.start.length)) found = { ...one, start }
    }
  }
  return found
}

/**
 * The screens that `files` can change, each with why: `draw` is `[{ screen, why }]` in the order of
 * SCREENS, `skip` the other screens, and `quiet` the files that change none. A file of the extension or of
 * the reader with no rule fails, so that a new part is never left out in silence.
 */
export function affected(files) {
  const reasons = new Map()
  const quiet = []
  for (const file of files) {
    const found = rule(file)
    if (!found && [`${EXTENSION}/`, `${APP}/Sources/`].some((start) => file.startsWith(start))) {
      throw new Error(`${file} has no rule in extension/test/screens.mjs: add the screens it can change`)
    }
    if (!found || found.screens.length === 0) {
      quiet.push(file)
      continue
    }
    for (const screen of found.screens) reasons.set(screen, [...reasons.get(screen) ?? [], `${file} (${found.why})`])
  }
  return {
    draw: SCREENS.filter((screen) => reasons.has(screen)).map((screen) => ({ screen, why: reasons.get(screen).join('; ') })),
    skip: SCREENS.filter((screen) => !reasons.has(screen)),
    quiet,
  }
}

/** The files changed since the Git revision `base`, committed or not, and the new ones Git does not ignore. */
export function changedSince(base) {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean)
  return [...new Set([...git('diff', '--name-only', base, '--'), ...git('ls-files', '--others', '--exclude-standard')])]
}

/** How many pixels of two PNGs differ in any channel; Infinity when their sizes or kinds differ. */
export function differing(one, other) {
  const [a, b] = [rawPixels(one), rawPixels(other)]
  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) return Infinity
  let count = 0
  for (let at = 0; at < a.data.length; at += a.channels) {
    for (let channel = 0; channel < a.channels; channel += 1) {
      if (a.data[at + channel] !== b.data[at + channel]) {
        count += 1
        break
      }
    }
  }
  return count
}

/**
 * Evaluated in the page: one sentence for each text cut off, each two things that cover each other, and each
 * sideways scroll, else an empty list. Text shortened with an ellipsis is designed so when its own title holds
 * it whole, as the note's name does; and the page view (#pages) scrolls sideways when a page is wider than the
 * window, as Actual Size and above ask.
 */
export const MEASURE = `(() => {
  const PANS = '#pages'
  const problems = []
  // A modal dialog, or an open popover such as the recent sends (#448), is the top layer: only it is measured.
  const scope = document.querySelector('dialog:modal, :popover-open') ?? document.body
  const name = (one) => one.localName + (one.id ? '#' + one.id : '') +
    (ownText(one) ? ' «' + one.textContent.trim().replace(/\\s+/g, ' ').slice(0, 40) + '»' : '')
  const seen = (one) => {
    const box = one.getBoundingClientRect()
    return one.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && box.width > 1 && box.height > 1
  }
  const clips = (one) => getComputedStyle(one).overflowX !== 'visible' || getComputedStyle(one).overflowY !== 'visible'
  const scrolls = (one) => ['auto', 'scroll'].includes(getComputedStyle(one).overflowX) || ['auto', 'scroll'].includes(getComputedStyle(one).overflowY)
  const ownText = (one) => [...one.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
  const view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
  const inside = (box, room) => box.left >= room.left - 0.5 && box.right <= room.right + 0.5 && box.top >= room.top - 0.5 && box.bottom <= room.bottom + 0.5
  // The part of an element that shows: inside each box that clips it and inside the window.
  const shown = (one) => {
    let { left, top, right, bottom } = one.getBoundingClientRect()
    for (let up = one.parentElement; up; up = up.parentElement) {
      if (!clips(up)) continue
      const room = up.getBoundingClientRect()
      left = Math.max(left, room.left); top = Math.max(top, room.top); right = Math.min(right, room.right); bottom = Math.min(bottom, room.bottom)
    }
    return { left: Math.max(left, 0), top: Math.max(top, 0), right: Math.min(right, innerWidth), bottom: Math.min(bottom, innerHeight) }
  }

  const root = document.scrollingElement
  if (root.scrollWidth > innerWidth) problems.push('sideways scroll: the page is ' + root.scrollWidth + ' px wide in a window of ' + innerWidth)
  for (const one of scope.querySelectorAll('*')) {
    if (!seen(one) || one.matches(PANS) || !['auto', 'scroll'].includes(getComputedStyle(one).overflowX)) continue
    if (one.scrollWidth > one.clientWidth + 1) problems.push('sideways scroll: ' + name(one) + ' is ' + one.scrollWidth + ' px wide in ' + one.clientWidth)
  }

  const texts = [...scope.querySelectorAll('*')].filter((one) => seen(one) && ownText(one))
  for (const one of texts) {
    const style = getComputedStyle(one)
    if (style.textOverflow === 'ellipsis') {
      const whole = one.title.trim() === one.textContent.trim()
      if (one.scrollWidth > one.clientWidth + 1 && !whole) problems.push('cut text: ' + name(one) + ', shortened with no title that holds it whole')
      continue
    }
    // Its own words only: a child, such as a hidden phrase for screen readers, is measured on its own.
    const glyphs = [...one.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
      .map((node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect() })
      .reduce((all, box) => ({ left: Math.min(all.left, box.left), top: Math.min(all.top, box.top),
        right: Math.max(all.right, box.right), bottom: Math.max(all.bottom, box.bottom) }))
    let room = view
    for (let up = one; up; up = up.parentElement) {
      if (up !== one && scrolls(up)) { room = null; break }
      if (up !== one && clips(up)) { room = up.getBoundingClientRect(); break }
    }
    const ownCut = clips(one) && !scrolls(one) && (one.scrollWidth > one.clientWidth + 1 || one.scrollHeight > one.clientHeight + 1)
    if (ownCut || (room && !inside(glyphs, room))) problems.push('cut text: ' + name(one))
  }

  const things = [...scope.querySelectorAll('button, select, input, img, a, output, [role=img]:not(canvas)'), ...texts]
    .filter((one, at, all) => seen(one) && all.indexOf(one) === at && !all.some((other) => other !== one && other.matches('button, select, a') && other.contains(one)))
    .sort((one, other) => one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
  const boxes = things.map((one) => [one, shown(one)]).filter(([, box]) => box.right - box.left > 0.5 && box.bottom - box.top > 0.5)
  for (const [at, [one, box]] of boxes.entries()) {
    for (const [other, otherBox] of boxes.slice(at + 1)) {
      if (one.contains(other) || other.contains(one)) continue
      // A check box drawn on the corner of its own label's picture is the design, not a clash.
      if ([one, other].some((box, side) => box.labels?.length && [...box.labels].some((label) => label.contains([one, other][1 - side])))) continue
      const width = Math.min(box.right, otherBox.right) - Math.max(box.left, otherBox.left)
      const height = Math.min(box.bottom, otherBox.bottom) - Math.max(box.top, otherBox.top)
      if (width > 0.5 && height > 0.5) problems.push('overlap: ' + name(one) + ' and ' + name(other))
    }
  }
  return problems
})()`

// The two copies of a note changed on both sides, side by side (#909). The queue keeps them as two notes (#360): the
// edited one, with the edits that stay with it, and the other side's newer one. The dialog shows only the pages that
// differ, with their kinds of change, as the reader's `compare` (the core's `NoteDiff.differences`) finds them on the
// edited copy with its edits written in, as Download a Copy writes them, and on the other one.
//
// Nothing changes until the person chooses:
// - Keep This Copy, your copy: it replaces the note at its connection, with the edits written in, through save.js
//   (#891); the copy that was there stays as a version of the note. Only when the writer writes every edit.
// - Keep This Copy, the other side's: your copy leaves the list, kept with its edits as a version of the note.
// - Keep Both: your copy becomes a note of this computer, whose edits wait for Download a Copy; the other stays.
// - Add as New Page: one page of your copy goes into the note at its connection as a new page, through the reader's
//   `takePage` (the core's `NoteWriter.copyPage`) and save.js; every page there keeps its bytes.
// - Close, and Escape, change nothing: both copies stay.
import { REFUSED } from './connection.js'
import { COPY } from './copy.js'
import { forgetCover } from './covers.js'
import { destinations } from './destinations.js'
import { $, element } from './dom.js'
import { backUpNote, checkSettle, copiesOf, keepBothCopies, keepOneCopy, revertTo } from './library.js'
import { logFailure } from './log.js'
import { NoteWorker } from './note-worker.js'
import { editsOfConflict } from './queue.js'
import { replaceNote, sha256 } from './save.js'
import { announce } from './sync.js'

const failure = (kind) => Object.assign(new Error(`the two copies were not settled: ${kind}`), { kind })
/** The width of a page's picture, in pixels: twice the 14 rem the dialog shows at most (page.css), so it stays sharp. */
const PICTURE_WIDTH = 448

/**
 * The two copies of the note `id`, either of them, compared with `worker`, a `NoteWorker`: `{ edited, place, mine,
 * keys, unwritten, pages, differences }`. `mine` is the bytes of the edited copy with its edits written in, `keys`
 * those edits, `unwritten` the ones the writer cannot write yet, and `pages` the page count of the other copy.
 */
export async function compareCopies(id, worker) {
  const { edited, place } = await copiesOf(id)
  const edits = await editsOfConflict(edited.id)
  let mine = new Uint8Array(await edited.copy.arrayBuffer())
  let unwritten = []
  if (edits.length > 0) {
    await worker.call('open', edited.copy)
    ;({ bytes: mine, refused: unwritten } = await worker.call('copy', edits))
  }
  const { pages } = await worker.call('open', place.copy)
  const differences = await worker.call('compare', new Blob([mine]), place.copy)
  return { edited, place, mine, keys: edits.map(({ key }) => key), unwritten, pages: pages.length, differences }
}

/** The connection that holds the other side's copy, when it takes a whole note there; else it rejects `cannot`. */
function saver({ place }) {
  const destination = destinations[place.route]
  if (!destination?.stage || destination.readOnly || typeof place.where !== 'string') throw failure('cannot')
  return destination
}

/** Removes the first pages' pictures of the versions `hashes`, which no kept note has any more; one left is only space. */
const dropCovers = (hashes) => Promise.all(hashes.map((hash) => forgetCover(hash).catch(logFailure)))

/** Keep This Copy, your copy: the note at its connection gets it, with its edits, and the copy that was there stays as a version. */
export async function keepYours(copies, worker) {
  const { edited, place, mine, keys, unwritten } = copies
  if (unwritten.length > 0) throw failure('unwritten')
  const destination = saver(copies)
  await checkSettle('yours', edited.id, place.id)
  const { hash, words } = await worker.call('open', new Blob([mine]))
  // The copy there is in the library already, and `keepOneCopy` keeps it as a version.
  const result = await replaceNote(destination, { note: place.where, before: place.hash, bytes: mine, backUp: async () => {} })
  if (result === REFUSED.changed) throw failure('changed')
  await keepOneCopy(edited.id, place.id, { written: { copy: new Blob([mine]), hash, words, keys } })
  announce()
  await dropCovers([place.hash, edited.hash].filter((one) => one !== hash))
}

/** Keep This Copy, the other side's: your copy leaves the list, kept with its edits as a version of the note. */
export async function keepTheirs({ edited, place, mine }) {
  await keepOneCopy(place.id, edited.id, { version: { copy: new Blob([mine]), hash: await sha256(mine) } })
  announce()
  if (edited.hash !== place.hash) await dropCovers([edited.hash])
}

/** Keep Both: your copy becomes a note of this computer with its edits, and the other side's stays the note there. */
export async function keepBoth({ edited, place }) {
  await keepBothCopies(edited.id, place.id, COPY.copyName(edited.name))
  announce()
}

/**
 * Add as New Page: page `first` of your copy goes into the note at its connection, after its own page there, else at
 * its place in your copy. Resolves `{ at }`, the new page's place from 0, or `{ refusal }`, the core's, with nothing sent.
 */
export async function addPage(copies, { first, second }, worker) {
  const { edited, place, mine, pages } = copies
  const destination = saver(copies)
  await checkSettle('page', edited.id, place.id)
  const at = second === null ? Math.min(first, pages) : second + 1
  const { bytes, refusal } = await worker.call('takePage', place.copy, new Blob([mine]), first, at)
  if (refusal) return { refusal }
  const { hash, words } = await worker.call('open', new Blob([bytes]))
  const result = await replaceNote(destination, { note: place.where, before: place.hash, bytes, backUp: () => backUpNote(place.id) })
  if (result === REFUSED.changed) throw failure('changed')
  if (!await revertTo(place.id, { from: place.hash, copy: new Blob([bytes]), hash, words })) throw failure('changed')
  announce()
  return { at }
}

/**
 * Opens the comparison of the kept note `kept`, either copy. `module` is the compiled reader; `done(sentence)` runs once
 * a choice settled the two copies, with what the page then says.
 */
export async function showComparison(kept, { module, done }) {
  const dialog = $('compare')
  const [worker, pictures] = [new NoteWorker(await module), new NoteWorker(await module)]
  const addresses = []
  const buttons = () => [...dialog.querySelectorAll('.copies button, #compare-list button, #compare-both')]
  const say = (sentence = '') => { $('compare-notice').textContent = sentence }
  let copies = null
  let shown = 0

  /** Turns each choice off while one runs, and back on as the copies allow. */
  const allow = (on) => {
    for (const button of buttons()) button.disabled = !on
    if (!on || !copies) return
    let cannot = null
    try {
      saver(copies)
    } catch (error) {
      cannot = COPY.compareFailure(error.kind, copies.place)
    }
    const yours = $('keep-yours')
    yours.disabled = cannot !== null || copies.unwritten.length > 0
    yours.title = cannot ?? (copies.unwritten.length > 0 ? COPY.compareFailure('unwritten', copies.place) : '')
    for (const add of dialog.querySelectorAll('#compare-list button')) {
      add.disabled = cannot !== null
      add.title = cannot ?? ''
    }
  }

  /** One copy's page in a row: its picture, drawn after the rows show, or what it lacks. */
  const figure = (page, yours, route) => {
    if (page === null) return element('figure', {}, element('p', { className: 'none', textContent: COPY.notIn(yours, route) }))
    const picture = element('img', { alt: COPY.comparedPage(page, yours, route), decoding: 'async' })
    const caption = element('figcaption', { textContent: COPY.page(page) })
    caption.setAttribute('aria-hidden', 'true')
    return element('figure', {}, picture, caption)
  }

  /** Draws each row's pictures, one after another, until the list shows other rows. */
  const draw = async (showing, rows) => {
    for (const { pictures: wanted } of rows) {
      for (const { img, file, page } of wanted) {
        if (showing !== shown) return
        try {
          const address = URL.createObjectURL(await pictures.call('pagePicture', file, page, PICTURE_WIDTH))
          addresses.push(address)
          img.src = address
        } catch (error) {
          if (!error.kind) logFailure(error)
          img.alt = `${img.alt}. ${COPY.pictureFailed}`
          img.title = COPY.pictureFailed
        }
      }
    }
  }

  const list = async () => {
    const showing = (shown += 1)
    $('compare-state').textContent = COPY.comparing
    $('compare-list').replaceChildren()
    allow(false)
    copies = await compareCopies(kept.id, worker)
    if (showing !== shown) return
    const { edited, place, differences } = copies
    const route = place.route
    const mine = new Blob([copies.mine])
    const rows = differences.map((difference) => {
      const [left, right] = [figure(difference.first, true, route), figure(difference.second, false, route)]
      const item = element('li', {}, element('div', { className: 'pair' }, left, right),
        element('p', { className: 'kinds', textContent: COPY.changes(difference.kinds, route) }))
      if (difference.first !== null) {
        const add = element('button', { type: 'button', textContent: COPY.addPage })
        add.setAttribute('aria-label', COPY.addPageOf(difference.first, route))
        add.addEventListener('click', () => void run(async () => {
          const { at, refusal } = await addPage(copies, difference, worker)
          if (refusal) return COPY.compareRefused(refusal)
          await list()
          return COPY.pageAdded(difference.first, at, route)
        }, false))
        item.append(add)
      }
      const wanted = [[left, mine, difference.first], [right, place.copy, difference.second]]
        .filter(([, , page]) => page !== null).map(([one, file, page]) => ({ img: one.querySelector('img'), file, page }))
      return { item, pictures: wanted }
    })
    $('compare-list').replaceChildren(...rows.map(({ item }) => item))
    $('compare-state').textContent = COPY.compareCount(differences.length)
    $('compare-yours-detail').textContent = COPY.compareYoursDetail(copies.keys.length)
    $('keep-yours').setAttribute('aria-label', COPY.keepYoursOf(edited.name))
    $('keep-theirs').setAttribute('aria-label', COPY.keepTheirsOf(place.name, route))
    if (copies.unwritten.length > 0) say(COPY.compareUnwritten(copies.unwritten.length, route))
    allow(true)
    void draw(showing, rows)
  }

  /** Runs one choice; `settles` closes the dialog after it, with its sentence said on the page. */
  const run = async (choice, settles) => {
    allow(false)
    say()
    try {
      const sentence = await choice()
      if (settles) {
        dialog.close()
        done(sentence)
        return
      }
      say(sentence)
    } catch (error) {
      logFailure(error)
      say(COPY.compareFailure(error.kind, copies?.place ?? kept))
    }
    allow(true)
    $('compare-close').focus()
  }

  /** Keep This Copy asks first, as it replaces a note or takes one out of the list. */
  const ask = (yours) => {
    const question = $('keep-copy')
    const { edited, place } = copies
    $('keep-copy-title').textContent = yours ? COPY.keepYoursTitle(place.name, place.route) : COPY.keepTheirsTitle(place.route)
    $('keep-copy-detail').textContent = yours ? COPY.keepYoursDetail(place.route) : COPY.keepTheirsDetail
    question.returnValue = 'cancel'
    question.onclose = () => {
      if (question.returnValue !== 'keep') return
      void run(async () => {
        await (yours ? keepYours(copies, worker) : keepTheirs(copies))
        return yours ? COPY.keptYours(edited.name, place.route) : COPY.keptTheirs(place.name, place.route)
      }, true)
    }
    question.showModal()
  }

  const route = kept.route
  $('compare-title').textContent = COPY.compareTitle(kept.name)
  $('compare-detail').textContent = COPY.compareDetail(kept.name, route)
  $('compare-yours').textContent = COPY.compareYours
  $('compare-yours-detail').textContent = ''
  $('compare-theirs').textContent = COPY.compareTheirs(route)
  $('compare-theirs-detail').textContent = COPY.compareTheirsDetail
  for (const id of ['keep-yours', 'keep-theirs']) $(id).textContent = COPY.keepThisCopy
  $('keep-yours').onclick = () => ask(true)
  $('keep-theirs').onclick = () => ask(false)
  $('compare-both').textContent = COPY.keepBoth
  $('compare-both-detail').textContent = COPY.keepBothDetail(kept.name, route)
  $('compare-both').onclick = () => void run(async () => {
    await keepBoth(copies)
    return COPY.keptBoth(copies.edited.name, copies.place.route)
  }, true)
  $('keep-copy-cancel').textContent = COPY.cancel
  $('keep-copy-go').textContent = COPY.keepThisCopy
  $('compare-close').textContent = COPY.compareClose
  $('compare-close').onclick = () => dialog.close()
  dialog.onclose = () => {
    shown += 1
    worker.end()
    pictures.end()
    for (const address of addresses) URL.revokeObjectURL(address)
  }
  say()
  dialog.showModal()
  try {
    await list()
  } catch (error) {
    logFailure(error)
    $('compare-state').textContent = ''
    say(COPY.compareFailure(error.kind, kept))
    // Only Close is left when the two copies cannot be read; Keep Both needs them too.
    allow(false)
  }
}

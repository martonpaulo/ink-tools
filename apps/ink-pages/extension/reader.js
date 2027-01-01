// The reader and the rules, page-reader.wasm, as calls (#970). It runs in the page's worker and in
// Node, so it uses nothing of the page. The calls are in Sources/page-reader/Exports.swift.

/** Every call of the system the reader does not need answers «not supported» (WASI preview 1, `errno`). */
const NOT_SUPPORTED = 58
const NANOSECONDS = 1_000_000n
const WORD = 4
const LONG = 8
/** The weights of red, green and blue in a grey (ITU-R BT.601), as the tablet's own pictures have. */
const LUMA = [0.299, 0.587, 0.114]
const RGBA = 4

/** What `draw` draws of a page: all of it, its ink alone on white, or its template alone (#898). */
export const PARTS = Object.freeze({ whole: 'whole', ink: 'ink', paper: 'paper' })

/** A call that failed: `kind` is `damaged`, `unsupported`, `noDrawing` or `stopped`. */
export class ReaderError extends Error {
  constructor(kind) {
    super(`the reader failed: ${kind}`)
    this.kind = kind
  }
}

export class Reader {
  #module
  #calls
  #bytes = null

  constructor(module) {
    this.#module = module
    this.#start()
  }

  /**
   * Opens a note: its pages, each page's recognized lines (null when they cannot be read), the zoom steps. A note
   * that cannot be read fails `damaged`; when its header names a tablet model the reader does not know, the failure's
   * `check` says so in the shape of `check()` (#928).
   */
  open(bytes) {
    this.#bytes = bytes
    let pages
    try {
      pages = this.#json('open', bytes)
    } catch (error) {
      if (error.kind === 'damaged') error.check = this.#unreadableCheck()
      throw error
    }
    return { pages, words: this.#json('words').map(({ lines }) => lines ?? null), steps: this.#json('zoomSteps') }
  }

  /**
   * Whether the open note survives being written again unchanged (#891): `{ problem: null }`, else
   * `{ problem, part, page }`, `problem` being `unknownPart` (a part the reader does not know, named by
   * `part`), `unknownModel` (a tablet model it does not know, its code in `part`, null when the note names none,
   * #928) or `notKept`, and `page` counting from 1, null for the note itself.
   */
  check() {
    const { problem = null, part = null, page = null } = this.#json('check')
    return { problem, part, page }
  }

  /** Why the note `open` refused is more than damaged: `{ problem: 'unknownModel', part, page: null }`, else null. */
  #unreadableCheck() {
    const { problem = null, part = null, page = null } = this.#json('unreadableCheck')
    return problem === null ? null : { problem, part, page }
  }

  /**
   * Whether the shared writer may write the open note only as a copy, never over it (#923): a note of another
   * model than the Manta, the Nomad first. Its edits are never sent; Download a Copy holds them.
   */
  copyOnly() {
    return this.#json('copyOnly') === true
  }

  /**
   * Draws page `page`: its grey pixels. `greys` turns a PNG into `{ width, height, pixels }`. `part` is one of
   * PARTS: the whole page, its ink alone on white, or its template alone, for a selection that moves (#898).
   */
  async draw(page, greys, part = PARTS.whole) {
    if (!Object.values(PARTS).includes(part)) throw new ReaderError('damaged')
    const png = part === PARTS.ink ? new Uint8Array() : this.#bytesOf('template', undefined, page)
    const template = png.length > 0 ? await greys(png).catch(() => null) : null
    const pixels = this.#bytesOf('draw', template?.pixels, page, template?.width ?? 0, template?.height ?? 0,
      part === PARTS.paper ? 1 : 0, part === PARTS.ink ? 1 : 0)
    return { pixels, templateMissing: this.#calls.templateMissing() === 1 }
  }

  /**
   * The elements of page `page`, from 0, the last one on top (#898): `[{ number, frame, kind }]`, `number`
   * from 1 as `target` takes it, `frame` the box in page pixels a target names it by, and `kind` `stroke`,
   * `picture` or `textBox`.
   */
  elements(page) {
    return this.#json('elements', undefined, page)
  }

  /**
   * Why nothing on page `page` can be selected (#459): `{ page, cause, position, kind }`, `cause` the reader's name
   * of it (`unreadableRecord`, a record whose bytes do not hold together), `position` that record's place in the
   * page from 1 and `kind` its kind name, each null when unknown; null when the page's elements read.
   */
  unselectable(page) {
    return this.#json('unselectable', undefined, page)
  }

  /** Each page whose elements cannot be read, as `unselectable` answers, in order: for Check Note (#459). */
  unselectablePages() {
    return this.#json('unselectablePages')
  }

  /**
   * What a click selects, by the core's rules (#898): `{ page, x, y, tolerance, adding, selection }`, the
   * point and the tolerance in page pixels, `adding` with Shift, and `selection` `{ page, ids }` as this
   * answers it. Answers `{ selection, hit }`: the new selection, and the number of the element hit, or null.
   */
  click(asked) {
    return this.#json('click', encoded(asked))
  }

  /**
   * What a selection marquee selects, by the core's rules (#1010): `{ page, left, top, right, bottom, adding,
   * selection }`, the rectangle in page pixels in any direction, `adding` with Shift, and `selection` as `click`
   * takes it. Answers the new selection `{ page, ids }`: every element of the page that the rectangle touches.
   */
  rectangle(asked) {
    return this.#json('rectangle', encoded(asked))
  }

  /**
   * The outlines of the elements of page `page` numbered `numbers`, in that order (#898): `[{ number, frame,
   * points, area }]`, a stroke's path as `[x, y]` pairs in page pixels, for drawing them lifted while they move.
   */
  outlines(page, numbers) {
    return this.#json('outlines', encoded(numbers), page)
  }

  /** Select All on page `page`: the selection `{ page, ids }` of its every element. */
  selectAll(page) {
    return this.#json('selectAll', undefined, page)
  }

  /**
   * A drag of a selection (#898): `{ page, boxes, dx, dy, straight, snap }`, the boxes where the elements are now and the
   * offset in page pixels, `straight: true` for a drag with Shift (#1012): only the larger distance stays, and `snap`,
   * `{ ids, perPixel }`, for a drag that snaps to the other elements and the page (#336). Answers
   * `{ dx, dy, boxes, guides }`: the offset kept on the page, each new box, and each guide it snapped to,
   * `{ vertical, at, from, to }` in page pixels.
   */
  move(asked) {
    return this.#json('move', encoded(asked))
  }

  /**
   * Align and Distribute (#336): `{ boxes }`, the selected elements' boxes where they are now. Answers each of
   * `left`, `center`, `right`, `top`, `middle`, `bottom`, `horizontally` and `vertically` by the core's
   * `ElementArrange`: each element's `[dx, dy]` in the order of the boxes, or null when too few are selected.
   */
  arrange(asked) {
    return this.#json('arrange', encoded(asked))
  }

  /**
   * A drag of a handle of the selection frame (#1011): `{ page, ids, boxes, handle, x, y, keepRatio }`, the elements'
   * numbers and their boxes where they are now, the handle's name (`topLeft`, `top`, `topRight`, `right`,
   * `bottomRight`, `bottom`, `bottomLeft`, `left`), the pointer in page pixels, and `keepRatio` with Shift. Answers
   * `{ matrix, boxes, refusal }` by the core's `ElementTransform`: the map's six values, each new box, and why it
   * is not sent (`pictureWithoutFile`) or null; null when the frame would not fit on the page. A key or a menu entry
   * (#1018) asks `{ page, ids, boxes, step }` instead: `step` page pixels larger, smaller when less than zero, the
   * proportions and the top-left corner kept (the core's `ElementTransform.stepped`).
   */
  resize(asked) {
    return this.#json('resize', encoded(asked))
  }

  /**
   * One arrow key's step in page pixels (#996): `{ perPixel, shift }`, the page's pixels for each CSS pixel of the
   * view and whether Shift is held; the core's `ElementMove.nudge`.
   */
  step(asked) {
    return this.#json('step', encoded(asked))
  }

  /**
   * Where a picture of `width` by `height` pixels lands (#264, #881), by the core's one place rule: `{ seen, at,
   * width, height, widest }`, `seen` each page in view as `{ page, seen, area }` (the part seen in page pixels, and
   * how much of the view it fills), `at` the point `{ page, x, y }` it was dropped at, else null, and `widest` the
   * most pixels it may be wide, else null. Answers `{ page, box }`, or null when no page is seen.
   */
  place(asked) {
    return this.#json('place', encoded({ at: null, widest: null, ...asked }))
  }

  /**
   * What Cut and Copy put on the clipboard for a paste in Ink Pages (#327): the `numbers` of elements of `page`, as
   * `{ elements, held, text }`: the strokes, pictures and text boxes as `insertElements` takes them, in page pixels
   * where they are drawn now; `held` the kinds a paste cannot write yet (`shape`); `text` the recognized words inside.
   */
  clipping(page, numbers) {
    return this.#json('clipping', encoded(numbers), page)
  }

  /**
   * Where a clipping lands (#327), by the same place rule as a picture: `{ seen, at, elements }` as `place` takes
   * them, with the clipping's elements. Answers `{ page, elements }`, moved there with their layout kept, or null when
   * no page is seen or the clipping is larger than the page's safe area.
   */
  paste(asked) {
    return this.#json('paste', encoded({ at: null, ...asked }))
  }

  /**
   * Convert to Text (#342): `{ page, ids, text, keepInk }`, the selected elements' numbers, the corrected text or null
   * for the words the tablet recognized inside them, and whether the ink stays. Answers `{ text, recognized, element }`:
   * the text, whether the tablet recognized any word there, and the text box as `insertElements` takes it, at the font
   * size of the handwriting, in its place, or under it when the ink stays (the core's `TextConversion`).
   */
  convert(asked) {
    return this.#json('convert', encoded({ text: null, keepInk: false, ...asked }))
  }

  /**
   * Where a duplicate lands (#335): `{ page, elements, last }`, a clipping of page `page` and the `last` of the
   * duplicate made before, or null. Answers `{ page, elements, last }`, one step beside the original, or null when the
   * page has no room for it.
   */
  duplicate(asked) {
    return this.#json('duplicate', encoded(asked))
  }

  /** The ids of Insert's shapes and table (#351), in the order of the menu, the table last. */
  shapes() {
    return this.#json('shapes')
  }

  /**
   * Where a shape or a table lands (#351): `{ seen, at, id, rows, columns }`, `id` one of `shapes()`, `rows` and
   * `columns` for the table. Answers `{ page, elements }` as `paste` does, or null when no page is seen or it does
   * not fit the page.
   */
  shape(asked) {
    return this.#json('shape', encoded({ at: null, rows: null, columns: null, ...asked }))
  }

  /**
   * A picture coming in, `width` by `height` RGBA pixels, in the Manta's greys as the tablet will show it (#264):
   * the bytes of a grey PNG of the same size, by the core's `MantaGreys`. Needs no open note.
   */
  toned(rgba, width, height) {
    return this.#bytesOf('toned', rgba, width, height)
  }

  /** The places of `text`, in reading order: page, box in page pixels, written line. */
  find(text) {
    return this.#json('find', new TextEncoder().encode(text))
  }

  /**
   * The note's Headings (#331): `[{ page, level, box, words }]`, by page from 0, then from the top; `level` 1 to 4,
   * `box` in page pixels, and `words` the recognized words inside the box, null when there are none.
   */
  headings() {
    return this.#json('headings')
  }

  /** The grey pixels of the handwriting under Heading `index` of `headings`, as large as its box (#331). */
  headingPicture(index) {
    return this.#bytesOf('headingPicture', undefined, index)
  }

  /**
   * The note's five-star marks (#349): `[{ page, box, line, words }]`, by page from 0, then from the top; `box` the
   * mark's ink and `line` the band of the page its small picture shows, in page pixels, and `words` the recognized
   * words in that band, null when there are none.
   */
  stars() {
    return this.#json('stars')
  }

  /** The gray pixels of the band `line` of mark `index` of `stars`, the page's ink on white (#349). */
  starPicture(index) {
    return this.#bytesOf('starPicture', undefined, index)
  }

  /**
   * The PNG file of the picture numbered `number` (from 1) on page `page`, from 0, as this copy holds it (#995);
   * no bytes for an element that is no picture.
   */
  picture(page, number) {
    return this.#bytesOf('picture', undefined, page, number)
  }

  /**
   * What an edit on page `page`, from 0, and on the elements numbered `elements` from 1, is aimed at
   * (#892): `{ page, elements }`, the page's id and each element's box. Null when no one page or element
   * can be named so: a page with no id, an element not on it, two elements with one box.
   */
  target(page, elements) {
    return this.#json('target', encoded(elements), page)
  }

  /** Where `target` is on the open note now: `{ page, elements }`, or `{ missing }`, `page` or `element`. */
  aim(target) {
    return this.#json('aim', encoded(target))
  }

  /**
   * Whether the note `bytes`, read again after a tablet applied the move or resize of `target`, keeps every other
   * element of that page as the open note has it (#701): the number of the first one that moved or left, or null.
   */
  inkMoved(target, bytes) {
    const json = encoded(target)
    const input = new Uint8Array(json.length + bytes.length)
    input.set(json)
    input.set(bytes, json.length)
    return this.#json('inkMoved', input, json.length).moved ?? null
  }

  /**
   * Join with Another Note (#338): the note of `first`, its bytes, with every page of the note of `second` after
   * its own, as the core writes and proves it: `{ bytes, pages }`, `pages` the second note's page count, or
   * `{ refusal, pages }` when the pages cannot go there, one of
   * `pageSize`, `storage`, `samePages` and `unmeasured`. Needs no open note; a file that is not a note fails as
   * `open` does.
   */
  join(first, second) {
    const { refusal, pages } = this.#json('join', joinedBytes(first, second), first.length)
    return refusal ? { refusal, pages } : { bytes: this.#bytesOf('joined'), pages }
  }

  /**
   * The pages that differ between two copies of a note changed on both sides (#909), as the core's
   * `NoteDiff.differences` finds them by their ids: `[{ first, second, kinds }]`, each page's place in each copy from
   * 0, null in the copy that does not hold it, and its kinds of change, in order, of `onlyFirst`, `onlySecond`,
   * `moved`, `ink`, `text`, `marks`, `template`, `orientation` and `words`. Empty when they are alike. Needs no open
   * note; a file that is not a note fails as `open` does.
   */
  compare(first, second) {
    return this.#json('compare', joinedBytes(first, second), first.length)
  }

  /**
   * Add as New Page (#909): the note of `into`, its bytes, with page `page` (from 0) of the note of `source` at `at`
   * (from 0, up to its page count), a new page of a new id, as the core's `NoteWriter.copyPage` writes and proves it,
   * every page it held keeping its bytes: `{ bytes }`, or `{ refusal }`, one of those of `join`. Needs no open note.
   */
  takePage(into, source, page, at) {
    const { refusal } = this.#json('takePage', joinedBytes(into, source), into.length, page, at)
    return refusal ? { refusal } : { bytes: this.#bytesOf('taken') }
  }

  /**
   * Page `page` (from 0) of the open note turned between portrait and landscape (#341), as the core's
   * `NoteWriter.turnPage` writes and proves it: `{ bytes, hidden }`, or `{ refusal, hidden }` with nothing written,
   * `refusal` one of the core's `PageTurnRefusal` or `readOnly`. `hidden` are the numbers, from 1, of the page's
   * elements that the turn would take off the page (`HiddenContent`), which the core refuses as `hidesContent`.
   */
  turn(page) {
    const { refusal, hidden } = this.#json('turn', undefined, page)
    return refusal ? { refusal, hidden } : { bytes: this.#bytesOf('turned'), hidden }
  }

  /**
   * Why new pages like page `page` (from 0) of the open note cannot take a picture as their background (#340): `readOnly`
   * for a note the reader never writes, `unmeasured` for a landscape page or a note of another model, else null.
   */
  backgroundRefusal(page) {
    return this.#json('backgroundRefusal', undefined, page).refusal ?? null
  }

  /**
   * A picture of `width` by `height` RGBA pixels as the background of a new page of the open note (#340): the gray PNG
   * of the whole page, the picture fitted with its proportions, centered on white, in the Manta's 16 grays. It is the
   * preview, and what `addBackgrounds` takes back.
   */
  fitBackground(rgba, width, height) {
    return this.#bytesOf('fitBackground', rgba, width, height)
  }

  /**
   * The open note with one new page for each PNG of `pngs`, as `fitBackground` gave them, at `at` (from 0, up to the
   * page count), each like page `like`, its template named after `name`, the picked file's name (#340), as the core's
   * `NoteWriter.addPages` writes and proves it: `{ bytes }`, or `{ refusal }`, as `backgroundRefusal` names it, with
   * nothing written. The open note stays.
   */
  addBackgrounds({ at, like, name }, pngs) {
    const json = encoded({ at, like, name, sizes: pngs.map(({ length }) => length) })
    const input = new Uint8Array(json.length + pngs.reduce((sum, { length }) => sum + length, 0))
    input.set(json)
    let start = json.length
    for (const png of pngs) {
      input.set(png, start)
      start += png.length
    }
    const { refusal } = this.#json('addBackgrounds', input, json.length)
    return refusal ? { refusal } : { bytes: this.#bytesOf('backgroundsAdded') }
  }

  /**
   * Where each element of `target` is after `edits`, the edits still on their way that a command reads
   * (`editsAhead` of `queue.js`), in order (#893): its box, or null once one deleted it. Needs no open note.
   */
  placed(target, edits) {
    return this.#json('placed', encoded({ target, edits }))
  }

  /**
   * A copy of the open note with `edits` written in (#887), the edits still on their way as `editsToCopy` of
   * `queue.js` gives them, in order: `{ bytes, refused }`, `refused` naming each edit the copy does not hold as
   * `{ edit, page, kind }`, its place in `edits`, its page from 0 or null, and why. The reader reads the copy
   * back and checks it first; one that fails is a failure, never bytes.
   */
  copy(edits) {
    const bytes = this.#bytesOf('copy', encoded(edits))
    return { bytes, refused: this.#json('unwritten') }
  }

  /**
   * The whole open note with a waiting edit made on it by the shared writer (#878): `change`, the tablet
   * helper's request, on the elements of `target`. No bytes when the writer cannot make that edit.
   */
  written(target, change) {
    return this.#bytesOf('written', encoded({ target, change }))
  }

  /**
   * Sets the edits ahead that `draw` draws from now on (#314), the edits still on their way as `editsAhead` of
   * `queue.js` gives them, in order: the note with them written in by the writer of `copy`, so a page shows an
   * edit as a copy holds it. Resolves `{ pages, unwritten }`: the pages to draw again, from 0, and the edits the
   * page cannot show yet, as `copy` names them.
   */
  ahead(edits) {
    return this.#json('ahead', encoded(edits))
  }

  /**
   * One step of a note's history of edits (#314), the core's `EditHistory`: `{ state, action, key, first }` in,
   * `{ state, key, undo, redo }` out. `action` is `record`, `undo`, `redo`, `refused` or `look`; `state` is what
   * the call gave last, or null. Needs no open note.
   */
  history(step) {
    return this.#json('history', encoded({ state: null, key: null, first: false, ...step }))
  }

  /**
   * What an Undo or a Redo does to its target (#314), the core's `UndoChoice`: `target` one of `waiting`,
   * `dropped`, `onItsWay`, `applied` or `missed`, and `effect` that of the edit it takes back.
   * Resolves `{ choice }`, `drop`, `again`, `reverse` with `effect`, `backup` or `nothing`. Needs no open note.
   */
  undoChoice(target, effect) {
    return this.#json('undoChoice', encoded({ target, effect: effect ?? null }))
  }

  /**
   * The stops of the keyboard on page `page`, from 0, in reading order (#916): `[{ ids, kind, box, words }]`, the
   * elements' numbers as `elements` gives them, `kind` `handwriting` (one stop for each written line), `picture` or
   * `textBox`, the box where the page draws them, and the recognized words, null when there are none.
   */
  stops(page) {
    return this.#json('stops', undefined, page)
  }

  /**
   * What an export needs beside the pixels (#901, #941): `{ dotsPerInch, words, unread }`, the pages' dots per inch,
   * each page's recognized words as `{ text, box }` in reading order, and the pages, from 0, whose words were not
   * read, which a page with no handwriting never is.
   */
  exportFacts() {
    return this.#json('exportFacts')
  }

  /**
   * The page list's selection after one press (#920), the core's `PageListSelection`: `selection` is
   * `{ pageCount, pages, anchor }` as this call gave it last, `pick` one of `only`, `range` (Shift), `toggle` (the
   * platform's key) or `all`, and `page` from 0, null for `all`. Resolves the new selection. Needs no open note.
   */
  pagePick(selection, pick, page) {
    return this.#json('pagePick', encoded({ selection, pick, page: page ?? null }))
  }

  /** The next zoom step above or below the magnification `shown`; the same one at the end. */
  zoom(shown, larger) {
    return this.#calls.zoom(shown, larger ? 1 : 0)
  }

  #json(name, input, ...numbers) {
    return JSON.parse(new TextDecoder().decode(this.#bytesOf(name, input, ...numbers)))
  }

  /** Calls `name` with `input` in the reader's memory, and copies its answer out. */
  #bytesOf(name, input, ...numbers) {
    let length
    try {
      if (input) {
        const start = this.#calls.reserve(input.length)
        new Uint8Array(this.#calls.memory.buffer, start, input.length).set(input)
      }
      length = this.#calls[name](...numbers)
    } catch (error) {
      this.#recover(error)
    }
    const failed = length < 0
    const answer = new Uint8Array(this.#calls.memory.buffer, this.#calls.resultStart(), failed ? this.#calls.resultCount() : length)
    if (failed) throw new ReaderError(new TextDecoder().decode(answer))
    return answer.slice()
  }

  /** A stopped reader answers nothing more: a new one opens the note again, so the other pages still show. */
  #recover(error) {
    if (!(error instanceof WebAssembly.RuntimeError)) throw error
    this.#start()
    const bytes = this.#bytes
    this.#bytes = null
    if (bytes) {
      this.#bytesOf('open', bytes)
      this.#bytes = bytes
    }
    throw new ReaderError('stopped')
  }

  #start() {
    const instance = new WebAssembly.Instance(this.#module, imports(this.#module, () => this.#calls.memory))
    this.#calls = instance.exports
    this.#calls._initialize()
  }
}

const encoded = (value) => new TextEncoder().encode(JSON.stringify(value))

/** The bytes of two notes one after the other, as the reader's calls on two notes take them. */
function joinedBytes(first, second) {
  const input = new Uint8Array(first.length + second.length)
  input.set(first)
  input.set(second, first.length)
  return input
}

/** The greys of RGBA pixels, on white where they are transparent. */
export function greysOf(rgba) {
  const greys = new Uint8Array(rgba.length / RGBA)
  for (let at = 0; at < greys.length; at += 1) {
    const [red, green, blue] = [rgba[at * RGBA], rgba[at * RGBA + 1], rgba[at * RGBA + 2]]
    greys[at] = Math.round(LUMA[0] * red + LUMA[1] * green + LUMA[2] * blue)
  }
  return greys
}

/** The system calls the Swift runtime makes: a clock and random numbers, with no file, name or network. */
function imports(module, memory) {
  const view = () => new DataView(memory().buffer)
  const none = (count, size) => {
    view().setUint32(count, 0, true)
    view().setUint32(size, 0, true)
    return 0
  }
  const given = {
    args_get: () => 0,
    args_sizes_get: none,
    environ_get: () => 0,
    environ_sizes_get: none,
    clock_time_get: (_clock, _precision, time) => {
      view().setBigUint64(time, BigInt(Date.now()) * NANOSECONDS, true)
      return 0
    },
    random_get: (start, length) => {
      crypto.getRandomValues(new Uint8Array(memory().buffer, start, length))
      return 0
    },
    // What the runtime writes before it stops, thrown away: it may name a note's content.
    fd_write: (_file, parts, count, written) => {
      let length = 0
      for (let part = 0; part < count; part += 1) length += view().getUint32(parts + part * LONG + WORD, true)
      view().setUint32(written, length, true)
      return 0
    },
    proc_exit: (code) => {
      throw new WebAssembly.RuntimeError(`the reader ended with ${code}`)
    },
  }
  const all = {}
  for (const { module: from, name } of WebAssembly.Module.imports(module)) {
    all[from] ??= {}
    all[from][name] = given[name] ?? (() => NOT_SUPPORTED)
  }
  return all
}

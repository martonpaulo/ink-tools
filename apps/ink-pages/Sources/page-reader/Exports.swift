// What extension/reader.js calls (#970). Bytes go in through `reserve`; each answer stays in the result
// buffer until the next call. A call gives how many bytes it answered, or -1 with a failure's name there.
// WebAssembly has one thread here, so the state needs no lock.
import InkPagesKit
import NoteFormat

private nonisolated(unsafe) var input = UnsafeMutableRawBufferPointer(start: nil, count: 0)
private nonisolated(unsafe) var result = UnsafeMutableRawBufferPointer(start: nil, count: 0)
private nonisolated(unsafe) var note: OpenNote?
/// Why the last note `open` refused is more than damaged (#928); nil after a note that opened.
private nonisolated(unsafe) var unreadable: NoteProblem?

/// The input's bytes, taken once: a note of many megabytes is not kept twice.
func takeInput() -> [UInt8] {
    defer { replace(&input, count: 0) }
    return [UInt8](input)
}

private func replace(_ buffer: inout UnsafeMutableRawBufferPointer, count: Int) {
    buffer.deallocate()
    buffer = .allocate(byteCount: count, alignment: 1)
}

private func write(_ bytes: [UInt8]) {
    replace(&result, count: bytes.count)
    result.copyBytes(from: bytes)
}

func answer(_ call: () throws -> [UInt8]) -> Int32 {
    do {
        let bytes = try call()
        write(bytes)
        return Int32(bytes.count)
    } catch {
        write([UInt8](PageFailure(error).rawValue.utf8))
        return -1
    }
}

private func opened() throws -> OpenNote {
    guard let note else { throw PageFailure.damaged }
    return note
}

/// Room for `count` bytes the page writes before `open`, `find` or `useTemplate`.
@_expose(wasm, "reserve")
@_cdecl("page_reader_reserve")
func reserve(count: Int32) -> UnsafeMutableRawPointer? {
    replace(&input, count: Int(max(count, 0)))
    return input.baseAddress
}

@_expose(wasm, "resultStart")
@_cdecl("page_reader_result_start")
func resultStart() -> UnsafeRawPointer? { UnsafeRawPointer(result.baseAddress) }

@_expose(wasm, "resultCount")
@_cdecl("page_reader_result_count")
func resultCount() -> Int32 { Int32(result.count) }

/// Opens the note in the input: its pages, as JSON.
@_expose(wasm, "open")
@_cdecl("page_reader_open")
func open() -> Int32 {
    answer {
        let bytes = takeInput()
        unreadable = nil
        do {
            let opened = try OpenNote(bytes: bytes)
            note = opened
            return try json(opened.pages)
        } catch {
            if PageFailure(error) == .damaged { unreadable = NoteCheck.unknownModel(inUnreadable: bytes) }
            throw error
        }
    }
}

/// Why the last note `open` refused as damaged is more than damaged, as JSON in the shape of `check`: a tablet
/// model the reader does not know, named by its code (#928); `problem` null when there is no such reason.
@_expose(wasm, "unreadableCheck")
@_cdecl("page_reader_unreadable_check")
func unreadableCheck() -> Int32 { answer { try json(OpenNote.Check(unreadable)) } }

/// The lines of recognized words of each page, as JSON.
@_expose(wasm, "words")
@_cdecl("page_reader_words")
func words() -> Int32 { answer { try json(opened().lines) } }

/// What an export needs beside the pixels, as JSON: `{"dotsPerInch", "words", "unread"}` (#901, #941).
@_expose(wasm, "exportFacts")
@_cdecl("page_reader_export_facts")
func exportFacts() -> Int32 { answer { try json(opened().exportFacts) } }

/// The stops of the keyboard on a page in reading order, as JSON: `[{"ids", "kind", "box", "words"}]` (#916).
@_expose(wasm, "stops")
@_cdecl("page_reader_stops")
func stops(page: Int32) -> Int32 { answer { try json(opened().stops(page: Int(page))) } }

/// Whether the note survives being written again, as JSON: the part and the page that keep it read-only (#891).
@_expose(wasm, "check")
@_cdecl("page_reader_check")
func check() -> Int32 { answer { try json(opened().check) } }

/// The PNG of a page's custom template; none when the page has no such template.
@_expose(wasm, "template")
@_cdecl("page_reader_template")
func template(page: Int32) -> Int32 { answer { try opened().template(page: Int(page)) } }

/// Draws a page: its grey pixels. The input holds the template's grey pixels, `width` by `height`; both are
/// 0 for a page that has none, or one whose picture the browser could not read. `withoutInk` 1 draws its
/// template alone, `withoutPaper` 1 its ink alone on white, for a selection that moves (#898); a call that
/// gives neither draws the whole page.
@_expose(wasm, "draw")
@_cdecl("page_reader_draw")
func draw(page: Int32, width: Int32, height: Int32, withoutInk: Int32, withoutPaper: Int32) -> Int32 {
    answer {
        let template = (grey: takeInput(), width: Int(width), height: Int(height))
        guard
            let pixels = try note?.draw(
                page: Int(page), template: template, ink: withoutInk != 1, paper: withoutPaper != 1)
        else { throw PageFailure.damaged }
        return pixels
    }
}

/// The elements of page `page`, from 0, as JSON: each `{"number", "frame", "kind"}`, the last on top (#898).
@_expose(wasm, "elements")
@_cdecl("page_reader_elements")
func elements(page: Int32) -> Int32 { answer { try json(opened().elements(page: Int(page))) } }

/// The note's Headings, as JSON: each `{"page", "level", "box", "words"}`, by page, then from the top (#331).
@_expose(wasm, "headings")
@_cdecl("page_reader_headings")
func headings() -> Int32 { answer { try json(opened().headings()) } }

/// The grey pixels of the handwriting under Heading `index` of `headings`, as large as its box (#331).
@_expose(wasm, "headingPicture")
@_cdecl("page_reader_heading_picture")
func headingPicture(index: Int32) -> Int32 { answer { try opened().headingPicture(Int(index)) } }

/// The note's five-star marks, as JSON: each `{"page", "box", "line", "words"}`, by page, then from the top (#349).
@_expose(wasm, "stars")
@_cdecl("page_reader_stars")
func stars() -> Int32 { answer { try json(opened().stars()) } }

/// The gray pixels of the band of the page that mark `index` of `stars` marks, as large as its `line` (#349).
@_expose(wasm, "starPicture")
@_cdecl("page_reader_star_picture")
func starPicture(index: Int32) -> Int32 { answer { try opened().starPicture(Int(index)) } }

/// Why nothing on page `page`, from 0, can be selected, as JSON: `{"page", "cause", "position", "kind"}`, or
/// null when its elements read (#459).
@_expose(wasm, "unselectable")
@_cdecl("page_reader_unselectable")
func unselectable(page: Int32) -> Int32 { answer { try json(opened().unselectable(page: Int(page))) } }

/// Each page whose elements cannot be read, as a JSON list of what `unselectable` answers (#459).
@_expose(wasm, "unselectablePages")
@_cdecl("page_reader_unselectable_pages")
func unselectablePages() -> Int32 { answer { try json(opened().unselectablePages()) } }

/// The PNG file of the picture numbered `number` (from 1) on page `page`, from 0, or no bytes for any other
/// element (#995).
@_expose(wasm, "picture")
@_cdecl("page_reader_picture")
func picture(page: Int32, number: Int32) -> Int32 {
    answer { try opened().picture(page: Int(page), number: Int(number)) }
}

/// What a click selects (#898): the input is JSON, `{"page", "x", "y", "tolerance", "adding", "selection"}`,
/// the selection `{"page", "ids"}`; the answer `{"selection", "hit"}`.
@_expose(wasm, "click")
@_cdecl("page_reader_click")
func click() -> Int32 { answer { try json(opened().click(decoded(takeInput()))) } }

/// What a selection marquee selects (#1010): the input is JSON, `{"page", "left", "top", "right", "bottom", "adding",
/// "selection"}`, the selection `{"page", "ids"}`; the answer the new selection `{"page", "ids"}`.
@_expose(wasm, "rectangle")
@_cdecl("page_reader_rectangle")
func rectangle() -> Int32 { answer { try json(opened().rectangle(decoded(takeInput()))) } }

/// The outlines of the elements of page `page`, from 0, whose numbers are the input's JSON list, as JSON:
/// each `{"number", "frame", "points", "area"}`, for drawing them lifted while they move (#898).
@_expose(wasm, "outlines")
@_cdecl("page_reader_outlines")
func outlines(page: Int32) -> Int32 {
    answer { try json(opened().outlines(page: Int(page), numbers: decoded(takeInput()))) }
}

/// Select All on page `page`, from 0, as JSON: the selection `{"page", "ids"}` (#898).
@_expose(wasm, "selectAll")
@_cdecl("page_reader_select_all")
func selectAll(page: Int32) -> Int32 { answer { try json(opened().selectAll(page: Int(page))) } }

/// A drag of a selection (#898): the input is JSON, `{"page", "boxes", "dx", "dy", "straight", "snap"}`, the boxes
/// where the elements are now, and `snap`, `{"ids", "perPixel"}`, for a drag that snaps (#336); the answer
/// `{"dx", "dy", "boxes", "guides"}`, kept on the page, with each element's new box and each guide it snapped to.
@_expose(wasm, "move")
@_cdecl("page_reader_move")
func move() -> Int32 { answer { try json(opened().move(decoded(takeInput()))) } }

/// Align and Distribute (#336): the input is JSON, `{"boxes"}`, the selected elements' boxes where they are now; the
/// answer each alignment and distribution by name (`left`, `center`, `right`, `top`, `middle`, `bottom`,
/// `horizontally`, `vertically`), each element's `[dx, dy]` in the order of the boxes, or null for too few elements.
@_expose(wasm, "arrange")
@_cdecl("page_reader_arrange")
func arrange() -> Int32 { answer { try json(opened().arrange(decoded(takeInput()))) } }

/// A drag of a handle of the selection frame (#1011): the input is JSON, `{"page", "ids", "boxes", "handle", "x", "y",
/// "keepRatio"}`, the boxes where the elements are now, or `{"page", "ids", "boxes", "step"}` for a step by a key or a
/// menu entry (#1018), its page pixels less than zero to shrink; the answer `{"matrix", "boxes", "refusal"}` from the core's
/// `ElementTransform`, kept on the page, or `null` when the frame would not fit on it.
@_expose(wasm, "resize")
@_cdecl("page_reader_resize")
func resize() -> Int32 {
    answer {
        let resized: OpenNote.Resized? = try opened().resize(decoded(takeInput()))
        return try json(resized)
    }
}

/// One arrow-key step of a selection (#996): the input is JSON, `{"perPixel", "shift"}`; the answer the step in
/// page pixels, as JSON, from the core's `ElementMove.nudge`.
@_expose(wasm, "step")
@_cdecl("page_reader_step")
func step() -> Int32 { answer { try json(opened().step(decoded(takeInput()))) } }

/// Where a picture lands (#264, #881): the input is JSON, `{"seen", "at", "width", "height", "widest"}`, `seen`
/// each page seen `{"page", "seen", "area"}`, `at` a dropped point `{"page", "x", "y"}` or null; the answer
/// `{"page", "box"}`, or `null` when no page is seen.
@_expose(wasm, "place")
@_cdecl("page_reader_place")
func place() -> Int32 {
    answer {
        let placed: OpenNote.Placed? = try opened().place(decoded(takeInput()))
        return try json(placed)
    }
}

/// What Cut and Copy put on the clipboard for Ink Pages' own paste (#327): the input is the JSON list of the numbers
/// of elements of page `page`, from 0; the answer `{"elements", "held", "text"}`, the strokes then the pictures as
/// `insertElements` takes them, the kinds a paste cannot write yet, and the recognized words inside the selection.
@_expose(wasm, "clipping")
@_cdecl("page_reader_clipping")
func clipping(page: Int32) -> Int32 {
    answer { try json(opened().clipping(page: Int(page), numbers: decoded(takeInput()))) }
}

/// Convert to Text (#342): the input is JSON, `{"page", "ids", "text", "keepInk"}`, the selected elements' numbers on
/// page `page`, from 0, the corrected text or null for the recognized words, and whether the ink stays; the answer
/// `{"text", "recognized", "element"}`, the text box as `insertElements` takes it.
@_expose(wasm, "convert")
@_cdecl("page_reader_convert")
func convert() -> Int32 { answer { try json(opened().convert(decoded(takeInput()))) } }

/// Where a clipping lands (#327): the input is JSON, `{"seen", "at", "elements"}`, as `place` takes them, with the
/// clipping's elements; the answer `{"page", "elements"}`, moved there, or `null` when no page is seen or the clipping
/// is larger than the page's safe area.
@_expose(wasm, "paste")
@_cdecl("page_reader_paste")
func paste() -> Int32 {
    answer {
        let pasted: OpenNote.Pasted? = try opened().paste(decoded(takeInput()))
        return try json(pasted)
    }
}

/// Where a duplicate lands (#335): the input is JSON, `{"page", "elements", "last"}`, a clipping of that page and the
/// `last` of the duplicate before or `null`; the answer `{"page", "elements", "last"}`, or `null` when there is no room.
@_expose(wasm, "duplicate")
@_cdecl("page_reader_duplicate")
func duplicate() -> Int32 {
    answer {
        let copy: OpenNote.Duplicated? = try opened().duplicate(decoded(takeInput()))
        return try json(copy)
    }
}

/// The ids of Insert's shapes and table (#351), in the order the menu lists them, as JSON; needs no open note.
@_expose(wasm, "shapes")
@_cdecl("page_reader_shapes")
func shapes() -> Int32 { answer { try json(InsertShapes.ids) } }

/// Where a shape or a table lands (#351): the input is JSON, `{"seen", "at", "id", "rows", "columns"}`; the answer
/// `{"page", "elements"}` as `paste` gives it, or `null` when no page is seen or it does not fit the page.
@_expose(wasm, "shape")
@_cdecl("page_reader_shape")
func shape() -> Int32 {
    answer {
        let placed: OpenNote.Pasted? = try opened().shape(decoded(takeInput()))
        return try json(placed)
    }
}

/// A picture coming in, in the Manta's greys (#264): the input is its RGBA pixels, `width` by `height`; the answer a
/// grey PNG of the same size. Needs no open note.
@_expose(wasm, "toned")
@_cdecl("page_reader_toned")
func toned(width: Int32, height: Int32) -> Int32 {
    answer { try toned(takeInput(), width: Int(width), height: Int(height)) }
}

/// Whether the shared writer may write the open note only as a copy, as JSON (#923).
@_expose(wasm, "copyOnly")
@_cdecl("page_reader_copy_only")
func copyOnly() -> Int32 { answer { try json(opened().copyOnly) } }

/// 1 when the page `draw` gave last is without its template.
@_expose(wasm, "templateMissing")
@_cdecl("page_reader_template_missing")
func templateMissing() -> Int32 { note?.templateMissing == true ? 1 : 0 }

/// Finds the text in the input: the places in reading order, as JSON.
@_expose(wasm, "find")
@_cdecl("page_reader_find")
func find() -> Int32 {
    answer {
        guard let text = String(bytes: takeInput(), encoding: .utf8) else { throw PageFailure.damaged }
        return try json(opened().find(text))
    }
}

/// The target of the page `page`, from 0, and of the elements whose numbers are the input's JSON list, as
/// JSON: `{"page", "elements"}`, or `null` when no one page or element can be named (#892).
@_expose(wasm, "target")
@_cdecl("page_reader_target")
func target(page: Int32) -> Int32 {
    answer {
        try json(opened().target(page: Int(page), elements: decoded(takeInput())))
    }
}

/// Where the target in the input, as `target` gives it, is on the open note now, as JSON:
/// `{"page", "elements"}`, or `{"missing"}` with `page` or `element` (#892).
@_expose(wasm, "aim")
@_cdecl("page_reader_aim")
func aim() -> Int32 {
    answer {
        try json(opened().aim(decoded(takeInput())))
    }
}

/// Whether a tablet that applied a move or a resize kept the rest of its page (#701): the input is the target's
/// JSON, `length` bytes, then the bytes of the note read again; the answer `{"moved"}`, the number of the first
/// element of the open note that moved or left, or no key when none did.
@_expose(wasm, "inkMoved")
@_cdecl("page_reader_ink_moved")
func inkMoved(length: Int32) -> Int32 {
    answer {
        let bytes = takeInput()
        let split = Int(length)
        guard split >= 0, split <= bytes.count else { throw PageFailure.damaged }
        return try json(opened().inkMoved(decoded(Array(bytes[..<split])), in: Array(bytes[split...])))
    }
}

/// Where each element of a target is after the edits still on their way (#893): the input is JSON,
/// `{"target", "edits"}`, each edit `{"target", "effect"}`; the answer each element's box, or `null` once one
/// deleted it. Needs no open note.
@_expose(wasm, "placed")
@_cdecl("page_reader_placed")
func placed() -> Int32 {
    answer { try placing(takeInput()) }
}

/// The open note's bytes with the edits waiting written in (#887): the input is the JSON list of the edits,
/// each `{"target", "effect"}`, either one null, in order. The copy is read back and checked first; `unwritten`
/// then names the edits it does not hold.
@_expose(wasm, "copy")
@_cdecl("page_reader_copy")
func copy() -> Int32 {
    answer {
        let edits: [OpenNote.CopiedEdit] = try decoded(takeInput())
        guard var opened = note else { throw PageFailure.damaged }
        let bytes = try opened.copy(edits)
        note = opened
        return bytes
    }
}

/// Sets the edits ahead that `draw` draws (#314): the input is the JSON list `copy` takes. The answer is JSON,
/// `{"pages", "unwritten"}`: the pages to draw again, from 0, and the edits the page cannot show yet, as
/// `unwritten` names them.
@_expose(wasm, "ahead")
@_cdecl("page_reader_ahead")
func ahead() -> Int32 {
    answer {
        let edits: [OpenNote.CopiedEdit] = try decoded(takeInput())
        guard var opened = note else { throw PageFailure.damaged }
        let drawn = try opened.ahead(edits)
        note = opened
        return try json(drawn)
    }
}

/// One step of a note's history of edits, as JSON (#314); needs no open note.
@_expose(wasm, "history")
@_cdecl("page_reader_history")
func history() -> Int32 { answer { try historyStep(takeInput()) } }

/// What an Undo or a Redo does to its target, as JSON (#314); needs no open note.
@_expose(wasm, "undoChoice")
@_cdecl("page_reader_undo_choice")
func undoChoice() -> Int32 { answer { try undoStep(takeInput()) } }

/// The edits the copy `copy` gave last does not hold, as JSON: each `{"edit", "page", "kind"}`.
@_expose(wasm, "unwritten")
@_cdecl("page_reader_unwritten")
func unwritten() -> Int32 { answer { try json(opened().unwritten) } }

/// The open note with a waiting edit made on it by the shared writer (#878): the input is JSON,
/// `{"target", "change"}`; the answer the whole note's bytes, or none when the writer cannot make the edit.
@_expose(wasm, "written")
@_cdecl("page_reader_written")
func written() -> Int32 {
    answer { try writing(takeInput(), on: opened()) }
}

/// The page list's selection after a press (#920): the input is JSON, `{"selection", "pick", "page"}`, `selection`
/// `{"pageCount", "pages", "anchor"}` as the call gave it last, `pick` one of `PagePick` and `page` from 0 or null;
/// the answer the new selection, the same shape. Needs no open note.
@_expose(wasm, "pagePick")
@_cdecl("page_reader_page_pick")
func pagePick() -> Int32 { answer { try pickingPages(takeInput()) } }

/// The next zoom step above (`larger` 1) or below the magnification shown; the same one at the end.
@_expose(wasm, "zoom")
@_cdecl("page_reader_zoom")
func zoom(shown: Double, larger: Int32) -> Double { nextZoom(from: shown, larger: larger == 1) }

/// The zoom steps, as JSON.
@_expose(wasm, "zoomSteps")
@_cdecl("page_reader_zoom_steps")
func zoomSteps() -> Int32 { answer { try json(PageSteps.all) } }

/// The note that `join` made last, until `joined` takes it (#338).
private nonisolated(unsafe) var joinedNote: [UInt8] = []

/// What `join` answers: why the second note's pages cannot go into the first, a `PageTransferRefusal`, or null, and
/// how many pages the second note has.
struct JoinAnswer: Encodable {
    @OrNull var refusal: String?
    let pages: Int
}

/// Join with Another Note (#338): the input is the bytes of a note, `length` of them, then those of another. The
/// answer is JSON, `{"refusal", "pages"}`, `pages` the second note's page count, and `refusal` null when the first note with every page of the second after its own pages, as
/// `NoteWriter.copyPages` writes and proves it, waits for `joined`. Needs no open note.
@_expose(wasm, "join")
@_cdecl("page_reader_join")
func join(length: Int32) -> Int32 {
    answer {
        joinedNote = []
        let bytes = takeInput()
        let split = Int(length)
        guard split >= 0, split <= bytes.count else { throw PageFailure.damaged }
        let first = try NoteFile(bytes: Array(bytes[..<split]))
        let second = try NoteFile(bytes: Array(bytes[split...]))
        let pages = Array(second.pages.indices)
        if let refusal = NoteWriter.transferRefusal(from: second, pages: pages, into: first) {
            return try json(JoinAnswer(refusal: refusal.rawValue, pages: pages.count))
        }
        joinedNote = try NoteWriter.copyPages(second, pages: pages, into: first, at: first.pages.count)
        return try json(JoinAnswer(refusal: nil, pages: pages.count))
    }
}

/// The bytes of the note `join` made last, once; none after.
@_expose(wasm, "joined")
@_cdecl("page_reader_joined")
func joined() -> Int32 {
    answer {
        defer { joinedNote = [] }
        return joinedNote
    }
}

/// The note that `turn` made last, until `turned` takes it (#341).
private nonisolated(unsafe) var turnedNote: [UInt8] = []

/// Turn page `page` (from 0) of the open note between portrait and landscape (#341): the answer is JSON,
/// `{"refusal", "hidden"}`, `hidden` the ids of the elements the turn would take off the page, and `refusal` null when
/// the note with the page turned, as `NoteWriter.turnPage` writes and proves it, waits for `turned`.
@_expose(wasm, "turn")
@_cdecl("page_reader_turn")
func turn(page: Int32) -> Int32 {
    answer {
        turnedNote = []
        let (turn, bytes) = try opened().turn(page: Int(page))
        turnedNote = bytes ?? []
        return try json(turn)
    }
}

/// The bytes of the note `turn` made last, once; none after.
@_expose(wasm, "turned")
@_cdecl("page_reader_turned")
func turned() -> Int32 {
    answer {
        defer { turnedNote = [] }
        return turnedNote
    }
}

/// The handles of the shape numbered `number` (from 1) on page `page`, from 0, as JSON (#352): `{"kind", "handles"}`,
/// each handle `[x, y]` in page pixels, or `null` for an element that is no shape or a shape that moves whole.
@_expose(wasm, "handles")
@_cdecl("page_reader_handles")
func handles(page: Int32, number: Int32) -> Int32 {
    answer {
        let shape: OpenNote.Handles? = try opened().handles(page: Int(page), number: Int(number))
        return try json(shape)
    }
}

/// A drag of a handle of a shape (#352): the input is JSON, `{"page", "number", "handle", "x", "y", "constrained"}`;
/// the answer `{"shape", "points", "box", "element", "refusal"}`, the new shape's `{"kind", "handles"}`, its outline
/// for the page to draw, its box, and the `geometry` element to insert after a `deleteElements` of the shape, or
/// `null` when the handle is not one or the shape would not fit on the page.
@_expose(wasm, "reshape")
@_cdecl("page_reader_reshape")
func reshape() -> Int32 {
    answer {
        let reshaped: OpenNote.Reshaped? = try opened().reshape(decoded(takeInput()))
        return try json(reshaped)
    }
}

/// Whether a tablet that applied a reshape holds it (#352): the input is JSON, `{"target", "shape"}`, `length` bytes,
/// the shape's target and the `shape` `reshape` answered, then the bytes of the note read again; the answer
/// `{"moved", "reshaped"}`, as `inkMoved` answers `moved`, and whether the new shape replaced the old one.
@_expose(wasm, "reshaped")
@_cdecl("page_reader_reshaped")
func reshaped(length: Int32) -> Int32 {
    answer {
        let bytes = takeInput()
        let split = Int(length)
        guard split >= 0, split <= bytes.count else { throw PageFailure.damaged }
        return try json(opened().reshaped(decoded(Array(bytes[..<split])), in: Array(bytes[split...])))
    }
}

/// Why new pages like page `page` (from 0) of the open note cannot take a picture as their background (#340), as
/// JSON: `{"refusal"}`, `readOnly` or `unmeasured` (a landscape page, or a note of another model than the Manta), or
/// null when they can.
@_expose(wasm, "backgroundRefusal")
@_cdecl("page_reader_background_refusal")
func backgroundRefusal(page: Int32) -> Int32 {
    answer { try json(opened().backgroundRefusal(like: Int(page))) }
}

/// A picture as the background of a new page of the open note (#340): the input is its RGBA pixels, `width` by
/// `height`, as the browser decoded them; the answer the gray PNG of the whole page, the note's page size, the
/// picture fitted to it with its proportions, centered on white, in the Manta's 16 grays. It is the preview, and
/// what `addBackgrounds` takes back.
@_expose(wasm, "fitBackground")
@_cdecl("page_reader_fit_background")
func fitBackground(width: Int32, height: Int32) -> Int32 {
    answer { try opened().fitBackground(takeInput(), width: Int(width), height: Int(height)) }
}

/// The note that `addBackgrounds` made last, until `backgroundsAdded` takes it (#340).
private nonisolated(unsafe) var backgroundNote: [UInt8] = []

/// Page with Background (#340): the input is JSON, `{"at", "like", "name", "sizes"}`, `length` bytes, then the PNGs
/// `fitBackground` gave, one after another, `sizes` their byte counts in page order; `at` is where the new pages go
/// (from 0, up to the page count), `like` the page (from 0) whose layers they copy, and `name` the picked file's name,
/// which becomes the template's. The answer is JSON, `{"refusal"}` as `backgroundRefusal` gives it; with `refusal`
/// null the open note with one new page for each PNG, as `NoteWriter.addPages` writes and proves it, waits for
/// `backgroundsAdded`.
@_expose(wasm, "addBackgrounds")
@_cdecl("page_reader_add_backgrounds")
func addBackgrounds(length: Int32) -> Int32 {
    answer {
        backgroundNote = []
        let bytes = takeInput()
        let split = Int(length)
        guard split >= 0, split <= bytes.count else { throw PageFailure.damaged }
        let (refusal, note) = try opened().addBackgrounds(
            decoded(Array(bytes[..<split])), pictures: Array(bytes[split...]))
        backgroundNote = note ?? []
        return try json(refusal)
    }
}

/// The bytes of the note `addBackgrounds` made last, once; none after.
@_expose(wasm, "backgroundsAdded")
@_cdecl("page_reader_backgrounds_added")
func backgroundsAdded() -> Int32 {
    answer {
        defer { backgroundNote = [] }
        return backgroundNote
    }
}

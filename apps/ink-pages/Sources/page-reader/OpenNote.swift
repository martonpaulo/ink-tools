import InkPagesKit
import NoteFormat
import PortableFoundation

/// Why a call failed, for the page to say in its own words.
enum PageFailure: String, Error {
    /// Not a note, or one of a version the reader does not know.
    case unsupported
    /// A note, or a part of it, that cannot be read.
    case damaged
    /// The page needs a drawing this system lacks. Typed text never does: the page's pixels hold it (#976).
    case noDrawing

    init(_ error: any Error) {
        switch error {
        case let failure as PageFailure: self = failure
        case NoteFormatError.unsupportedVersion: self = .unsupported
        case NoteFormatError.drawingUnavailable: self = .noDrawing
        case NoteFormatError.onPage(_, let inner): self = PageFailure(inner)
        default: self = .damaged
        }
    }
}

/// A value the page always gets by its key: a missing one is written as `null`, never as no key.
@propertyWrapper struct OrNull<Value: Encodable>: Encodable {
    var wrappedValue: Value?

    /// Written out, so a struct's own initializer takes the plain value, not the wrapper: the synthesized
    /// one adds an empty initializer, and with it the struct asks for an `OrNull`.
    init(wrappedValue value: Value?) { wrappedValue = value }

    func encode(to encoder: any Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(wrappedValue)
    }
}

extension OrNull: Equatable where Value: Equatable {}

/// The note the page shows, and the words Find looks in.
struct OpenNote {
    struct Page: Encodable {
        let width: Int
        let height: Int
    }

    /// A page's recognized handwriting: nil when its block cannot be read, empty when it has none.
    struct Lines: Encodable {
        let lines: [String]?
    }

    /// Why the note stays read-only (#891): nil when it survives being written again unchanged. `part`
    /// is the name of the part the reader does not know, or the code of a tablet model it does not know (#928);
    /// `page` counts from 1, nil for the note itself.
    struct Check: Encodable {
        let problem: String?
        let part: String?
        let page: Int?

        init(_ problem: NoteProblem?) {
            switch problem {
            case nil: (self.problem, part, page) = (nil, nil, nil)
            case .unknownPart(let name, let page): (self.problem, part, self.page) = ("unknownPart", name, page)
            case .notKept(let page): (self.problem, part, self.page) = ("notKept", nil, page)
            case .unknownModel(let model): (self.problem, part, self.page) = ("unknownModel", model, nil)
            }
        }
    }

    struct Place: Encodable {
        let page: Int
        /// The box around the words, in page pixels.
        let box: [Double]
        /// The written line the words are in, for the list of results.
        let line: String
    }

    private let note: NoteFile
    /// By page; nil where the recognition cannot be read.
    private let recognized: [[[IndexedWord]]?]
    private(set) var templateMissing = false
    /// Why the note stays read-only, read once: `ahead` asks at each edit (#314).
    private let problem: NoteProblem?
    /// The note with the edits ahead written in, which `draw` draws; nil with none written (#314).
    private var edited: NoteFile?
    /// The pages `edited` changed, from 0.
    private var editedPages = Set<Int>()
    /// The edits `edited` holds, in order: where a click finds the elements they moved or deleted (#314).
    private var shownEdits: [WaitingEdit] = []
    /// The pictures and strokes the edits ahead insert, by page from 0, in order, as the working copy holds them
    /// (#264, #327): a click finds them before they are sent, though no target can name them yet.
    private var shownInserts: [Int: [PageElement]] = [:]

    init(bytes: [UInt8]) throws {
        let note = try NoteFile(bytes: bytes)
        self.note = note
        problem = NoteCheck.readOnlyReason(in: note)
        recognized = note.pages.indices.map { page in
            guard let words = try? note.recognizedWords(page: page) else { return nil }
            return ReadingOrder.lines(
                words.map { word in
                    let box = CGRect(x: word.box.x, y: word.box.y, width: word.box.width, height: word.box.height)
                    return IndexedWord(page: page, text: word.text, box: box, source: .tablet)
                })
        }
    }

    var pages: [Page] { Self.pages(of: note) }

    /// The size of every page of `note`, each as it is turned.
    private static func pages(of note: NoteFile) -> [Page] {
        let (width, height) = note.pageSize
        return note.pages.map {
            $0.isHorizontal ? Page(width: height, height: width) : Page(width: width, height: height)
        }
    }

    var check: Check { Check(problem) }

    /// Whether the shared writer may write this note only as a copy, never over it: a note of another model than
    /// the Manta, the Nomad first (#923).
    var copyOnly: Bool { NoteWriter.writesOnlyACopy(note) }

    var lines: [Lines] { recognized.map { Lines(lines: $0?.map(Self.text)) } }

    /// What an export of the note needs beside its pixels (#901, #941): the pages' dots per inch, which give a PDF
    /// page its size; each page's recognized words, each with its box in page pixels, in reading order, empty where
    /// none was read; and the pages, from 0, whose words were not read: those whose recognition cannot be read, and
    /// those that hold handwriting with no word. A page with no stroke is empty, never counted.
    struct ExportFacts: Encodable {
        struct Word: Encodable {
            let text: String
            let box: EditRect
        }

        let dotsPerInch: Int
        let words: [[Word]]
        let unread: [Int]
    }

    var exportFacts: ExportFacts {
        let unread = recognized.indices.filter { page in
            guard let lines = recognized[page] else { return true }
            guard lines.allSatisfy(\.isEmpty) else { return false }
            // Elements that cannot be read leave it unknown whether the page holds handwriting: it is named.
            guard let elements = try? note.elements(page: page) else { return true }
            return elements.contains { $0.kind == .stroke }
        }
        return ExportFacts(
            dotsPerInch: Registry.NotefileFormatVersions.recognitionBoxDotsPerInch,
            words: recognized.map { lines in
                (lines ?? []).joined().map { ExportFacts.Word(text: $0.text, box: EditRect($0.box)) }
            },
            unread: unread)
    }

    func template(page: Int) throws -> [UInt8] {
        guard note.pages.indices.contains(page) else { throw PageFailure.damaged }
        // A template that cannot be found is drawn without, and `draw` says so.
        guard let png = try? note.customTemplate(page: page) else { return [] }
        return [UInt8](png)
    }

    /// Draws a page. With `ink` false only its template: what a moved selection leaves behind; with `paper`
    /// false only its ink, on white: the selection that moves (#898).
    mutating func draw(
        page: Int, template: (grey: [UInt8], width: Int, height: Int), ink: Bool = true, paper: Bool = true
    ) throws -> [UInt8] {
        let (grey, width, height) = template
        // No picture is a bad one: the reader then draws the ink without it and says so.
        let given = width > 0 && height > 0 && grey.count == width * height
        let reader = TemplatePictureReader(
            size: { _ in
                guard given else { throw NoteFormatError.badPicture("BGLAYER") }
                return (width, height)
            }, bitmap: { _ in PageBitmap(width: width, height: height, pixels: grey) })
        // A whole page is drawn as the edits ahead leave it (#314), by the same writer as a copy. A part of one is
        // the note as it is: a selection is cut along its elements' shapes there, then put where the edits ahead
        // place it.
        let shown = ink && paper ? edited ?? note : note
        let drawn = try shown.render(page: page, template: paper, ink: ink, reader: reader)
        templateMissing = drawn.templateFailure != nil
        return drawn.pixels
    }

    /// An element of a page as the page selects it (#898): its number, from 1, which names it to the
    /// tablet's helper and to `target`; its frame in page pixels, the box a target names it by (#892); and
    /// its kind, `stroke`, `picture` or `textBox`. `inserted` marks a picture or a stroke an edit ahead inserts (#264,
    /// #327): its number comes after the page's own, only until it is sent, and no target names it.
    struct Element: Encodable {
        let number: Int
        let frame: EditRect
        let kind: String
        let inserted: Bool
    }

    /// The elements of page `page`, in the order the page stores them, the last one on top, then the pictures
    /// and strokes the edits ahead insert there.
    func elements(page: Int) throws -> [Element] {
        let own = try note.elements(page: page).map {
            Element(number: $0.record + 1, frame: EditRect($0.bounds), kind: "\($0.kind)", inserted: false)
        }
        let inserted = inserts(page: page, after: own.map(\.number)).map { item in
            Element(
                number: item.id, frame: EditRect(item.bounds),
                kind: "\(item.isPicture ? .picture : item.isArea ? .textBox : PageElement.Kind.stroke)", inserted: true)
        }
        return own + inserted
    }

    /// The pictures, strokes and text boxes the edits ahead insert on page `page`, as the selection rules read them, numbered
    /// after `numbers`, the page's own elements.
    private func inserts(page: Int, after numbers: [Int]) -> [Selectable] {
        let first = (numbers.max() ?? 0) + 1
        return (shownInserts[page] ?? []).enumerated().map { offset, element in
            Selectable(
                id: first + offset, bounds: element.bounds, points: element.points, isArea: element.kind != .stroke,
                isPicture: element.kind == .picture, record: first + offset - 1)
        }
    }

    /// Where a picture of `width` by `height` pixels lands (#264, #881): at `at`, where it was dropped, else in the
    /// middle of what is seen of the page of `seen` that fills more of the view; at most `widest` pixels wide when
    /// that is given, the size limit of an edit.
    struct Placing: Decodable {
        let seen: [SeenPage]
        let at: InsertPlace.Point?
        let width: Int
        let height: Int
        let widest: Int?
    }

    /// The page a placed picture lands on, from 0, and its box there in page pixels.
    struct Placed: Encodable {
        let page: Int
        let box: EditRect
    }

    /// Where a picture lands, by the one place rule of the core (`InsertPlace`); nil when no page is seen or the
    /// picture has no pixels.
    func place(_ asked: Placing) throws -> Placed? {
        guard let point = asked.at ?? InsertPlace.inView(asked.seen) else { return nil }
        let sizes = pages
        guard sizes.indices.contains(point.page) else { throw PageFailure.damaged }
        let size = (width: sizes[point.page].width, height: sizes[point.page].height)
        let box = InsertPlace.picture(
            width: asked.width, height: asked.height, at: point, page: size, widest: asked.widest)
        return box.map { Placed(page: point.page, box: $0) }
    }

    /// The PNG file of the picture numbered `number` (from 1) on page `page`, from this copy of the note, or no
    /// bytes when that element is no picture (#995): the tablet's helper moves a picture only with its file.
    func picture(page: Int, number: Int) throws -> [UInt8] {
        for element in try note.elements(page: page) where element.record + 1 == number {
            if case .picture(let png) = element.content { return [UInt8](png) }
        }
        return []
    }

    /// One Heading as the side list shows it (#331): its page from 0, its level 1 to 4, its box in page pixels, and
    /// the recognized words inside its box, nil when the tablet recognized none there.
    struct HeadingItem: Encodable {
        let page: Int
        let level: Int
        let box: EditRect
        @OrNull var words: String?
    }

    /// The note's Headings, by page, then from the top, as `NoteFile.headings` reads them. A word belongs to a
    /// Heading when its middle is inside the Heading's box, the rule of `NoteSearch`'s Headings.
    func headings() throws -> [HeadingItem] {
        try note.headings().map { heading in
            let box = CGRect(x: heading.box.x, y: heading.box.y, width: heading.box.width, height: heading.box.height)
            let inside = (recognized[heading.page] ?? []).map { line in
                line.filter { box.contains(CGPoint(x: $0.box.midX, y: $0.box.midY)) }
            }
            let words = inside.filter { !$0.isEmpty }.map(Self.text).joined(separator: " ")
            return HeadingItem(
                page: heading.page, level: heading.level, box: EditRect(box), words: words.isEmpty ? nil : words)
        }
    }

    /// The grey pixels of the handwriting under Heading `index` of `headings`, as large as its box. What no ink
    /// covers is `Grey.transparent`, the top grey, which the page draws as its white, so no pixel needs a change.
    func headingPicture(_ index: Int) throws -> [UInt8] {
        let headings = try note.headings()
        guard headings.indices.contains(index) else { throw PageFailure.damaged }
        return try note.image(of: headings[index]).pixels
    }

    /// One five-star mark as the side list shows it (#349): its page from 0, the box of its ink, the band of the page
    /// its small picture shows, and the recognized words whose middle is in that band, nil when the tablet recognized
    /// none there. All in page pixels.
    struct StarItem: Encodable {
        let page: Int
        let box: EditRect
        let line: EditRect
        @OrNull var words: String?
    }

    /// How much of the page a mark's band holds above and below the mark, as a part of the mark's height: a star is
    /// drawn beside the line it marks, about as tall.
    private static let starRoom = 0.5

    /// The band of page `page` that mark `box` marks: the page's whole width, the mark's height and `starRoom` of it
    /// above and below, inside the page; whole pixels, as a picture of it needs.
    private func starLine(page: Int, box: CGRect) -> CGRect {
        let size = pages[page]
        let room = box.height * Self.starRoom
        let top = max(0, (box.minY - room).rounded(.down))
        let bottom = min(Double(size.height), (box.maxY + room).rounded(.up))
        return CGRect(x: 0, y: top, width: Double(size.width), height: max(1, bottom - top))
    }

    /// The note's five-star marks, by page, then from the top, as `NoteFile.starMarks` reads them; a word belongs to a
    /// mark when its middle is in the mark's band, as a Heading's words are in its box.
    func stars() throws -> [StarItem] {
        try note.starMarks().map { mark in
            let line = starLine(page: mark.page, box: mark.box)
            let inside = (recognized[mark.page] ?? []).map { words in
                words.filter { line.contains(CGPoint(x: $0.box.midX, y: $0.box.midY)) }
            }
            let words = inside.filter { !$0.isEmpty }.map(Self.text).joined(separator: " ")
            return StarItem(
                page: mark.page, box: EditRect(mark.box), line: EditRect(line), words: words.isEmpty ? nil : words)
        }
    }

    /// The gray pixels of the band of mark `index` of `stars`, as large as the band: the page's ink on white, with no
    /// template, so the marked line reads as it was written.
    func starPicture(_ index: Int) throws -> [UInt8] {
        let marks = try note.starMarks()
        guard marks.indices.contains(index) else { throw PageFailure.damaged }
        let mark = marks[index]
        let line = starLine(page: mark.page, box: mark.box)
        let drawn = try note.render(page: mark.page, template: false).pixels
        let width = pages[mark.page].width
        let (top, bottom) = (Int(line.minY), Int(line.maxY))
        guard drawn.count >= bottom * width else { throw PageFailure.damaged }
        return Array(drawn[(top * width)..<(bottom * width)])
    }

    /// A selection as the page keeps it: the page it is on, nil with none, and its elements' numbers.
    struct Selected: Codable {
        @OrNull var page: Int?
        let ids: [Int]

        init(_ selection: PageSelection) {
            page = selection.page
            ids = selection.ids.sorted()
        }

        init(from decoder: any Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            page = try container.decodeIfPresent(Int.self, forKey: .page)
            ids = try container.decode([Int].self, forKey: .ids)
        }

        private enum CodingKeys: String, CodingKey { case page, ids }

        /// The core's selection holding the same elements.
        var selection: PageSelection {
            var selection = PageSelection()
            if let page { selection.take(Set(ids), page: page, adding: false) }
            return selection
        }
    }

    /// A click at `x`, `y` in the pixels of page `page`, with Shift (`adding`) or not, on `selection`.
    struct Click: Decodable {
        let page: Int
        let x: Double
        let y: Double
        /// How far from a stroke a click still takes it, in page pixels.
        let tolerance: Double
        let adding: Bool
        let selection: Selected
    }

    /// The selection a click leaves, and the element it hit, nil on empty paper.
    struct Clicked: Encodable {
        let selection: Selected
        @OrNull var hit: Int?
    }

    /// What a click selects, by the core's rules (`HitTest.click`, `PageSelection.click`): the topmost
    /// element under the pointer alone, or with Shift added or taken out; empty paper clears.
    func click(_ asked: Click) throws -> Clicked {
        let items = try shownElements(page: asked.page)
        let hit = HitTest.click(CGPoint(x: asked.x, y: asked.y), in: items, tolerance: CGFloat(asked.tolerance))
        var selection = asked.selection.selection
        selection.click(hit, page: asked.page, adding: asked.adding)
        return Clicked(selection: Selected(selection), hit: hit)
    }

    /// A selection marquee from `left`, `top` to `right`, `bottom` in the pixels of page `page`, in any direction,
    /// with Shift (`adding`) or not, on `selection` (#1010).
    struct Marquee: Decodable {
        let page: Int
        let left: Double
        let top: Double
        let right: Double
        let bottom: Double
        let adding: Bool
        let selection: Selected
    }

    /// What a marquee selects, by the core's rules (`HitTest.touched`, `PageSelection.take`): every element of its
    /// page that it touches, where the edits ahead draw it; with Shift added to a selection on that page.
    func rectangle(_ asked: Marquee) throws -> Selected {
        let items = try shownElements(page: asked.page)
        let rect = CGRect(
            x: asked.left, y: asked.top, width: asked.right - asked.left, height: asked.bottom - asked.top)
        var selection = asked.selection.selection
        selection.take(HitTest.touched(rect, in: items), page: asked.page, adding: asked.adding)
        return Selected(selection)
    }

    /// Why nothing on a page can be selected (#459): the reader's cause by its name, `unreadableRecord`, and the
    /// record that fails, its place in the page's block from 1 and its kind name, each null when unknown. No word
    /// or name of the note is in it.
    struct Unselectable: Encodable {
        static let unreadableRecord = "unreadableRecord"
        let page: Int
        let cause: String
        @OrNull var position: Int?
        @OrNull var kind: String?

        init(page: Int, _ record: UnreadableRecord) {
            self.page = page
            cause = Self.unreadableRecord
            position = record.position
            kind = record.kind
        }
    }

    /// Why nothing on page `page` can be selected, nil when its elements read (#459).
    func unselectable(page: Int) throws -> Unselectable? {
        try note.unreadableRecord(page: page).map { Unselectable(page: page, $0) }
    }

    /// Each page of the note whose elements cannot be read, in order, for Check Note (#459).
    func unselectablePages() throws -> [Unselectable] {
        try note.pages.indices.compactMap { try unselectable(page: $0) }
    }

    /// Select All: every element of page `page`.
    func selectAll(page: Int) throws -> Selected {
        var selection = PageSelection()
        selection.selectAll(Set(try shownElements(page: page).map(\.id)), page: page)
        return Selected(selection)
    }

    /// A move of the elements whose boxes are `boxes`, where they are now, on page `page`, by `dx`, `dy`
    /// page pixels.
    struct Move: Decodable {
        let page: Int
        let boxes: [EditRect]
        let dx: Int
        let dy: Int
        /// A drag with Shift: only across or only down, whichever is larger (#1012). Absent means false.
        let straight: Bool?
    }

    /// The move as the page can make it: its offset, kept on the page, and each element's new box.
    struct Moved: Encodable {
        let dx: Int
        let dy: Int
        let boxes: [EditRect]
    }

    /// A drag of a selection (`ElementMove`): the selection stops at each edge of its page.
    func move(_ asked: Move) throws -> Moved {
        let sizes = pages
        guard sizes.indices.contains(asked.page) else { throw PageFailure.damaged }
        let elements = asked.boxes.enumerated().map { MovedElement(record: $0.offset, box: $0.element) }
        let requested = ElementMove(page: asked.page, elements: elements, dx: asked.dx, dy: asked.dy)
        let move = (asked.straight == true ? requested.alongOneAxis : requested)
            .clamped(width: sizes[asked.page].width, height: sizes[asked.page].height)
        return Moved(dx: move.dx, dy: move.dy, boxes: move.placements.map(\.rect))
    }

    /// A drag of a handle of the selection frame (#1011): the elements numbered `ids` on page `page`, whose boxes
    /// are `boxes` where they are now, the handle by its `ResizeHandle` name, the pointer at `x`, `y` page pixels,
    /// and whether Shift keeps the proportions; or, by a key or a menu entry (#1018), `step`, the page pixels the
    /// frame grows by, less than zero to shrink, in place of a handle and a point.
    struct Resize: Decodable {
        let page: Int
        let ids: [Int]
        let boxes: [EditRect]
        let handle: String?
        let x: Double?
        let y: Double?
        let keepRatio: Bool?
        let step: Double?
    }

    /// The resize as the page can make it: the map's six values in the helper's order, each element's new box, and
    /// why it is not sent, the core's `TransformRefusal` by name, or null; null too for a frame that cannot fit.
    struct Resized: Encodable {
        let matrix: [Double]
        let boxes: [EditRect]
        @OrNull var refusal: String?
    }

    /// A resize by a handle (`ElementTransform`): the opposite side stays, the pointer is kept on the page, and the
    /// frame never folds over itself; nil when the frame would not fit on the page. A step (#1018) keeps the
    /// proportions and the top-left corner (`ElementTransform.stepped`). A picture has no new file, which the core
    /// asks for, so its refusal is `pictureWithoutFile`.
    func resize(_ asked: Resize) throws -> Resized? {
        let sizes = pages
        guard sizes.indices.contains(asked.page), asked.ids.count == asked.boxes.count, !asked.boxes.isEmpty
        else { throw PageFailure.damaged }
        let (width, height) = (sizes[asked.page].width, sizes[asked.page].height)
        let kinds = try shownElements(page: asked.page)
        let elements = zip(asked.ids, asked.boxes).enumerated().map { offset, pair in
            let item = kinds.first { $0.id == pair.0 }
            return MovedElement(
                record: offset, box: pair.1, isArea: item?.isArea ?? false, isPicture: item?.isPicture ?? false)
        }
        let frame = elements.map(\.box.rect).reduce(CGRect.null) { $0.union($1) }
        let rect: CGRect
        if let step = asked.step {
            rect = ElementTransform.stepped(frame, by: CGFloat(step))
        } else {
            guard let handle = ResizeHandle.allCases.first(where: { "\($0)" == asked.handle }), let x = asked.x,
                let y = asked.y
            else { throw PageFailure.damaged }
            let point = CGPoint(x: min(max(x, 0), Double(width)), y: min(max(y, 0), Double(height)))
            rect = ElementTransform.resized(frame, handle: handle, to: point, keepRatio: asked.keepRatio ?? false)
        }
        guard
            let transform = ElementTransform.resize(page: asked.page, elements: elements, to: rect)
                .clamped(width: width, height: height)
        else { return nil }
        return Resized(
            matrix: transform.matrix.values, boxes: transform.transformed.map(\.box),
            refusal: transform.refusal.map { "\($0)" })
    }

    /// One arrow key's step (#996): the page's pixels for each CSS pixel of the view, and whether Shift is held.
    struct Nudge: Decodable {
        let perPixel: Double
        let shift: Bool
    }

    /// The size of one arrow-key step in page pixels, from the core's `ElementMove.nudge`: one point of the view,
    /// or ten with Shift. The view is at Actual Size for it, as the page's pixels per CSS pixel say the scale.
    func step(_ asked: Nudge) -> Int {
        ElementMove.nudge(magnification: 1, scale: CGFloat(asked.perPixel), shift: asked.shift)
    }

    /// The shape of an element for drawing it lifted while it moves (#898): its number and frame, as
    /// `elements` gives them, and a stroke's path in page pixels; `area` for a picture or a text box, whose
    /// frame is its shape.
    struct Outline: Encodable {
        let number: Int
        let frame: EditRect
        let points: [[Double]]
        let area: Bool
    }

    /// The outlines of the elements of page `page` numbered `numbers`, in that order; a number not on the page
    /// has none.
    func outlines(page: Int, numbers: [Int]) throws -> [Outline] {
        let own = try selectable(page: page)
        let items = own + inserts(page: page, after: own.map(\.id))
        return numbers.compactMap { number in
            items.first { $0.id == number }.map { item in
                Outline(
                    number: number, frame: EditRect(item.bounds),
                    points: item.points.map { [Double($0.x), Double($0.y)] }, area: item.isArea)
            }
        }
    }

    /// The elements of page `page` as the core's selection rules read them; each `id` is its number from 1.
    private func selectable(page: Int) throws -> [Selectable] {
        try note.elements(page: page).map { element in
            Selectable(
                id: element.record + 1, bounds: element.bounds, points: element.points, isArea: element.kind != .stroke,
                isPicture: element.kind == .picture, record: element.record)
        }
    }

    func find(_ query: String) -> [Place] {
        var search = NoteSearch()
        search.find(query, in: recognized.flatMap { ($0 ?? []).joined() })
        return search.matches.map { match in
            let line = recognized[match.page]?.first { line in line.contains { match.box.contains($0.box) } }
            let box = match.box
            return Place(
                page: match.page, box: [box.minX, box.minY, box.width, box.height].map { Double($0) },
                line: line.map(Self.text) ?? "")
        }
    }

    /// What an edit is aimed at (#892): the page at `page`, from 0, and its elements numbered from 1, by
    /// their identifiers; nil when no one page or element can be named so.
    func target(page: Int, elements: [Int]) throws -> EditTarget? {
        try outline { index, _ in index == page }.target(page: page, elements: elements)
    }

    /// Where `target` is on this note now, or the part of it that is gone.
    func aim(_ target: EditTarget) throws -> Aim {
        switch try outline({ _, id in id != nil && id == target.page }).aim(target) {
        case .aimed(let page, let elements): Aim(page: page, elements: elements, missing: nil)
        case .missing(let part): Aim(page: nil, elements: nil, missing: part.rawValue)
        }
    }

    struct Aim: Encodable {
        let page: Int?
        let elements: [Int]?
        let missing: String?
    }

    /// Whether the note in `bytes`, read again after a tablet applied `target`'s move or resize, keeps every other
    /// element of that page as this copy has it (#701): the number, from 1, of the first one it moved or took,
    /// else nil. A page the new note no longer has took them all; a target this copy cannot aim is damaged.
    func inkMoved(_ target: EditTarget, in bytes: [UInt8]) throws -> InkLeft {
        let aimed = try aim(target)
        guard let page = aimed.page, let elements = aimed.elements else { throw PageFailure.damaged }
        let changed = Set(elements.map { $0 - 1 })
        let after = try NoteFile(bytes: bytes)
        guard let other = after.pages.firstIndex(where: { $0.metadata["PAGEID"] == target.page }) else {
            let kept = try note.elements(page: page).first { !changed.contains($0.record) }
            return InkLeft(moved: kept.map { $0.record + 1 })
        }
        return InkLeft(moved: try NoteCheck.inkMoved(note, page: page, after, page: other, except: changed))
    }

    struct InkLeft: Encodable {
        let moved: Int?
    }

    /// Every page's `PAGEID`, and the element boxes of the pages `read` names alone, so a page that cannot
    /// be read elsewhere in the note never stops an aim. An element's number is its record's, from 1 (#471).
    private func outline(_ read: (Int, String?) -> Bool) throws -> NoteOutline {
        try Self.outline(of: note, read)
    }

    private static func outline(of note: NoteFile, _ read: (Int, String?) -> Bool) throws -> NoteOutline {
        NoteOutline(
            pages: try note.pages.indices.map { index in
                let id = note.pages[index].metadata["PAGEID"]
                guard read(index, id) else { return NoteOutline.Page(id: id, boxes: [:]) }
                let boxes = try note.elements(page: index).map { ($0.record + 1, EditRect($0.bounds)) }
                return NoteOutline.Page(id: id, boxes: Dictionary(boxes) { first, _ in first })
            })
    }

    private static func text(_ line: [IndexedWord]) -> String { line.map(\.text).joined(separator: " ") }

    // MARK: A copy with the edits waiting (#887)

    /// The elements of page `page` where `draw` draws them, for a pointer: one that an edit ahead moved is at
    /// its new place, and a deleted one is gone (#314). An edit the page cannot draw leaves its elements where they
    /// are seen.
    /// shortcut: a moved element keeps its place in the order, as the writer moves none over another one; take the
    /// writer's order once it does (#911).
    private func shownElements(page: Int) throws -> [Selectable] {
        let items = try selectable(page: page)
        let inserted = inserts(page: page, after: items.map(\.id))
        guard editedPages.contains(page), let target = try target(page: page, elements: items.map(\.id)) else {
            return items + inserted
        }
        return zip(items, target.placed(after: shownEdits)).compactMap { item, box -> Selectable? in
            guard let box else { return nil }
            // Only a shift is written, so the path moves with its box.
            let from = EditRect(item.bounds)
            let (dx, dy) = (CGFloat(box.left - from.left), CGFloat(box.top - from.top))
            let bounds = item.bounds
            return Selectable(
                id: item.id,
                bounds: CGRect(x: bounds.minX + dx, y: bounds.minY + dy, width: bounds.width, height: bounds.height),
                points: item.points.map { CGPoint(x: $0.x + dx, y: $0.y + dy) }, isArea: item.isArea,
                isPicture: item.isPicture, record: item.record)
        } + inserted
    }

    /// An edit still on its way, as the extension keeps it: its target and its effect, either one absent, and the
    /// elements it inserts on its target's page (#264).
    struct CopiedEdit: Decodable {
        let target: EditTarget?
        let effect: ElementEffect?
        let insert: [InsertedElement]?

        init(target: EditTarget?, effect: ElementEffect?, insert: [InsertedElement]? = nil) {
            self.target = target
            self.effect = effect
            self.insert = insert
        }
    }

    /// An edit the copy does not hold: its place in the list, its page from 0 when it is found, and why.
    struct Unwritten: Encodable, Equatable {
        enum Kind: String, Encodable {
            /// A move, resize or turn, which the writer does not make yet.
            case move
            /// A deletion the writer refuses: a picture, a text box, a shape, ink under one of them.
            case delete
            /// An edit with no effect the writer knows, such as a text change, or one of the note's pages.
            case change
            /// Its page or one of its elements is not in the copy, deleted by an edit before it for one.
            case missing
            /// The note has a part the reader does not know, so nothing is written into it (#891).
            case readOnly
            /// An insert the writer refuses on its page: a landscape page, or a note of another model (#264).
            case insert
        }

        let edit: Int
        @OrNull var page: Int?
        let kind: Kind
    }

    /// How far around its elements the lasso of a written deletion is drawn, in page pixels.
    private static let lassoMargin = 8

    /// The edits `copy` gave last that its copy does not hold.
    private(set) var unwritten: [Unwritten] = []

    /// The note's bytes with `edits` written in, in order, by `NoteWriter.change`, the writer of a computer's
    /// edit; the edits it cannot write are `unwritten`. The copy is read back and checked before it is given:
    /// it opens, it survives being written again (`NoteCheck`), and only the pages written differ. A copy
    /// that fails is never given: `damaged`.
    mutating func copy(_ edits: [CopiedEdit]) throws -> [UInt8] {
        let (file, unwritten, written) = try Self.written(edits, into: note, readOnly: problem != nil)
        if !written.isEmpty { try Self.prove(file.bytes, from: note, written: written) }
        self.unwritten = unwritten
        return file.bytes
    }

    /// What `ahead` answers: the pages to draw again, from 0, and the edits that the page cannot show yet.
    struct Ahead: Encodable {
        let pages: [Int]
        let unwritten: [Unwritten]
    }

    /// Sets the edits ahead that `draw` draws (#314): the note with `edits` written in by the same writer as
    /// `copy`, so a page shows an edit as a copy holds it. The pages to draw again are those the edits
    /// ahead change now or changed before. No check reads the result back: it is only drawn, and the tablet
    /// writes the note.
    mutating func ahead(_ edits: [CopiedEdit]) throws -> Ahead {
        let (file, unwritten, written) = try Self.written(edits, into: note, readOnly: problem != nil)
        let pages = written.union(editedPages).sorted()
        (edited, editedPages) = written.isEmpty ? (nil, []) : (file, written)
        let left = Set(unwritten.map(\.edit))
        shownEdits = edits.enumerated().compactMap { index, edit in
            guard !left.contains(index), let target = edit.target else { return nil }
            return WaitingEdit(target: target, effect: edit.effect)
        }
        // Each inserted picture where the working copy holds it, the last records of its page, so its frame is the
        // one the copy that comes back after the send gives it.
        var counts: [Int: Int] = [:]
        for (index, edit) in edits.enumerated() where !left.contains(index) {
            guard let insert = edit.insert, let target = edit.target,
                case .aimed(let page, _) = try Self.outline(of: note, { _, id in id == target.page }).aim(target)
            else { continue }
            counts[page, default: 0] += insert.count
        }
        shownInserts = try counts.reduce(into: [:]) { shown, count in
            guard let edited else { return }
            shown[count.key] = Array(try edited.elements(page: count.key).suffix(count.value))
        }
        return Ahead(pages: pages, unwritten: unwritten)
    }

    /// `note` with `edits` written in, in order, the edits the writer cannot write, and the pages written; a
    /// `readOnly` note has none written.
    /// shortcut: a deletion of ink and a move of one text box, the changes the writer makes; any other one is
    /// named until the writer makes it (#911).
    private static func written(
        _ edits: [CopiedEdit], into note: NoteFile, readOnly: Bool
    ) throws -> (NoteFile, [Unwritten], Set<Int>) {
        var file = note
        var written = Set<Int>()
        var unwritten: [Unwritten] = []
        for (index, edit) in edits.enumerated() {
            guard let target = edit.target else {
                unwritten.append(Unwritten(edit: index, page: nil, kind: readOnly ? .readOnly : .change))
                continue
            }
            let aim = try Self.outline(of: file) { _, id in id != nil && id == target.page }.aim(target)
            guard case .aimed(let page, let numbers) = aim else {
                unwritten.append(Unwritten(edit: index, page: nil, kind: .missing))
                continue
            }
            if let insert = edit.insert, !insert.isEmpty, numbers.isEmpty, !readOnly {
                do {
                    // Strokes first, then pictures and text boxes, as the page orders a clipping (#327), so the working
                    // copy holds them in the order the helper inserts them.
                    let strokes = insert.compactMap(Self.stroke)
                    let areas = try insert.dropFirst(strokes.count).map(Self.added)
                    guard insert.prefix(strokes.count).allSatisfy({ $0.kind == InsertedElement.strokeKind }) else {
                        throw PageFailure.damaged
                    }
                    if !strokes.isEmpty {
                        file = try NoteFile(bytes: try NoteWriter.addStrokes(file, page: page, strokes: strokes))
                    }
                    if !areas.isEmpty {
                        file = try NoteFile(bytes: try NoteWriter.addElements(file, page: page, elements: areas))
                    }
                    written.insert(page)
                } catch {
                    unwritten.append(Unwritten(edit: index, page: page, kind: .insert))
                }
                continue
            }
            guard !readOnly, let effect = edit.effect, !numbers.isEmpty else {
                unwritten.append(Unwritten(edit: index, page: page, kind: readOnly ? .readOnly : .change))
                continue
            }
            do {
                let size = Self.pages(of: file)[page]
                guard let change = Self.change(effect, around: target.elements, page: (size.width, size.height)) else {
                    throw PageFailure.damaged
                }
                file = try NoteFile(
                    bytes: try NoteWriter.change(file, page: page, records: numbers.map { $0 - 1 }, change))
                written.insert(page)
            } catch {
                // The writer's reason is for a developer: the page names the edit by its kind, in its own words.
                unwritten.append(Unwritten(edit: index, page: page, kind: effect == .removed ? .delete : .move))
            }
        }
        return (file, unwritten, written)
    }

    /// This note with one waiting edit written in, as `copy` writes it, for a note that is closed on the tablet
    /// (#878); nil when the edit asks more than its effect says, the writer cannot make it, or the note is
    /// `copyOnly`, which this never replaces (#923).
    func written(_ change: WaitingChange, on target: EditTarget) throws -> [UInt8]? {
        guard !copyOnly else { return nil }
        let edit: CopiedEdit
        if let inserted = change.inserted(on: target) {
            edit = CopiedEdit(target: target, effect: nil, insert: inserted)
        } else if let effect = change.effect(on: target) {
            edit = CopiedEdit(target: target, effect: effect)
        } else {
            return nil
        }
        var made = self
        let bytes = try made.copy([edit])
        return made.unwritten.isEmpty ? bytes : nil
    }

    /// The writer's new element for an inserted picture or text box; a picture whose PNG is not base64 is refused,
    /// never left out.
    private static func added(_ element: InsertedElement) throws -> NewElement {
        switch element {
        case .picture(let rect, let base64):
            guard let png = Data(base64Encoded: base64) else { throw PageFailure.damaged }
            return .picture(rect: pageRect(rect), png: png)
        case .text(let rect, let text, let fontSize):
            return .textBox(rect: pageRect(rect), text: text, fontSize: Double(fontSize))
        case .stroke:
            throw PageFailure.damaged
        }
    }

    private static func pageRect(_ rect: EditRect) -> PageRect {
        PageRect(x: rect.left, y: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top)
    }

    /// The writer's stroke for an inserted one, nil for a picture or a text box (#327). The writer checks its tone, width and points.
    /// shortcut: the reader reads no pen type and no pressure, so a pasted stroke is the needle pen at its own width;
    /// read both once a fixture measures them.
    private static func stroke(_ element: InsertedElement) -> PenStroke? {
        guard case .stroke(let points, let penColor, let thickness) = element else { return nil }
        return PenStroke(
            points: points.map { CGPoint(x: Double($0.first ?? 0), y: Double($0.last ?? 0)) }, tone: penColor,
            thickness: thickness)
    }

    /// The writer's change for `effect` on elements whose boxes are `boxes`: a deletion with the lasso drawn
    /// around them, on the page, and a move by its shift; nil for a map that is more than a shift.
    private static func change(
        _ effect: ElementEffect, around boxes: [EditRect], page: (width: Int, height: Int)
    ) -> ElementChange? {
        switch effect {
        case .removed:
            let box = boxes.dropFirst().reduce(boxes[0]) { $0.union($1) }
            let left = CGFloat(max(box.left - lassoMargin, 0))
            let top = CGFloat(max(box.top - lassoMargin, 0))
            let right = CGFloat(min(box.right + lassoMargin, page.width - 1))
            let bottom = CGFloat(min(box.bottom + lassoMargin, page.height - 1))
            let (topLeft, bottomRight) = (CGPoint(x: left, y: top), CGPoint(x: right, y: bottom))
            return .delete(loop: [
                topLeft, CGPoint(x: right, y: top), bottomRight, CGPoint(x: left, y: bottom), topLeft,
            ])
        case .mapped(let matrix):
            guard matrix.a == 1, matrix.b == 0, matrix.c == 0, matrix.d == 1 else { return nil }
            return .move(dx: matrix.tx, dy: matrix.ty)
        }
    }

    /// Reads `bytes` back and proves them a copy of `before` with only the pages `written` changed, which
    /// survives being written again; else the copy is `damaged`.
    private static func prove(_ bytes: [UInt8], from before: NoteFile, written: Set<Int>) throws {
        let again = try NoteFile(bytes: bytes)
        guard NoteCheck.problem(in: again) == nil, let changed = NoteDiff.changedPages(before, again),
            changed.isSubset(of: written), NoteDiff.untouchedChanged(before, again, edited: written).isEmpty
        else { throw PageFailure.damaged }
    }
}

// MARK: Cut, Copy and Paste of elements (#327)

// An extension of its own keeps `OpenNote`'s body under SwiftLint's `type_body_length`.
extension OpenNote {
    /// What Cut and Copy put on the clipboard for Ink Pages' own paste: the strokes, then the pictures and text boxes,
    /// of a selection, where the page shows them; the kinds it holds that a paste cannot write yet (`shape`);
    /// and the recognized words inside its frame, for other apps.
    struct Clipping: Encodable {
        let elements: [InsertedElement]
        let held: [String]
        let text: String
    }

    /// The clipping of the elements of page `page` numbered `numbers` (#327): each where `draw` shows it, an own
    /// element moved by the edits ahead and one they insert, so a paste keeps the layout seen. A number not on the
    /// page is `PageFailure.damaged`, never left out.
    func clipping(page: Int, numbers: [Int]) throws -> Clipping {
        let own = try note.elements(page: page)
        let shown = Dictionary(try shownElements(page: page).map { ($0.id, $0) }) { first, _ in first }
        let first = (own.map(\.record).max() ?? -1) + 2
        let wanted = Set(numbers)
        var picked: [(element: PageElement, dx: Int, dy: Int)] = []
        for element in own where wanted.contains(element.record + 1) {
            guard let place = shown[element.record + 1] else { throw PageFailure.damaged }
            let dx = Int((place.bounds.minX - element.bounds.minX).rounded())
            let dy = Int((place.bounds.minY - element.bounds.minY).rounded())
            picked.append((element, dx, dy))
        }
        for (offset, element) in (shownInserts[page] ?? []).enumerated() where wanted.contains(first + offset) {
            picked.append((element, 0, 0))
        }
        guard picked.count == wanted.count, !picked.isEmpty else { throw PageFailure.damaged }
        var strokes: [InsertedElement] = []
        var areas: [InsertedElement] = []
        var held = Set<String>()
        for (element, dx, dy) in picked {
            switch element.content {
            case .stroke(let penColor, let thickness) where element.shape == nil:
                let stroke = InsertedElement.stroke(
                    points: Self.path(element.points), penColor: penColor, thickness: thickness)
                strokes.append(stroke.moved(dx, dy))
            case .stroke: held.insert("shape")
            case .textBox(let text, let fontSize):
                let box = InsertedElement.text(
                    rect: EditRect(element.bounds), text: text, fontSize: Int(fontSize.rounded()))
                areas.append(box.moved(dx, dy))
            case .picture(let png):
                let picture = InsertedElement.picture(rect: EditRect(element.bounds), png: png.base64EncodedString())
                areas.append(picture.moved(dx, dy))
            }
        }
        let frame = picked.dropFirst().reduce(picked[0].element.bounds) { $0.union($1.element.bounds) }
        let words = (recognized[page] ?? []).map { line in
            line.filter { frame.contains(CGPoint(x: $0.box.midX, y: $0.box.midY)) }
        }
        return Clipping(
            elements: strokes + areas, held: held.sorted(),
            text: words.filter { !$0.isEmpty }.map(Self.text).joined(separator: "\n"))
    }

    /// A stroke's points in whole page pixels, less each on the same pixel as the one before, as the helper reads
    /// them; a dot keeps the 2 points a stroke needs (`HelperElement`'s rule, #884).
    private static func path(_ points: [CGPoint]) -> [[Int]] {
        let pixels = points.map { [Int($0.x.rounded()), Int($0.y.rounded())] }
        let path = pixels.indices.filter { $0 == 0 || pixels[$0] != pixels[$0 - 1] }.map { pixels[$0] }
        return path.count > 1 ? path : Array(repeating: pixels.first ?? [0, 0], count: 2)
    }

    /// Where a clipping lands (#327): at `at`, the point it was dropped at, else in the middle of what is seen of the
    /// page of `seen` that fills more of the view, the rule of a picture (#881).
    struct Pasting: Decodable {
        let seen: [SeenPage]
        let at: InsertPlace.Point?
        let elements: [InsertedElement]
    }

    /// The page a clipping lands on, from 0, and its elements moved there.
    struct Pasted: Encodable {
        let page: Int
        let elements: [InsertedElement]
    }

    /// Where a clipping lands, by the core's place rule (`InsertPlace.clipping`); nil when no page is seen or the
    /// clipping is larger than the page's safe area. Its elements are written, and checked, only by `written`.
    func paste(_ asked: Pasting) throws -> Pasted? {
        guard let point = asked.at ?? InsertPlace.inView(asked.seen) else { return nil }
        let sizes = pages
        guard sizes.indices.contains(point.page) else { throw PageFailure.damaged }
        let size = (width: sizes[point.page].width, height: sizes[point.page].height)
        return InsertPlace.clipping(asked.elements, at: point, page: size).map {
            Pasted(page: point.page, elements: $0)
        }
    }
}

/// The app's zoom steps, over a page of one pixel: a magnification needs no size.
enum PageSteps {
    static let all = PageZoom.steps
    static let onePixel = CGSize(width: 1, height: 1)
}

func nextZoom(from shown: Double, larger: Bool) -> Double {
    let zoom = PageZoom.magnification(shown)
    let step =
        larger
        ? zoom.zoomedIn(page: PageSteps.onePixel, viewport: .zero, scale: 1)
        : zoom.zoomedOut(page: PageSteps.onePixel, viewport: .zero, scale: 1)
    guard case .magnification(let next) = step else { return shown }
    return next
}

func json(_ value: some Encodable) throws -> [UInt8] { [UInt8](try JSONEncoder().encode(value)) }

/// A picture coming in, `width` by `height` RGBA pixels, in the Manta's greys as the tablet will show it (#264): Image
/// Editing's Photo style (`MantaGreys.photo`), as a grey PNG of the same size.
func toned(_ rgba: [UInt8], width: Int, height: Int) throws -> [UInt8] {
    let (pixels, over) = width.multipliedReportingOverflow(by: height)
    guard width > 0, height > 0, !over, rgba.count / MantaGreys.Channel.count == pixels,
        rgba.count % MantaGreys.Channel.count == 0
    else { throw PageFailure.damaged }
    let greys = MantaGreys.photo(rgba: rgba, width: width, height: height)
    return [UInt8](try PageBitmap(width: width, height: height, pixels: greys).pngData())
}

/// Each element's box of the target in the JSON `{"target", "edits"}` after those edits, as JSON (#893).
func placing(_ input: [UInt8]) throws -> [UInt8] {
    struct Placing: Decodable {
        let target: EditTarget
        let edits: [WaitingEdit]
    }
    let asked: Placing = try decoded(input)
    return try json(asked.target.placed(after: asked.edits))
}

/// The note with the edit in the JSON `{"target", "change"}` made on it (#878); no bytes when the writer
/// cannot make it.
func writing(_ input: [UInt8], on note: OpenNote) throws -> [UInt8] {
    struct Writing: Decodable {
        let target: EditTarget
        let change: WaitingChange
    }
    let asked: Writing = try decoded(input)
    return try note.written(asked.change, on: asked.target) ?? []
}

/// The JSON input of a call; input that is not one is a failure, never a default.
func decoded<Value: Decodable>(_ bytes: [UInt8]) throws -> Value {
    do {
        return try JSONDecoder().decode(Value.self, from: Data(bytes))
    } catch {
        throw PageFailure.damaged
    }
}

/// One step of a note's history (#314), on the JSON `{"state", "action", "key", "first"}`: `state` the history
/// as this call gave it last, or null for a new one; `action` `record` (with `key`), `undo`, `redo`, `refused`
/// (with `key` and `first`) or `look`. The answer is `{"state", "key", "undo", "redo"}`: the new state, the key
/// the action reached, and the keys Undo and Redo would take now.
func historyStep(_ input: [UInt8]) throws -> [UInt8] {
    struct Step: Decodable {
        let state: EditHistory<String>?
        let action: String
        let key: String?
        let first: Bool?
    }
    struct Answer: Encodable {
        let state: EditHistory<String>
        @OrNull var key: String?
        @OrNull var undo: String?
        @OrNull var redo: String?
    }
    let step: Step = try decoded(input)
    var history = step.state ?? EditHistory()
    var reached: String?
    switch (step.action, step.key) {
    case ("record", let key?):
        history.record(key)
        reached = key
    case ("undo", _): reached = history.undo()?.edit
    case ("redo", _): reached = history.redo()?.edit
    case ("refused", let key?):
        if let id = history.id(of: key) { history.refused(id, first: step.first == true) }
        reached = key
    case ("look", _): break
    default: throw PageFailure.damaged
    }
    return try json(Answer(state: history, key: reached, undo: history.undoKind, redo: history.redoKind))
}

/// What an Undo or a Redo does (#314), on the JSON `{"target", "effect"}`: `target` one of `UndoTarget`, and
/// `effect` that of the edit it takes back, or null.
func undoStep(_ input: [UInt8]) throws -> [UInt8] {
    struct Asked: Decodable {
        let target: UndoTarget
        let effect: ElementEffect?
    }
    let asked: Asked = try decoded(input)
    return try json(UndoChoice.of(asked.target, effect: asked.effect))
}

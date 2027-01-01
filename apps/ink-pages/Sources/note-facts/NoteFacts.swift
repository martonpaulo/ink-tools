import InkPagesKit
import NoteFormat
import PortableFoundation

/// Prints what the reader, the writer and the rules give for a note, one fact a line. Pixels and
/// written bytes print as a checksum; a call that fails prints its sentence.
struct NoteFacts {
    /// The folder of the custom templates' grey pixels; nil reads no template.
    let templates: URL?
    /// The pages and the headings read of each damaged copy, so that the check stays short.
    private static let damagedParts = 3
    /// The letters of each word searched for.
    private static let queryLength = 3
    /// Where the heading and the keyword go.
    private static let addedArea = PageRect(x: 100, y: 100, width: 800, height: 300)
    /// The points of the written stroke, and the box of the written picture.
    private static let wavePoints = 8
    private static let pictureArea = PageRect(x: 300, y: 1000, width: 200, height: 150)
    /// The eraser's path and the lasso's loop of the changed facts.
    private static let toolPath = [CGPoint(x: 100, y: 100), CGPoint(x: 900, y: 100), CGPoint(x: 900, y: 900)]
    /// What a failure calls a template's picture.
    private static let templatePicture = "the template"

    func read(_ bytes: [UInt8]) {
        fact("note", { try NoteFile(bytes: bytes) }, show: { "\($0.pages.count) pages, version \($0.version)" })
        guard let note = try? NoteFile(bytes: bytes) else { return }
        for page in note.pages.indices { readPage(page, of: note) }
        readRules(note)
        readShapes(note)
        write(note)
    }

    /// A damaged note prints less: whether each part reads, never what a refusal says, which may name
    /// a number the smaller `Int` cannot hold.
    func readDamaged(_ bytes: [UInt8]) {
        guard let note = outcome("note", { try NoteFile(bytes: bytes) }) else { return }
        for page in note.pages.indices.prefix(Self.damagedParts) {
            _ = outcome("elements", { try note.readElements(page: page) })
            _ = outcome("words", { try note.recognizedWords(page: page) })
        }
        _ = outcome("page", { try note.render(page: 0, template: false) })
        if let headings = outcome("headings", { try note.headings() }) {
            for heading in headings.prefix(Self.damagedParts) {
                _ = outcome("heading", { try note.image(of: heading) })
            }
        }
        _ = outcome("keywords", { try note.keywords() })
        print("kept \(NoteCheck.problem(in: note) == nil)")
        _ = outcome("moved", { try NoteWriter.movePage(note, from: 0, to: note.pages.count - 1) })
    }

    // MARK: - One page

    private func readPage(_ page: Int, of note: NoteFile) {
        let name = "page \(page + 1)"
        let pixels: (PageBitmap) -> String = {
            "\($0.width) x \($0.height) \(checksum($0.pixels)) \($0.templateFailure.map { "\($0)" } ?? "")"
        }
        fact("\(name) pixels", { try note.render(page: page, reader: reader(page: page)) }, show: pixels)
        saveDrawnTemplate(page, of: note)
        fact("\(name) ink", { try note.render(page: page, template: false) }, show: pixels)
        fact(
            "\(name) elements", { try note.readElements(page: page) },
            show: { found in
                let lines = found.elements.map { element in
                    let content =
                        switch element.content {
                        case .picture(let png): "picture \(checksum(png))"
                        default: "\(element.content)"
                        }
                    let outline = element.outline.map { $0.map(points).joined(separator: " / ") } ?? "none"
                    return """
                        \(element.record) \(content) \(element.shape?.rawValue ?? "") layer \(element.layer) \
                        box \(box(element.bounds)) points \(checksum(points(element.points).utf8)) \
                        outline \(checksum(outline.utf8))
                        """
                }
                return (lines + ["skipped \(found.skipped.map(\.kind))", "stars \(found.stars)"])
                    .joined(separator: "\n  ")
            })
        fact(
            "\(name) words", { try note.recognizedWords(page: page) },
            show: { words in
                words.map { "\($0.text) \($0.box)" }.joined(separator: "\n  ")
            })
    }

    /// Keeps the pixels of a page on a custom template, for the check to compare with the tablet's picture.
    private func saveDrawnTemplate(_ page: Int, of note: NoteFile) {
        fact(
            "page \(page + 1) template",
            { () -> Bool in
                guard let templates, try note.customTemplate(page: page) != nil else { return false }
                let drawn = try note.render(page: page, reader: reader(page: page))
                try Data(drawn.pixels).write(to: templates.appending(path: "\(page + 1).drawn"))
                return true
            }, show: { $0 ? "custom" : "none" })
    }

    // MARK: - The rules

    /// Search and copied text, over the words the tablet read.
    private func readRules(_ note: NoteFile) {
        let words = note.pages.indices.flatMap { page in
            ((try? note.recognizedWords(page: page)) ?? []).map {
                IndexedWord(page: page, text: $0.text, box: rect($0.box), source: .tablet)
            }
        }
        print("folded \(words.map(\.folded))")
        print("text \(ReadingOrder.text(words))")
        fact(
            "headings", { try note.headings() },
            show: { headings in
                headings.map { heading in
                    let image = (try? note.image(of: heading)).map { checksum($0.pixels) } ?? "no picture"
                    return "page \(heading.page + 1) level \(heading.level) \(heading.box) \(image)"
                }.joined(separator: "\n  ")
            })
        fact("keywords", { try note.keywords() }, show: { "\($0)" })
        let queries = Set(words.map { String($0.folded.prefix(Self.queryLength)) }).sorted()
        for query in queries {
            var search = NoteSearch()
            search.find(query, in: words)
            print("find \(query): \(search.matches.map { "\($0.page + 1) \(box($0.box))" })")
        }
    }

    /// How far the reshape facts drag a shape's first handle, in page pixels.
    private static let handleDrag: CGFloat = 40

    /// Each shape of the note with its handles, the shape a drag of its first handle makes, the `geometry` element
    /// the helper inserts for it, and whether that shape, stored as the tablet stores one, reads back (#352).
    private func readShapes(_ note: NoteFile) {
        let (width, height) = note.pageSize
        for (index, page) in note.pages.enumerated() {
            let size = page.isHorizontal ? CGSize(width: height, height: width) : CGSize(width: width, height: height)
            for element in (try? note.elements(page: index)) ?? [] {
                guard let stored = element.shape, case .stroke(let penColor, let thickness) = element.content else {
                    continue
                }
                let name = "shape \(element.record + 1) of page \(index + 1)"
                guard let shape = ShapeHandles.shape(stored: stored.rawValue, points: element.points),
                    let handles = ShapeHandles(shape, page: size)
                else {
                    print("\(name): no handles")
                    continue
                }
                print("\(name): \(handles.kind) \(points(handles.handles))")
                let first = handles.handles[0]
                let point = CGPoint(x: first.x + Self.handleDrag, y: first.y + Self.handleDrag)
                guard let dragged = handles.dragged(0, to: point, constrained: false, page: size),
                    let made = ShapeHandles(dragged, page: size)
                else {
                    print("\(name) dragged: none")
                    continue
                }
                let encoder = JSONEncoder()
                encoder.outputFormatting = .sortedKeys
                let element = ShapeHandles.element(dragged, penColor: penColor, thickness: thickness)
                let sent = element.flatMap { try? encoder.encode($0) }.flatMap { String(bytes: $0, encoding: .utf8) }
                print("\(name) dragged: \(made.kind) \(points(made.handles)) sent \(sent ?? "refused")")
                let back = ShapeHandles.readsBack(
                    kind: made.kind, handles: made.handles, stored: stored.rawValue, points: dragged.strokePoints,
                    page: size)
                print("\(name) reads back: \(back)")
            }
        }
    }

    // MARK: - Written bytes

    /// The ids of a page and a note the facts write: fixed, so both builds write the same bytes (#922).
    static let newPage = "P20261230040000000000abcdefABCDEF"
    static let newFile = "F20261230040000000000abcdefABCDEF"
    /// A picture of 3 x 4 pixels of 12 grays, from black, the background of a new page the facts write (#340).
    static let background = PageBackground(
        name: "facts", picture: PageBitmap(width: 3, height: 4, pixels: (0..<12).map { UInt8($0 * 20) }))

    /// A picture of 3 x 4 RGBA pixels of 12 colors, half of them see-through, as the browser decodes one (#340).
    static let backgroundSize = (width: 3, height: 4)
    static let backgroundRGBA: [UInt8] = (0..<12).flatMap { (index: Int) -> [UInt8] in
        let step = UInt8(index * 20)
        let alpha: UInt8 = index.isMultiple(of: 2) ? 255 : 128
        return [step, 255 - step, UInt8(index * 7), alpha]
    }

    /// What Page with Background gives, as page-reader's `backgroundRefusal`, `fitBackground` and `addBackgrounds`
    /// make it: the refusal, the fitted PNG and the note with it checked and written (#340).
    private func writeBackgrounds(_ note: NoteFile, show bytes: ([UInt8]) -> String) {
        fact("background refusal", { NoteWriter.backgroundRefusal(note, like: 0) }, show: { $0?.rawValue ?? "none" })
        let (width, height) = note.pageSize
        let fit = {
            try PageBackground.fittedPNG(
                PageBitmap(
                    width: Self.backgroundSize.width, height: Self.backgroundSize.height,
                    pixels: MantaGreys.greys(rgba: Self.backgroundRGBA)), width: width,
                height: height)
        }
        fact("background fitted", fit, show: bytes)
        fact(
            "fitted background page written",
            {
                let fitted = try PageBackground.Fitted(
                    name: PageBackground.templateName("Study sheet 1.png"), png: try fit(), width: width, height: height
                )
                return try NoteWriter.addPages(note, at: 0, like: 0, fitted: [fitted], pageIDs: [Self.newPage])
            }, show: bytes)
    }

    private func write(_ note: NoteFile) {
        let last = note.pages.count - 1
        let bytes: ([UInt8]) -> String = { "\($0.count) bytes \(checksum($0))" }
        print("kept \(NoteCheck.problem(in: note).map(\.description) ?? "whole")")
        fact("moved", { try NoteWriter.movePage(note, from: 0, to: last) }, show: bytes)
        let moved = Array(note.pages.indices.dropFirst()) + [0]
        fact(
            "moved proved", { try NoteWriter.movePage(note, from: 0, to: last) },
            show: { proof(note, $0, order: moved) })
        fact("template changed", { try NoteWriter.changeStyle(note, pages: [0], like: last) }, show: bytes)
        let (unmoved, template) = (Array(note.pages.indices), note.pages[last].style)
        fact(
            "template change proved", { try NoteWriter.changeStyle(note, pages: [0], like: last) },
            show: { proof(note, $0, order: unmoved, restyled: [0], template: template) })
        fact("page added", { try NotePreview.insertingPage(note, at: 1, like: 0).bytes }, show: bytes)
        fact("page removed", { try NotePreview.removingPage(note, at: 0).bytes }, show: bytes)
        fact("page written", { try NoteWriter.addPage(note, at: 1, like: last, pageID: Self.newPage) }, show: bytes)
        fact(
            "background page written",
            { try NoteWriter.addPages(note, at: 1, like: 0, backgrounds: [Self.background], pageIDs: [Self.newPage]) },
            show: bytes)
        writeBackgrounds(note, show: bytes)
        fact("page duplicated", { try NoteWriter.duplicatePage(note, at: 0, pageID: Self.newPage) }, show: bytes)
        fact("turn refusal", { try NoteWriter.turnRefusal(note, page: 0) }, show: { $0?.rawValue ?? "none" })
        fact("page turned", { try NoteWriter.turnPage(note, page: 0) }, show: bytes)
        fact("page deleted", { try NoteWriter.removePage(note, at: 0) }, show: bytes)
        fact("links into page 1", { try NoteWriter.linksInto(note, page: 0) }, show: { "\($0.count)" })
        fact(
            "empty note", { try NoteWriter.emptyNote(like: note, fileID: Self.newFile, pageID: Self.newPage) },
            show: bytes)
        let elements: [NewElement] = [
            .heading(rect: Self.addedArea, style: "1000254"), .keyword(rect: Self.addedArea, text: "Ação rápida"),
        ]
        fact(
            "heading and keyword added",
            { try NoteWriter.addElements(note, page: 0, elements: elements, now: Date(timeIntervalSince1970: 0)) },
            show: bytes)
        writeDrawn(note, show: bytes)
        writeChanged(note, show: bytes)
        writeMoved(note, show: bytes)
    }

    /// The first ink stroke of the first page that has one, erased and deleted with the lasso (#911);
    /// a note with none prints that.
    private func writeChanged(_ note: NoteFile, show bytes: ([UInt8]) -> String) {
        let found = note.pages.indices.lazy.compactMap { page -> (Int, PageElement)? in
            guard let ink = (try? note.elements(page: page))?.first(where: { $0.kind == .stroke && $0.shape == nil })
            else { return nil }
            return (page, ink)
        }.first
        guard let (page, ink) = found else {
            print("changed: no ink stroke")
            return
        }
        for (name, change) in [
            ("erased", ElementChange.erase(path: Self.toolPath)), ("deleted", .delete(loop: Self.toolPath)),
            ("partly erased", .eraseAlong(path: Self.cutPath(ink))),
        ] {
            let changed = { try NoteWriter.change(note, page: page, records: [ink.record], change) }
            fact("stroke \(ink.record + 1) of page \(page + 1) \(name)", changed, show: bytes)
            fact(
                "stroke \(name) kept", changed,
                show: { written in
                    guard let after = try? NoteFile(bytes: written) else { return "unreadable" }
                    let stray = NoteDiff.untouchedChanged(note, after, edited: [page])
                    let check = NoteCheck.problem(in: after).map(\.description) ?? "whole"
                    return "check \(check), untouched pages changed \(stray), elements \(Self.records(after, page))"
                })
        }
    }

    /// The first text box of the first page that has one, moved by the lasso (#911); a note with
    /// none prints that.
    private func writeMoved(_ note: NoteFile, show bytes: ([UInt8]) -> String) {
        let found = note.pages.indices.lazy.compactMap { page -> (Int, PageElement)? in
            guard let box = (try? note.elements(page: page))?.first(where: { $0.kind == .textBox }) else { return nil }
            return (page, box)
        }.first
        guard let (page, box) = found else {
            print("moved: no text box")
            return
        }
        let moved = { try NoteWriter.change(note, page: page, records: [box.record], .move(dx: 10, dy: 10)) }
        fact("text box \(box.record + 1) of page \(page + 1) moved", moved, show: bytes)
        fact(
            "text box moved kept", moved,
            show: { written in
                guard let after = try? NoteFile(bytes: written) else { return "unreadable" }
                let stray = NoteDiff.untouchedChanged(note, after, edited: [page])
                let check = NoteCheck.problem(in: after).map(\.description) ?? "whole"
                return "check \(check), untouched pages changed \(stray), elements \(Self.records(after, page))"
            })
    }

    /// How far up and down the middle of a stroke's box the eraser of the changed facts runs.
    private static let cutReach: CGFloat = 20

    /// An eraser's path across the middle of `ink`'s box, up and down.
    private static func cutPath(_ ink: PageElement) -> [CGPoint] {
        let middle = CGPoint(x: ink.bounds.midX.rounded(), y: ink.bounds.midY.rounded())
        return [CGPoint(x: middle.x, y: max(0, middle.y - cutReach)), CGPoint(x: middle.x, y: middle.y + cutReach)]
    }

    /// What the proof of a file the computer wrote says (#891): «whole», or the first page that is not
    /// what was asked for.
    private func proof(
        _ before: NoteFile, _ written: [UInt8], order: [Int], restyled: Set<Int> = [], template: String? = nil
    ) -> String {
        guard let after = try? NoteFile(bytes: written) else { return "unreadable" }
        let page = NoteCheck.unproved(before, after, order: order, restyled: restyled, template: template)
        return page.map { "page \($0) not proved" } ?? "whole"
    }

    /// A stroke, a shape, a picture and a text box, which the portable drawing writes the same on Linux and in
    /// WebAssembly (#973, #976); the text box wraps and holds a character the font lacks, and its note passes the
    /// check with every other page kept.
    private func writeDrawn(_ note: NoteFile, show bytes: ([UInt8]) -> String) {
        let stroke = Self.drawnStroke
        fact("stroke added", { try NoteWriter.addStrokes(note, page: 0, strokes: [stroke]) }, show: bytes)
        for shape in Self.drawnShapes {
            let outline = Self.shapeStroke(shape)
            fact("\(shape.kind) added", { try NoteWriter.addStrokes(note, page: 0, strokes: [outline]) }, show: bytes)
        }
        fact(
            "picture added",
            {
                try NoteWriter.addElements(
                    note, page: 0, elements: [try Self.drawnPicture()], now: Date(timeIntervalSince1970: 0))
            }, show: bytes)
        let text = NewElement.textBox(rect: Self.addedArea, text: Self.typedText, fontSize: Self.textSize)
        let typed = { try NoteWriter.addElements(note, page: 0, elements: [text], now: Date(timeIntervalSince1970: 0)) }
        fact("text box added", typed, show: bytes)
        fact(
            "text box added kept", typed,
            show: { written in
                guard let after = try? NoteFile(bytes: written) else { return "unreadable" }
                let stray = NoteDiff.untouchedChanged(note, after, edited: [0])
                let check = NoteCheck.problem(in: after).map(\.description) ?? "whole"
                let missing = String(PageDrawing.missingCharacters(in: Self.typedText))
                return "check \(check), untouched pages changed \(stray), drawn as a box \(missing)"
            })
    }

    /// `note` with the stroke, the shapes and the picture of the written facts on page `page`, from 0:
    /// the note of the tablet check of #973, which the tablet opens, lassoes and erases.
    static func drawnNote(_ note: NoteFile, page: Int, now: Date) throws -> [UInt8] {
        let strokes = [drawnStroke] + drawnShapes.map(shapeStroke)
        let inked = try NoteFile(bytes: try NoteWriter.addStrokes(note, page: page, strokes: strokes))
        return try NoteWriter.addElements(inked, page: page, elements: [try drawnPicture()], now: now)
    }

    /// A wave in dark grey, 5 pixels wide.
    static let drawnStroke = PenStroke(
        points: (0..<wavePoints).map { CGPoint(x: 300 + 60 * $0, y: 400 + $0 % 2 * 40) },
        tone: PenTone.darkGrey.rawValue, thickness: 500)
    /// Two shapes of Insert › Shape, each dragged across its own box of a Manta page.
    static let drawnShapes: [(kind: ShapeKind, from: CGPoint, to: CGPoint)] = [
        (.ellipse, CGPoint(x: 300, y: 600), CGPoint(x: 700, y: 900)),
        (.arrow, CGPoint(x: 900, y: 600), CGPoint(x: 1400, y: 900)),
    ]

    private static let mantaPage = CGSize(width: 1920, height: 2560)
    /// The written picture's own size, and the text box's font size.
    private static let pictureSize = (width: 64, height: 48)
    private static let textSize = 40.0
    /// Typed text of more lines than its box is wide, with a character the font lacks.
    private static let typedText = "Ink Pages writes typed text in the browser 漢"

    /// A shape of `drawnShapes` as one black stroke.
    static func shapeStroke(_ drawn: (kind: ShapeKind, from: CGPoint, to: CGPoint)) -> PenStroke {
        let shape = ShapeDrawing.shape(drawn.kind, from: drawn.from, to: drawn.to, constrained: false, page: mantaPage)
        return PenStroke(points: shape.strokePoints, thickness: ShapeDrawing.penWidth)
    }

    /// A picture of every grey from black to white, again and again, drawn larger into its box.
    static func drawnPicture() throws -> NewElement {
        let (width, height) = pictureSize
        let greys = (0..<(width * height)).map { UInt8(truncatingIfNeeded: $0) }
        return .picture(rect: pictureArea, png: try PageBitmap(width: width, height: height, pixels: greys).pngData())
    }

    // MARK: - Help

    /// The record numbers of the elements page `page` of `note` reads to, or the failure.
    private static func records(_ note: NoteFile, _ page: Int) -> String {
        (try? note.elements(page: page).map(\.record)).map { "\($0)" } ?? "unreadable"
    }

    private func reader(page: Int) -> TemplatePictureReader {
        let file = templates?.appending(path: "\(page + 1).grey")
        // The PNG's own header gives its size: after the 8 signature bytes and the 8 of its first chunk.
        let size: @Sendable (Data) throws -> (width: Int, height: Int) = { png in
            let sides = Array(png.dropFirst(16).prefix(8)).map(Int.init)
            guard sides.count == 8 else { throw NoteFormatError.badPicture(Self.templatePicture) }
            return (sides[2] << 8 | sides[3], sides[6] << 8 | sides[7])
        }
        return TemplatePictureReader(size: size) { png in
            guard let file, let grey = try? Data(contentsOf: file) else {
                throw NoteFormatError.badPicture(Self.templatePicture)
            }
            let (width, height) = try size(png)
            return PageBitmap(width: width, height: height, pixels: [UInt8](grey))
        }
    }

    private func fact<Value>(_ name: String, _ call: () throws -> Value, show: (Value) -> String) {
        do {
            print("\(name): \(show(try call()))")
        } catch {
            print("\(name) fails: \(error)")
        }
    }

    private func outcome<Value>(_ name: String, _ call: () throws -> Value) -> Value? {
        let value = try? call()
        print("\(name) \(value == nil ? "refused" : "read")")
        return value
    }

    private func rect(_ box: PageRect) -> CGRect {
        CGRect(x: box.x, y: box.y, width: box.width, height: box.height)
    }

    private func box(_ box: CGRect) -> String {
        box.isNull ? "none" : "\(box.minX) \(box.minY) \(box.width) \(box.height)"
    }

    private func points(_ points: [CGPoint]) -> String {
        points.map { "\($0.x) \($0.y)" }.joined(separator: " ")
    }
}

/// FNV-1a over 64 bits: enough to tell two builds' bytes apart, no protection against a forger.
func checksum(_ bytes: some Sequence<UInt8>) -> String {
    let sum: UInt64 = bytes.reduce(0xCBF2_9CE4_8422_2325) { ($0 ^ UInt64($1)) &* 0x0000_0100_0000_01B3 }
    return String(sum, radix: 16)
}

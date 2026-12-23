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
    /// What a failure calls a template's picture.
    private static let templatePicture = "the template"

    func read(_ bytes: [UInt8]) {
        fact("note", { try NoteFile(bytes: bytes) }, show: { "\($0.pages.count) pages, version \($0.version)" })
        guard let note = try? NoteFile(bytes: bytes) else { return }
        for page in note.pages.indices { readPage(page, of: note) }
        readRules(note)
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

    // MARK: - Written bytes

    private func write(_ note: NoteFile) {
        let last = note.pages.count - 1
        let bytes: ([UInt8]) -> String = { "\($0.count) bytes \(checksum($0))" }
        print("kept \(NoteCheck.problem(in: note).map(\.description) ?? "whole")")
        fact("moved", { try NoteWriter.movePage(note, from: 0, to: last) }, show: bytes)
        fact("template changed", { try NoteWriter.changeStyle(note, pages: [0], like: last) }, show: bytes)
        fact("page added", { try NotePreview.insertingPage(note, at: 1, like: 0).bytes }, show: bytes)
        fact("page removed", { try NotePreview.removingPage(note, at: 0).bytes }, show: bytes)
        let elements: [NewElement] = [
            .heading(rect: Self.addedArea, style: "1000254"), .keyword(rect: Self.addedArea, text: "Ação rápida"),
        ]
        fact(
            "heading and keyword added",
            { try NoteWriter.addElements(note, page: 0, elements: elements, now: Date(timeIntervalSince1970: 0)) },
            show: bytes)
    }

    // MARK: - Help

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

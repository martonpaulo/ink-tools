import InkPagesKit
import NoteFormat
import PortableFoundation

/// Why a call failed, for the page to say in its own words.
enum PageFailure: String, Error {
    /// Not a note, or one of a version the reader does not know.
    case unsupported
    /// A note, or a part of it, that cannot be read.
    case damaged
    /// The page needs text or shapes drawn, which only a Mac does yet (#911).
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
    /// is the name of the part the reader does not know; `page` counts from 1, nil for the note itself.
    struct Check: Encodable {
        let problem: String?
        let part: String?
        let page: Int?

        init(_ problem: NoteProblem?) {
            switch problem {
            case nil: (self.problem, part, page) = (nil, nil, nil)
            case .unknownPart(let name, let page): (self.problem, part, self.page) = ("unknownPart", name, page)
            case .notKept(let page): (self.problem, part, self.page) = ("notKept", nil, page)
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

    init(bytes: [UInt8]) throws {
        let note = try NoteFile(bytes: bytes)
        self.note = note
        recognized = note.pages.indices.map { page in
            guard let words = try? note.recognizedWords(page: page) else { return nil }
            return ReadingOrder.lines(
                words.map { word in
                    let box = CGRect(x: word.box.x, y: word.box.y, width: word.box.width, height: word.box.height)
                    return IndexedWord(page: page, text: word.text, box: box, source: .tablet)
                })
        }
    }

    var pages: [Page] {
        let (width, height) = note.pageSize
        return note.pages.map {
            $0.isHorizontal ? Page(width: height, height: width) : Page(width: width, height: height)
        }
    }

    var check: Check { Check(NoteCheck.problem(in: note)) }

    var lines: [Lines] { recognized.map { Lines(lines: $0?.map(Self.text)) } }

    func template(page: Int) throws -> [UInt8] {
        guard note.pages.indices.contains(page) else { throw PageFailure.damaged }
        // A template that cannot be found is drawn without, and `draw` says so.
        guard let png = try? note.customTemplate(page: page) else { return [] }
        return [UInt8](png)
    }

    mutating func draw(page: Int, template: (grey: [UInt8], width: Int, height: Int)) throws -> [UInt8] {
        let (grey, width, height) = template
        // No picture is a bad one: the reader then draws the ink without it and says so.
        let given = width > 0 && height > 0 && grey.count == width * height
        let reader = TemplatePictureReader(
            size: { _ in
                guard given else { throw NoteFormatError.badPicture("BGLAYER") }
                return (width, height)
            }, bitmap: { _ in PageBitmap(width: width, height: height, pixels: grey) })
        let drawn = try note.render(page: page, reader: reader)
        templateMissing = drawn.templateFailure != nil
        return drawn.pixels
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

    private static func text(_ line: [IndexedWord]) -> String { line.map(\.text).joined(separator: " ") }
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

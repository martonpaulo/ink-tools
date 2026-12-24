// Changes to the elements already on a page (#911): the marks the tablet's stroke eraser and lasso
// leave, so the tablet's own eraser, lasso and undo history read the page as theirs. The marks were
// measured on the public Manta sample `erase-n5-20260016-all-mechanisms.note` (format 20260016,
// `philips/supernote-typescript`, Apache-2.0, NOTICE.md): `docs/research/2026-11-note-format.md`
// › Element records.
import PortableFoundation

/// One change to elements already on a page, for `NoteWriter.change`.
public enum ElementChange: Sendable, Equatable {
    /// The stroke eraser drawn along `path`, in page pixels, over whole strokes. Each stroke stays
    /// in the page's records, marked erased, and one eraser record after them names them.
    case erase(path: [CGPoint])
    /// The lasso drawn along `loop`, in page pixels, then its Delete. Each element stays in the
    /// page's records, marked deleted, and the lasso's two records after them name them.
    case delete(loop: [CGPoint])
    /// The area eraser or the ink pen's eraser over part of a stroke. Refused: not measured.
    case eraseAlong(path: [CGPoint])
    /// The lasso's move by `dx` and `dy` page pixels. Refused: not measured.
    case move(dx: Double, dy: Double)
    /// A new pen tone. Refused: not measured.
    case restyle(tone: Int)
    /// A text box's new text. Refused: not measured.
    case changeText(String)
}

/// What a tool's record says besides its path: its role word, its operation and the element
/// numbers, as stored, that it acted on.
struct ToolMark: Equatable {
    let role: Int
    let operation: Int
    let names: [Int]
}

extension NoteWriter {
    private typealias Values = Registry.NotefileWriterByteEdit

    /// The tool words of the registry's `strokeEraser` and `lassoMark`: pen, colour, width, role and
    /// operation.
    private enum ToolWord {
        static let (pen, colour, thickness, role, operation) = (0, 1, 2, 3, 4)
    }

    /// Writes `change` to the elements `records` of page `index` (from 0), each named by
    /// `PageElement.record`, as the tablet's own tool leaves it: every record stays where it is, the
    /// changed ones with a new trail status, the tool's records follow them, and the layer is drawn
    /// again without their ink. Every old block keeps its bytes; the page points at a new element
    /// block, layer and page block.
    /// shortcut: ink strokes on a portrait Manta page only, none under a picture, a text box or a
    /// Heading, and only the two measured marks; a picture, a text box, a shape, a move, a new tone
    /// or text and a partial erase are refused until a device round measures the tablet's marks.
    public static func change(
        _ file: NoteFile, page index: Int, records: [Int], _ change: ElementChange
    ) throws -> [UInt8] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        func refuse(_ reason: String) -> NoteFormatError { .badChange(page: index, reason: reason) }
        let (status, tools, path) = try mark(change, refuse: refuse)
        let page = file.pages[index]
        let (width, height) = file.pageSize
        guard (width, height) == StrokeRecord.mantaPage, !page.isHorizontal else {
            throw refuse("only a portrait page of a Manta note is measured")
        }
        guard !records.isEmpty, Set(records).count == records.count else {
            throw refuse("no element is named, or one is named twice")
        }
        guard path.count >= 2, path.allSatisfy({ (0..<width).contains(Int($0.x)) && (0..<height).contains(Int($0.y)) })
        else { throw refuse("the tool's path needs two points or more, all on the page") }
        let elements = try file.elements(page: index)
        let targets = try records.map { record in
            try target(record, in: elements, refuse: refuse)
        }
        let layer = targets[0].layer
        guard targets.allSatisfy({ $0.layer == layer }) else { throw refuse("the elements are on two layers") }
        try requireNothingOver(targets, in: file, page: index, elements: elements, refuse: refuse)

        guard let address = page.metadata.address(ElementRecord.key), address != 0 else {
            throw refuse("the page has no \(ElementRecord.key)")
        }
        var block = Array(try file.block(at: address))
        let trails = try ElementRecord.trails(block, page: index)
        for target in targets {
            guard let trail = trails.first(where: { $0.number == target.record + 1 }) else {
                throw refuse("element \(target.record + 1) has no record")
            }
            block.replaceSubrange(trail.statusAt..<(trail.statusAt + NoteFile.wordSize), with: word(status))
        }
        let first = (trails.map(\.number).max() ?? 0) + 1
        let names = targets.map { $0.record + 1 }
        let marks = tools.enumerated().flatMap { offset, mark in
            let words = mark.words
            let stroke = PenStroke(
                points: path, tone: words[ToolWord.colour], thickness: words[ToolWord.thickness],
                pen: words[ToolWord.pen], layer: layer)
            let acted = ToolMark(
                role: words[ToolWord.role], operation: mark.operation, names: mark.namesTargets ? names : [])
            return lengthPrefixed(StrokeRecord.bytes(stroke, page: index + 1, number: first + offset, tool: acted))
        }
        let elementsBlock = word(trails.count + tools.count) + block[NoteFile.wordSize...] + marks
        let region = try targets.flatMap { try inkPixels(of: $0, width: width, height: height) }
        let remaining = elements.filter { element in
            element.kind == .stroke && element.layer == layer && !records.contains(element.record)
        }
        let key = layer == 0 ? NoteFile.mainLayer : "LAYER\(layer)"
        return try replaceLayer(
            file, page: index, key: key,
            edit: { pixels, width in
                try redraw(region, without: targets, under: remaining, into: &pixels, width: width, refuse: refuse)
            },
            append: { out in
                let at = out.count
                out += lengthPrefixed(elementsBlock)
                return [(ElementRecord.key, String(at))]
            })
    }

    /// One record a tool leaves: its words in the registry, its operation and whether it names
    /// the elements it acted on.
    private struct ToolRecord {
        let words: [Int]
        let operation: Int
        let namesTargets: Bool
    }

    /// The trail status `change` gives each element, the records its tool leaves after them and the
    /// tool's path; a change whose marks are not measured is refused with what is missing.
    private static func mark(
        _ change: ElementChange, refuse: (String) -> NoteFormatError
    ) throws -> (Int, [ToolRecord], [CGPoint]) {
        switch change {
        case .erase(let path):
            let eraser = Values.strokeEraser
            return (
                Values.erasedStatus,
                [ToolRecord(words: eraser, operation: eraser[ToolWord.operation], namesTargets: true)], path
            )
        case .delete(let loop):
            let lasso = Values.lassoMark
            return (
                Values.lassoDeletedStatus,
                [
                    ToolRecord(words: lasso, operation: lasso[ToolWord.operation], namesTargets: false),
                    ToolRecord(words: lasso, operation: Values.lassoDeleteOperation, namesTargets: true),
                ], loop
            )
        case .eraseAlong:
            throw refuse(
                "a partial erase is not measured on a Manta: how the tablet cuts a stroke into pieces and numbers them")
        case .move:
            throw refuse("a lasso move is not measured: the moved copy's record and its shift rectangles")
        case .restyle:
            throw refuse("a new tone is not measured: what the tablet leaves in the file for it")
        case .changeText:
            throw refuse("a text box's new text is not measured: what the tablet leaves in the file for it")
        }
    }

    /// The live element `record` names on the page, refused unless it is ink with an outline.
    private static func target(
        _ record: Int, in elements: [PageElement], refuse: (String) -> NoteFormatError
    ) throws -> PageElement {
        guard let element = elements.first(where: { $0.record == record }) else {
            throw refuse("element \(record + 1) is not on the page, or is erased or deleted already")
        }
        guard case .stroke = element.content, element.shape == nil else {
            throw refuse("element \(record + 1) is a picture, a text box or a shape, whose marks are not measured")
        }
        guard element.outline != nil else { throw refuse("element \(record + 1) holds no outline") }
        return element
    }

    /// Refuses a stroke under a picture, a text box or a Heading: their pixels are not the stroke's
    /// to clear.
    private static func requireNothingOver(
        _ targets: [PageElement], in file: NoteFile, page index: Int, elements: [PageElement],
        refuse: (String) -> NoteFormatError
    ) throws {
        let headings = try file.headings().filter { $0.page == index }.map {
            CGRect(x: $0.box.x, y: $0.box.y, width: $0.box.width, height: $0.box.height)
        }
        let boxes = elements.filter { $0.kind != .stroke }.map(\.bounds) + headings
        if let covered = targets.first(where: { target in boxes.contains { $0.intersects(target.bounds) } }) {
            throw refuse("element \(covered.record + 1) lies under a picture, a text box or a Heading")
        }
    }

    /// How far past its outline the tablet draws a stroke's ink, in pixels: on the public sample's
    /// page, 5,626 of its 223,644 inked pixels lie outside every outline, all within 2 pixels of one,
    /// nearly all light grey (#911).
    static let inkReach = 2

    /// The pixels of a page of `width` by `height` that `element`'s ink may cover: inside its outline
    /// or within `inkReach` of it, and along its points at its width, where this writer draws a stroke
    /// (`StrokeRecord.draw`).
    static func inkPixels(of element: PageElement, width: Int, height: Int) throws -> [Int] {
        guard case .stroke(let tone, let thickness) = element.content, let outline = element.outline else { return [] }
        let drawn = try PageDrawing.strokeCoverage(
            PenStroke(points: element.points, tone: tone, thickness: thickness), width: width, height: height)
        // Only the stroke's box, grown by its reach, is read: the drawing covers nothing outside it.
        let box = element.bounds.insetBy(dx: -CGFloat(inkReach), dy: -CGFloat(inkReach))
        let rows = max(0, Int(box.minY))...min(height - 1, Int(box.maxY.rounded(.up)))
        let columns = max(0, Int(box.minX))...min(width - 1, Int(box.maxX.rounded(.up)))
        var pixels = Set(
            rows.flatMap { row in columns.map { row * width + $0 } }.filter { drawn[$0] >= halfCoverage })
        for pixel in OutlineFill.pixels(outline, width: width, height: height) {
            let (column, row) = (pixel % width, pixel / width)
            for dy in -inkReach...inkReach where (0..<height).contains(row + dy) {
                for dx in -inkReach...inkReach where (0..<width).contains(column + dx) {
                    pixels.insert((row + dy) * width + column + dx)
                }
            }
        }
        return Array(pixels)
    }

    /// Draws `region` again without `targets`: a pixel inside the outline of a stroke of `remaining`
    /// takes the tone of the last such stroke, which the page draws on top; every other one is cleared.
    /// shortcut: another stroke is redrawn by its outline only, so where it crosses the erased one it
    /// loses the ink the tablet draws up to `inkReach` past its outline, and a stroke this writer wrote
    /// loses its round end there; the pen tones only. Redraw it from its record once its drawing is measured.
    private static func redraw(
        _ region: [Int], without targets: [PageElement], under remaining: [PageElement],
        into pixels: inout [UInt8], width: Int, refuse: (String) -> NoteFormatError
    ) throws {
        let height = pixels.count / width
        let inside = Set(region)
        // A stroke whose ink may reach the region: the region reaches `inkReach` past a target's
        // outline, and a box is not proved to hold its outline, so the margin is twice that.
        let reach = -CGFloat(inkReach)
        let box = targets.map(\.bounds).reduce(CGRect.null) { $0.union($1) }.insetBy(dx: 2 * reach, dy: 2 * reach)
        var tones: [Int: UInt8] = [:]
        for stroke in remaining where stroke.bounds.intersects(box) {
            guard case .stroke(let tone, _) = stroke.content else { continue }
            guard let outline = stroke.outline else {
                throw refuse("element \(stroke.record + 1) beside it holds no outline to draw it again by")
            }
            let covered = OutlineFill.pixels(outline, width: width, height: height).filter(inside.contains)
            guard !covered.isEmpty else { continue }
            guard Values.penTones.contains(tone) else {
                throw refuse("element \(stroke.record + 1) over it has the tone \(tone), which the writer cannot draw")
            }
            for pixel in covered { tones[pixel] = UInt8(tone) }
        }
        for pixel in inside { pixels[pixel] = tones[pixel] ?? RattaRLE.Grey.transparent }
    }
}

/// The pixels inside a stroke's outline rings, as the tablet fills them.
enum OutlineFill {
    /// A pixel's centre, from its top left corner.
    static let centre: CGFloat = 0.5

    /// The pixels of a page of `width` by `height`, as indices row by row, whose centres lie inside
    /// `rings` by the even-odd rule: a letter's hole stays out.
    static func pixels(_ rings: [[CGPoint]], width: Int, height: Int) -> [Int] {
        let edges = rings.flatMap { ring in
            zip(ring, ring.dropFirst() + ring.prefix(1)).filter { start, end in start.y != end.y }
        }
        let ys = rings.joined().map(\.y)
        guard let top = ys.min(), let bottom = ys.max() else { return [] }
        let first = max(0, Int((top - centre).rounded(.up)))
        let last = min(height - 1, Int((bottom - centre).rounded(.down)))
        guard first <= last else { return [] }
        var result: [Int] = []
        for row in first...last {
            let y = CGFloat(row) + centre
            let crossings = edges.compactMap { start, end -> CGFloat? in
                let (low, high) = start.y < end.y ? (start, end) : (end, start)
                guard y >= low.y, y < high.y else { return nil }
                return low.x + (y - low.y) * (high.x - low.x) / (high.y - low.y)
            }.sorted()
            for pair in stride(from: 0, to: crossings.count - 1, by: 2) {
                // A column is inside when its centre lies in [left, right).
                let from = max(0, Int((crossings[pair] - centre).rounded(.up)))
                let to = min(width - 1, Int((crossings[pair + 1] - centre).rounded(.up)) - 1)
                if from <= to { result += (from...to).map { row * width + $0 } }
            }
        }
        return result
    }
}

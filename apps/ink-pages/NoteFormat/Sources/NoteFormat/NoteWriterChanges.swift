// Changes to the elements already on a page (#911): the marks the Manta's eraser and lasso leave on
// firmware 3.32.46, so the tablet's own eraser, lasso and undo history read the page as theirs. The
// marks were measured on the owner's reference notes of that firmware, by byte layout only, and the
// tool records' head words and ending on the public Manta sample
// `erase-n5-20260016-all-mechanisms.note` (format 20260016, `philips/supernote-typescript`,
// Apache-2.0, NOTICE.md): `docs/research/2026-11-note-format.md` › Element records.
import PortableFoundation

/// One change to elements already on a page, for `NoteWriter.change`.
public enum ElementChange: Sendable, Equatable {
    /// The stroke eraser drawn along `path`, in page pixels, over whole strokes: each stroke's
    /// record leaves the page.
    case erase(path: [CGPoint])
    /// The lasso drawn along `loop`, in page pixels, then its Delete: each stroke's record leaves
    /// the page.
    case delete(loop: [CGPoint])
    /// The eraser drawn along `path`, in page pixels, over part of each stroke or polygon: each one
    /// stays marked as cut, and the pieces it leaves and the eraser's record follow it.
    case eraseAlong(path: [CGPoint])
    /// The lasso's move of one text box by `dx` and `dy` whole page pixels: a copy at the new place
    /// comes last and the box's record leaves its place.
    case move(dx: Double, dy: Double)
    /// A new pen tone. Refused: not measured.
    case restyle(tone: Int)
    /// A text box's new text. Refused: not measured.
    case changeText(String)
}

/// What the eraser's record says besides its path: its role word, its operation, the element
/// numbers, as stored, that it acted on, and its outline's rings.
struct ToolMark: Equatable {
    let role: Int
    let operation: Int
    let names: [Int]
    let outline: [[CGPoint]]
}

extension NoteWriter {
    typealias Values = Registry.NotefileWriterByteEdit

    /// Writes `change` to the elements `records` of page `index` (from 0), each named by
    /// `PageElement.record`, as the tablet's own tool leaves it, and draws the layer again. Every old
    /// block keeps its bytes; the page points at a new element block, layer and page block.
    /// The result is read back before it counts (`readBack`).
    /// shortcut: only the measured marks: ink strokes erased or deleted whole, strokes and polygons cut, one
    /// text box moved, on a portrait Manta page; on a landscape Manta page of `measuredLandscape` and on a page of
    /// another model, ink strokes erased or deleted whole only (#923). A picture's, a text box's or a shape's
    /// erase or Delete, a move of anything else, a new tone and a new text are refused until a device round
    /// measures the tablet's marks.
    public static func change(
        _ file: NoteFile, page index: Int, records: [Int], _ change: ElementChange
    ) throws -> [UInt8] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        func refuse(_ reason: String) -> NoteFormatError { .badChange(page: index, reason: reason) }
        let write: Write? =
            switch change {
            case .erase, .delete: .removal
            case .eraseAlong: .cut
            case .move: .move
            case .restyle, .changeText: nil
            }
        if let write, let reason = unmeasured(write, on: file, page: index) { throw refuse(reason) }
        let (width, height) = drawnSize(file, page: index)
        guard !records.isEmpty, Set(records).count == records.count else {
            throw refuse("no element is named, or one is named twice")
        }
        func onPage(_ path: [CGPoint]) throws -> [CGPoint] {
            guard path.count >= 2,
                path.allSatisfy({ (0..<width).contains(Int($0.x)) && (0..<height).contains(Int($0.y)) })
            else { throw refuse("the tool's path needs two points or more, all on the page") }
            return path
        }
        let written: [UInt8]
        var removed: Set<Int> = []
        switch change {
        case .erase(let path), .delete(let path):
            _ = try onPage(path)
            written = try remove(file, page: index, records: records, refuse: refuse)
            removed = Set(records)
        case .eraseAlong(let path):
            written = try cut(file, page: index, records: records, along: try onPage(path), refuse: refuse)
        case .move(let dx, let dy):
            written = try moveTextBox(file, page: index, records: records, dx: dx, dy: dy, refuse: refuse)
        case .restyle:
            throw refuse("a new tone is not measured: what the tablet leaves in the file for it")
        case .changeText:
            throw refuse("a text box's new text is not measured: what the tablet leaves in the file for it")
        }
        return try readBack(
            written, from: file, page: index, named: Set(records), removed: removed, added: nil, refuse: refuse)
    }

    /// The whole-stroke erase and the lasso's Delete: the records leave the block, which keeps every
    /// other one's bytes and order, and the layer is drawn again without their ink.
    private static func remove(
        _ file: NoteFile, page index: Int, records: [Int], refuse: (String) -> NoteFormatError
    ) throws -> [UInt8] {
        let elements = try file.elements(page: index)
        let targets = try strokes(records, in: elements, of: file, page: index, refuse: refuse) { element in
            guard element.shape == nil else {
                throw refuse("element \(element.record + 1) is a shape, whose whole erase or Delete is not measured")
            }
        }
        let block = try elementBlock(file, page: index, refuse: refuse)
        let gone = Set(targets.map { $0.record + 1 })
        let kept = try ElementRecord.trails(block, page: index).filter { !gone.contains($0.number) }
        let elementsBlock = word(kept.count) + kept.flatMap { block[$0.range] }
        return try redrawn(file, page: index, without: targets, elements: elements, block: elementsBlock)
    }

    /// The live strokes `records` names, ink with an outline, on one layer and under no picture,
    /// text box or Heading; `check` refuses one whose marks are not measured.
    static func strokes(
        _ records: [Int], in elements: [PageElement], of file: NoteFile, page index: Int,
        refuse: (String) -> NoteFormatError, check: (PageElement) throws -> Void
    ) throws -> [PageElement] {
        let targets = try records.map { record in
            guard let element = elements.first(where: { $0.record == record }) else {
                throw refuse("element \(record + 1) is not on the page, or is erased or deleted already")
            }
            guard case .stroke = element.content else {
                throw refuse("element \(record + 1) is a picture or a text box, whose erase is not measured")
            }
            try check(element)
            guard element.outline != nil else { throw refuse("element \(record + 1) holds no outline") }
            return element
        }
        guard targets.allSatisfy({ $0.layer == targets[0].layer }) else {
            throw refuse("the elements are on two layers")
        }
        try requireNothingOver(targets.map(\.bounds), in: file, page: index, elements: elements, refuse: refuse)
        return targets
    }

    /// The bytes of page `index`'s element block.
    static func elementBlock(_ file: NoteFile, page index: Int, refuse: (String) -> NoteFormatError) throws -> [UInt8] {
        guard let address = file.pages[index].metadata.address(ElementRecord.key), address != 0 else {
            throw refuse("the page has no \(ElementRecord.key)")
        }
        return Array(try file.block(at: address))
    }

    /// The note with page `index`'s elements `block`, and its layer drawn again without the ink of
    /// `targets`: all of it, or with `area` only the pixels of it in `area`.
    static func redrawn(
        _ file: NoteFile, page index: Int, without targets: [PageElement], elements: [PageElement],
        block: [UInt8], only area: Set<Int>? = nil
    ) throws -> [UInt8] {
        let (width, height) = drawnSize(file, page: index)
        func refuse(_ reason: String) -> NoteFormatError { .badChange(page: index, reason: reason) }
        let layer = targets[0].layer
        let named = Set(targets.map(\.record))
        var pixels = try targets.flatMap { try inkPixels(of: $0, width: width, height: height) }
        if let area { pixels = pixels.filter(area.contains) }
        let remaining = elements.filter { $0.kind == .stroke && $0.layer == layer && !named.contains($0.record) }
        let key = layer == 0 ? NoteFile.mainLayer : "LAYER\(layer)"
        return try replaceLayer(
            file, page: index, key: key,
            edit: { layerPixels, width in
                try redraw(pixels, without: targets, under: remaining, into: &layerPixels, width: width, refuse: refuse)
            },
            append: { out in
                let at = out.count
                out += lengthPrefixed(block)
                return [(ElementRecord.key, String(at))]
            })
    }

    /// Refuses `boxes` under a picture, a text box or a Heading: their pixels are not the change's
    /// to clear.
    static func requireNothingOver(
        _ boxes: [CGRect], in file: NoteFile, page index: Int, elements: [PageElement],
        refuse: (String) -> NoteFormatError
    ) throws {
        let headings = try file.headings().filter { $0.page == index }.map {
            CGRect(x: $0.box.x, y: $0.box.y, width: $0.box.width, height: $0.box.height)
        }
        let over = elements.filter { $0.kind != .stroke }.map(\.bounds) + headings
        if boxes.contains(where: { box in over.contains { $0.intersects(box) } }) {
            throw refuse("the change lies under a picture, a text box or a Heading")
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
        // A piece of a cut stroke has no points: its outline is its ink.
        let drawn =
            element.points.isEmpty
            ? []
            : try PageDrawing.strokeCoverage(
                PenStroke(points: element.points, tone: tone, thickness: thickness), width: width, height: height)
        // Only the stroke's box, grown by its reach, is read: the drawing covers nothing outside it.
        let box = element.bounds.insetBy(dx: -CGFloat(inkReach), dy: -CGFloat(inkReach))
        let rows = max(0, Int(box.minY))...min(height - 1, Int(box.maxY.rounded(.up)))
        let columns = max(0, Int(box.minX))...min(width - 1, Int(box.maxX.rounded(.up)))
        var pixels: Set<Int> =
            drawn.isEmpty
            ? [] : Set(rows.flatMap { row in columns.map { row * width + $0 } }.filter { drawn[$0] >= halfCoverage })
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

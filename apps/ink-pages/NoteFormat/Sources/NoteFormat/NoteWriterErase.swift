// The Manta's eraser over part of a stroke or a polygon (#911), as firmware 3.32.46 writes it on the
// owner's reference notes, measured by byte layout only: `docs/research/2026-11-note-format.md` ›
// Element records. The cut element keeps its record with the status -4; each piece left is a copy
// of its record with no points and its own outline, right after it; the eraser's record comes last.
import PortableFoundation

extension NoteWriter {
    /// One element the eraser cuts: its record, the element whose pieces it leaves (itself, or the
    /// one a piece was cut from), the erasers that made that piece, and the parts of ink left.
    private struct Cut {
        let element: PageElement
        let record: [UInt8]
        let layout: RecordLayout
        let original: Int
        let erasers: [Int]
        let parts: [[Int]]
    }

    /// Cuts `records` along `path`: see `ElementChange.eraseAlong`.
    /// shortcut: the eraser is `Values.eraserWidth` wide, where the tablet's follows the pen's
    /// pressure; its outline and the pieces' are traced on whole pixels, where the tablet's are on
    /// quarter pixels. Trace them finer when a device round shows the lasso missing a piece.
    static func cut(
        _ file: NoteFile, page index: Int, records: [Int], along path: [CGPoint], refuse: (String) -> NoteFormatError
    ) throws -> [UInt8] {
        let (width, height) = file.pageSize
        let elements = try file.elements(page: index)
        let targets = try strokes(records, in: elements, of: file, page: index, refuse: refuse) { element in
            guard element.shape == nil || element.shape == .polygon else {
                throw refuse(
                    "element \(element.record + 1) is a line, a circle or an ellipse, whose cut is not measured")
            }
        }
        let mark = Values.eraserMark
        let eraser = PenStroke(
            points: path, tone: mark[ToolWord.colour], thickness: mark[ToolWord.thickness], pen: mark[ToolWord.pen],
            layer: targets[0].layer)
        let area = try eraserArea(
            PenStroke(points: path, thickness: Values.eraserWidth), width: width, height: height)
        try requireNoOtherStroke(under: area, of: targets, in: elements, width: width, height: height, refuse: refuse)

        var block = try elementBlock(file, page: index, refuse: refuse)
        let trails = try ElementRecord.trails(block, page: index)
        let cuts = try targets.map { target in
            try left(of: target, by: area, block: block, trails: trails, page: index, refuse: refuse)
        }
        // The eraser takes the next number; the pieces the ones after it, the last found first.
        let first = (trails.map(\.number).max() ?? 0) + 1
        // Two crossing strokes' parts may start on one pixel: the named order settles it.
        let found = cuts.indices.flatMap { cut in
            cuts[cut].parts.enumerated().map { (start: $0.element[0], cut: cut, part: $0.offset) }
        }
        .sorted { ($0.start, $0.cut, $0.part) < ($1.start, $1.cut, $1.part) }
        var numbers: [Int: [Int]] = [:]
        for (order, part) in found.enumerated() { numbers[part.cut, default: []].append(first + found.count - order) }
        var pieces: [Int: [(number: Int, bytes: [UInt8])]] = [:]
        for (place, cut) in cuts.enumerated() {
            // `found` lists a cut's parts in the order they start, as `numbers` does.
            for (part, number) in zip(cut.parts, numbers[place] ?? []) {
                let piece = try self.piece(of: cut, part: part, number: number, eraser: first, width: width)
                pieces[cut.original, default: []].append((number, piece))
            }
        }
        let gone = Set(cuts.filter { $0.original != $0.element.record + 1 }.map { $0.element.record + 1 })
        let marked = Set(cuts.map(\.original))
        for trail in trails where marked.contains(trail.number) {
            block.replaceSubrange(
                trail.statusAt..<(trail.statusAt + NoteFile.wordSize), with: word(Values.partlyErasedStatus))
        }
        // Every record in its place but the pieces cut again; after each cut element, its pieces in
        // the order of their numbers, the earlier ones too.
        let parents = try trails.map { trail in
            try RecordLayout.piece(Array(block[trail.range]), page: index).map(\.parent)
        }
        let read = Set(elements.map { $0.record + 1 })
        let reach = areaBox(area, width: width)
        for (trail, parent) in zip(trails, parents) where !gone.contains(trail.number) {
            guard let parent else { continue }
            // The reader skips a shape's pieces (kind `others` with a shape's document name), so they
            // are not checked as strokes are; the tablet's eraser would cut one under it.
            if !read.contains(trail.number),
                try RecordLayout.box(Array(block[trail.range]), page: index).intersects(reach)
            {
                throw refuse("a piece of a cut shape lies under the eraser, and the reader does not read those yet")
            }
            if marked.contains(parent) { pieces[parent, default: []].append((trail.number, Array(block[trail.range]))) }
        }
        var kept: [[UInt8]] = []
        for (trail, parent) in zip(trails, parents) where !gone.contains(trail.number) {
            if let parent, marked.contains(parent) { continue }
            kept.append(Array(block[trail.range]))
            if let own = pieces.removeValue(forKey: trail.number) {
                kept += own.sorted { $0.number < $1.number }.map(\.bytes)
            }
        }
        guard pieces.isEmpty else { throw refuse("a cut piece's element is not on the page") }
        let cutNumbers = cuts.map { $0.element.record + 1 }.sorted()
        let tool = ToolMark(
            role: mark[ToolWord.role], operation: mark[ToolWord.operation],
            names: cutNumbers.map { -$0 } + numbers.values.joined().sorted(),
            outline: try eraserOutline(area, width: width, refuse: refuse))
        kept.append(lengthPrefixed(StrokeRecord.bytes(eraser, page: index + 1, number: first, tool: tool)))
        let elementsBlock = word(kept.count) + kept.joined()
        return try redrawn(file, page: index, without: targets, elements: elements, block: elementsBlock, only: area)
    }

    /// The tool words of the registry's `eraserMark`: pen, colour, width, role and operation.
    enum ToolWord {
        static let (pen, colour, thickness, role, operation) = (0, 1, 2, 3, 4)
    }

    /// The pixels the eraser covers along its path.
    private static func eraserArea(_ eraser: PenStroke, width: Int, height: Int) throws -> Set<Int> {
        let coverage = try PageDrawing.strokeCoverage(eraser, width: width, height: height)
        let reach = StrokeRecord.half(eraser) + 1
        let xs = eraser.points.map(\.x)
        let ys = eraser.points.map(\.y)
        let rows = max(0, Int(ys.min() ?? 0) - reach)...min(height - 1, Int(ys.max() ?? 0) + reach)
        let columns = max(0, Int(xs.min() ?? 0) - reach)...min(width - 1, Int(xs.max() ?? 0) + reach)
        return Set(rows.flatMap { row in columns.map { row * width + $0 } }.filter { coverage[$0] >= halfCoverage })
    }

    /// The eraser's outline: one ring with no hole, as every measured eraser record holds.
    private static func eraserOutline(
        _ area: Set<Int>, width: Int, refuse: (String) -> NoteFormatError
    ) throws -> [[CGPoint]] {
        let parts = PixelRings.parts(area, width: width)
        guard parts.count == 1, let rings = parts.first.map({ PixelRings.rings($0, width: width) }), rings.count == 1
        else { throw refuse("an eraser path that closes on itself is not measured") }
        return rings
    }

    /// The box of `area`'s pixels, grown by one.
    private static func areaBox(_ area: Set<Int>, width: Int) -> CGRect {
        let columns = area.map { $0 % width }
        let rows = area.map { $0 / width }
        let (left, top) = (columns.min() ?? 0, rows.min() ?? 0)
        return CGRect(x: left, y: top, width: (columns.max() ?? 0) - left + 1, height: (rows.max() ?? 0) - top + 1)
            .insetBy(dx: -1, dy: -1)
    }

    /// Refuses a stroke the eraser covers that `targets` does not name: the tablet's eraser would cut
    /// it too.
    private static func requireNoOtherStroke(
        under area: Set<Int>, of targets: [PageElement], in elements: [PageElement], width: Int, height: Int,
        refuse: (String) -> NoteFormatError
    ) throws {
        let named = Set(targets.map(\.record))
        let box = areaBox(area, width: width)
        for element in elements where element.kind == .stroke && element.layer == targets[0].layer {
            guard !named.contains(element.record), element.bounds.intersects(box), let outline = element.outline
            else { continue }
            if OutlineFill.pixels(outline, width: width, height: height).contains(where: area.contains) {
                throw refuse("element \(element.record + 1) is under the eraser too, and the tablet's eraser cuts it")
            }
        }
    }

    /// What the eraser leaves of `target`.
    private static func left(
        of target: PageElement, by area: Set<Int>, block: [UInt8],
        trails: [(range: Range<Int>, number: Int, statusAt: Int)], page: Int, refuse: (String) -> NoteFormatError
    ) throws -> Cut {
        let (width, height) = StrokeRecord.mantaPage
        let number = target.record + 1
        guard let trail = trails.first(where: { $0.number == number }), let outline = target.outline else {
            throw refuse("element \(number) has no record")
        }
        let record = Array(block[trail.range])
        let layout = try RecordLayout(record, page: page)
        // The measured records: no operation and ten zero bytes before the outline.
        guard layout.word(layout.trail + NoteFile.wordSize) == 0,
            record[layout.ten..<layout.rings].allSatisfy({ $0 == 0 })
        else { throw refuse("element \(number)'s record is not of the kind whose cut is measured") }
        let inside = OutlineFill.pixels(outline, width: width, height: height)
        let left = Set(inside.filter { !area.contains($0) })
        guard left.count < Set(inside).count else { throw refuse("the eraser does not touch element \(number)") }
        guard !left.isEmpty else {
            throw refuse("the eraser takes all of element \(number): the stroke eraser removes a whole one")
        }
        // A piece's pieces name the element it was cut from, and the erasers before.
        let original: Int
        let erasers: [Int]
        if let piece = try RecordLayout.piece(record, page: page) {
            (original, erasers) = (piece.parent, piece.erasers)
        } else {
            (original, erasers) = (number, [])
        }
        return Cut(
            element: target, record: record, layout: layout, original: original, erasers: erasers,
            parts: PixelRings.parts(left, width: width))
    }

    /// The record of one piece: `cut`'s record with the kind `others`, the part's box, no points, its
    /// own number and outline, the cut element as its parent and the erasers that made it.
    private static func piece(of cut: Cut, part: [Int], number: Int, eraser: Int, width: Int) throws -> [UInt8] {
        let record = cut.record
        let layout = cut.layout
        var head = Array(record[NoteFile.wordSize..<layout.points])
        func put(_ bytes: [UInt8], at offset: Int) {
            head.replaceSubrange((offset - NoteFile.wordSize)..<(offset - NoteFile.wordSize + bytes.count), with: bytes)
        }
        let kind = Array(StrokeRecord.kind.utf8)
        put(kind + [UInt8](repeating: 0, count: StrokeRecord.nameLength - kind.count), at: ElementRecord.kindName)
        let columns = part.map { $0 % width }
        let rows = part.map { $0 / width }
        let corners = RecordLayout.self
        for (offset, value) in [
            (corners.left, columns.min() ?? 0), (corners.top, rows.min() ?? 0), (corners.right, columns.max() ?? 0),
            (corners.bottom, rows.max() ?? 0),
        ] {
            put(word(value), at: ElementRecord.box + offset * NoteFile.wordSize)
        }
        var out = head
        // No points, and no pressure, angle, draw flag or smoothed point; then the trail: drawn, the
        // cut element's operation, the piece's number and the cut element's fixed words.
        for _ in 0..<RecordLayout.emptyCounts { out += word(0) }
        out += word(0)
        out += record[layout.trailWord(RecordLayout.operationWord)..<layout.trailWord(RecordLayout.numberWord)]
        out += word(number)
        out += record[layout.trailWord(RecordLayout.numberWord + 1)..<(layout.trail + ElementRecord.outlineAfterTrail)]
        out += word(0)
        out += [UInt8](repeating: 0, count: ElementRecord.outlineGap)
        out += StrokeRecord.rings(PixelRings.rings(part, width: width))
        out += word(cut.original)
        out += record[(layout.parent + NoteFile.wordSize)..<layout.list]
        out += word(cut.erasers.count + 1) + (cut.erasers + [eraser]).flatMap(word)
        out += record[layout.tail...]
        return lengthPrefixed(out)
    }
}

/// The places of a raw record's parts, from its length word: its points, its trail status, the ten
/// bytes before its outline, its rings, their links, its parent's number, its erasers' list and
/// what follows (#911, `docs/research/2026-11-note-format.md` › Element records).
struct RecordLayout {
    let bytes: [UInt8]
    let points: Int, trail: Int, ten: Int, rings: Int, links: Int, parent: Int, list: Int, tail: Int

    init(_ record: [UInt8], page: Int) throws {
        bytes = record
        let reader = ElementRecord.Reader(bytes: record, page: page)
        func items(_ at: Int, _ size: Int) throws -> Int {
            let count = try reader.word(at: at)
            guard count <= (record.count - at - NoteFile.wordSize) / size else {
                throw reader.failure("an array of a record runs past it")
            }
            return count
        }
        points = try reader.pointsStart(number: 0)
        trail = try reader.trail(
            after: points + NoteFile.wordSize + items(points, ElementRecord.pointLength) * ElementRecord.pointLength
        ).at
        let names = trail + ElementRecord.outlineAfterTrail
        ten = names + NoteFile.wordSize * (1 + (try items(names, NoteFile.wordSize)))
        rings = ten + ElementRecord.outlineGap
        var at = rings + NoteFile.wordSize
        for _ in 0..<(try items(rings, NoteFile.wordSize)) {
            at += NoteFile.wordSize + (try items(at, ElementRecord.pointLength)) * ElementRecord.pointLength
        }
        links = at
        let ringLinks = Self.linkWords * NoteFile.wordSize
        parent = links + NoteFile.wordSize + ringLinks * (try items(links, ringLinks))
        list = parent + NoteFile.wordSize + Self.afterParent
        tail = list + NoteFile.wordSize * (1 + (try items(list, NoteFile.wordSize)))
        guard tail <= record.count else { throw reader.failure("a record ends inside its outline") }
    }

    /// The box's words from `ElementRecord.box`: its left, top, right and bottom edges; the two
    /// words between are the centre.
    static let (left, top, right, bottom) = (0, 1, 4, 5)
    /// The words of a ring's links: the next ring, the previous one, the first hole and the parent.
    static let linkWords = 4
    /// The bytes between the parent's number and the erasers' list: a double of 1, a zero byte and a
    /// zero word.
    static let afterParent = 13
    /// The point count and the five arrays' counts after it.
    static let emptyCounts = 6
    /// The trail's words after its status: the operation, then the element number.
    static let (operationWord, numberWord) = (1, 2)

    func word(_ at: Int) -> Int { NoteFile.word(bytes, at: at) }

    /// The place of the trail's word `index`.
    func trailWord(_ index: Int) -> Int { trail + index * NoteFile.wordSize }

    /// The box a record stores, in page pixels.
    static func box(_ record: [UInt8], page: Int) throws -> CGRect {
        let reader = ElementRecord.Reader(bytes: record, page: page)
        let edge = { (word: Int) in try reader.place(at: ElementRecord.box + word * NoteFile.wordSize) }
        let (left, top, right, bottom) = (
            try edge(Self.left), try edge(Self.top), try edge(Self.right), try edge(Self.bottom)
        )
        return CGRect(x: left, y: top, width: right - left + 1, height: bottom - top + 1)
    }

    /// The parent and the erasers of a piece of a cut element, a record with no points and a parent;
    /// nil for any other record.
    static func piece(_ record: [UInt8], page: Int) throws -> (parent: Int, erasers: [Int])? {
        let reader = ElementRecord.Reader(bytes: record, page: page)
        guard try reader.word(at: try reader.pointsStart(number: 0)) == 0 else { return nil }
        let layout = try RecordLayout(record, page: page)
        let parent = Int(try reader.signed(at: layout.parent))
        guard parent > 0 else { return nil }
        let count = layout.word(layout.list)
        return (parent, (0..<count).map { layout.word(layout.list + NoteFile.wordSize * (1 + $0)) })
    }
}

/// The rings around a set of pixels, traced along the pixels' edges, as the tablet traces a cut
/// stroke's pieces and an eraser's outline (#911).
enum PixelRings {
    /// The parts of `pixels` (indices row by row on a page `width` wide) whose pixels touch side to
    /// side, each as its pixels, and in the order a scan row by row, left to right, finds them.
    static func parts(_ pixels: Set<Int>, width: Int) -> [[Int]] {
        var left = pixels
        var parts: [[Int]] = []
        for start in pixels.sorted() where left.contains(start) {
            var part: [Int] = []
            var next = [start]
            left.remove(start)
            while let pixel = next.popLast() {
                part.append(pixel)
                let column = pixel % width
                let around = [
                    column > 0 ? pixel - 1 : nil, column < width - 1 ? pixel + 1 : nil, pixel - width, pixel + width,
                ]
                for neighbour in around.compactMap({ $0 }) where left.remove(neighbour) != nil {
                    next.append(neighbour)
                }
            }
            parts.append(part.sorted())
        }
        return parts
    }

    /// The rings of one part: its outer edge first, then each hole, in page pixels at the pixels'
    /// corners, with no point where the edge runs straight on and none repeated at the end.
    static func rings(_ part: [Int], width: Int) -> [[CGPoint]] {
        let inside = Set(part)
        let span = width + 1
        // Each side of a pixel on the edge, the pixel on its right as it runs: corner to corner,
        // with the pixel it belongs to.
        var edges: [(from: Int, to: Int, pixel: Int)] = []
        for pixel in part {
            let (column, row) = (pixel % width, pixel / width)
            let (topLeft, topRight) = (row * span + column, row * span + column + 1)
            let (bottomLeft, bottomRight) = (topLeft + span, topRight + span)
            if !inside.contains(pixel - width) { edges.append((topLeft, topRight, pixel)) }
            if column == width - 1 || !inside.contains(pixel + 1) { edges.append((topRight, bottomRight, pixel)) }
            if !inside.contains(pixel + width) { edges.append((bottomRight, bottomLeft, pixel)) }
            if column == 0 || !inside.contains(pixel - 1) { edges.append((bottomLeft, topLeft, pixel)) }
        }
        var leaving: [Int: [Int]] = [:]
        for (index, edge) in edges.enumerated() { leaving[edge.from, default: []].append(index) }
        var used = [Bool](repeating: false, count: edges.count)
        var rings: [[CGPoint]] = []
        // The first edge is the top of the part's first pixel, on its outer edge.
        for start in edges.indices where !used[start] {
            var corners: [Int] = []
            var edge = start
            while !used[edge] {
                used[edge] = true
                corners.append(edges[edge].from)
                let choices = leaving[edges[edge].to] ?? []
                // Where two pixels touch at a corner only, the edge stays with its own pixel.
                guard
                    let next = choices.first(where: { !used[$0] && edges[$0].pixel == edges[edge].pixel })
                        ?? choices.first(where: { !used[$0] })
                else { break }
                edge = next
            }
            rings.append(straightened(corners, span: span))
        }
        return rings
    }

    /// `corners` without the ones where the edge runs straight on, as points.
    private static func straightened(_ corners: [Int], span: Int) -> [CGPoint] {
        let points = corners.map { (x: $0 % span, y: $0 / span) }
        return points.indices.compactMap { index in
            let (before, point) = (points[(index + points.count - 1) % points.count], points[index])
            let after = points[(index + 1) % points.count]
            let straight = (before.x == point.x && point.x == after.x) || (before.y == point.y && point.y == after.y)
            return straight ? nil : CGPoint(x: point.x, y: point.y)
        }
    }
}

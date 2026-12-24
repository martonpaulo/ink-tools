import Foundation
import Testing

@testable import NoteFormat

/// A partial erase (#911): the marks the Manta's eraser leaves on firmware 3.32.46 where it cuts a
/// stroke or a shape, measured on the owner's reference notes (private; only their byte layout is
/// in `docs/research/2026-11-note-format.md` › Element records). Every note here is synthetic.
@Suite struct PartialEraseTests {
    /// The eraser's path across the middle of `ElementChangeTests.first`, the line at y 800 from x
    /// 400 to 970, away from the second stroke at x 700.
    static let cut = [CGPoint(x: 600, y: 770), CGPoint(x: 600, y: 830)]

    static func erased(
        _ file: NoteFile, page: Int = 1, records: [Int], along path: [CGPoint] = cut
    ) throws -> NoteFile {
        try NoteFile(bytes: try NoteWriter.change(file, page: page, records: records, .eraseAlong(path: path)))
    }

    static func line(in file: NoteFile) throws -> PageElement {
        try #require(try file.elements(page: 1).first { ElementChangeTests.starts($0, ElementChangeTests.first) })
    }

    /// The records of `raw` whose parent is `number`: the pieces of that element.
    static func pieces(of number: Int, in raw: RawRecords) -> [RecordSections] {
        raw.records.map(\.sections).filter { $0.pointCount == 0 && $0.parent == number }
    }

    // MARK: - The marks

    /// The cut stroke keeps its record and its place with the status -4; its pieces follow it in
    /// the order of their numbers, and the eraser's record comes last, numbered first.
    @Test func theCutStrokeStaysAndItsPiecesFollowIt() throws {
        let before = try ElementChangeTests.inked()
        let target = try Self.line(in: before)
        let after = try Self.erased(before, records: [target.record])
        let old = try RawRecords(before, page: 1)
        let new = try RawRecords(after, page: 1)
        let number = target.record + 1
        let highest = try #require(old.records.map(\.number).max())
        let cut = try #require(new.records.first { $0.number == number })
        #expect(cut.status == -4)
        #expect(cut.withoutStatus == (try #require(old.records.first { $0.number == number })).withoutStatus)
        // Numbers: the eraser takes the next one, its pieces the ones after it.
        let eraser = try #require(new.records.last)
        #expect(eraser.number == highest + 1)
        let pieces = Self.pieces(of: number, in: new)
        #expect(pieces.map(\.number) == [highest + 2, highest + 3])
        // Order: the cut stroke, its pieces, the other stroke, the eraser.
        let order = new.records.map(\.number)
        let at = try #require(order.firstIndex(of: number))
        #expect(Array(order[(at + 1)...(at + 2)]) == pieces.map(\.number))
        #expect(new.records.count == old.records.count + 3)
        // The tablet numbers the pieces in the opposite order to where they start, top row first,
        // then left: the right piece first.
        let right = try #require(try after.elements(page: 1).first { $0.record == highest + 1 })
        #expect(right.bounds.minX > 600)
    }

    /// A piece is the cut stroke's record with its own box, no points and its own outline; it names
    /// the cut stroke as its parent and the eraser that made it.
    @Test func eachPieceIsTheStrokesRecordWithItsOwnOutline() throws {
        let before = try ElementChangeTests.inked()
        let target = try Self.line(in: before)
        let after = try Self.erased(before, records: [target.record])
        let original = try #require(try RawRecords(before, page: 1).records.first { $0.number == target.record + 1 })
            .sections
        let new = try RawRecords(after, page: 1)
        let eraser = try #require(new.records.last).number
        let pieces = Self.pieces(of: original.number, in: new)
        #expect(pieces.count == 2)
        for piece in pieces {
            #expect(piece.headWithoutBoxOrKind == original.headWithoutBoxOrKind)
            #expect(piece.kind == "others")
            #expect(piece.pointCount == 0 && piece.arrayCounts == [0, 0, 0, 0, 0])
            #expect(piece.status == 0 && piece.operation == original.operation)
            #expect(piece.trailTail == original.trailTail)
            #expect(piece.names.isEmpty && piece.tenBytes == [UInt8](repeating: 0, count: 10))
            #expect(piece.ringCount == 1 && piece.links == [[-1, -1, -1, -1]])
            #expect(piece.erasers == [eraser])
            #expect(piece.tail == original.tail)
        }
        // The reader gives the pieces as ink, each on its side of the cut, and not the cut stroke.
        let elements = try after.elements(page: 1)
        #expect(!elements.contains { $0.record == target.record })
        let read = elements.filter { piece in pieces.contains { $0.number == piece.record + 1 } }
        #expect(read.count == 2 && read.allSatisfy { $0.kind == .stroke && $0.outline != nil })
        #expect(read.contains { $0.bounds.maxX < 600 } && read.contains { $0.bounds.minX > 600 })
    }

    /// The eraser's record: the eraser's path in the layout of the tablet's own, its outline, and
    /// the numbers of what it cut, negative, then of the pieces it left.
    @Test func theEraserRecordNamesTheCutStrokeThenItsPieces() throws {
        let before = try ElementChangeTests.inked()
        let target = try Self.line(in: before)
        let new = try RawRecords(try Self.erased(before, records: [target.record]), page: 1)
        let eraser = try #require(new.records.last)
        #expect(eraser.mark == Mark(pen: 16, colour: 255, thickness: 2500, role: -1, operation: 602))
        let sections = eraser.sections
        let pieces = Self.pieces(of: target.record + 1, in: new).map(\.number)
        #expect(sections.names == [-(target.record + 1)] + pieces)
        #expect(sections.tenBytes == [UInt8](repeating: 0, count: 10))
        #expect(sections.ringCount == 1 && sections.links == [[-1, -1, -1, -1]])
        #expect(sections.parent == -1 && sections.erasers.isEmpty)
        #expect(sections.pointCount == Self.cut.count && sections.arrayCounts == [2, 2, 2, 0, 0])
        // The head words of the tablet's tools and its record end.
        let head = stride(from: 16, to: 32, by: 4).map(sections.signed)
        #expect(head == Registry.NotefileWriterByteEdit.toolHead)
        // The tablet's tool ending, and one zero byte more on the Manta's eraser.
        let end = Registry.NotefileWriterByteEdit.toolRecordEnd.flatMap(NoteWriter.word) + [0]
        #expect(Array(sections.bytes.suffix(end.count)) == end)
    }

    /// The ink under the eraser leaves the layer; the pieces' ink and every other pixel stay.
    @Test func theInkUnderTheEraserLeavesTheLayer() throws {
        let before = try ElementChangeTests.inked()
        let target = try Self.line(in: before)
        let after = try Self.erased(before, records: [target.record])
        let old = try ElementChangeTests.mainLayer(before, page: 1)
        let new = try ElementChangeTests.mainLayer(after, page: 1)
        let changed = old.indices.filter { old[$0] != new[$0] }
        #expect(!changed.isEmpty)
        #expect(changed.allSatisfy { new[$0] == RattaRLE.Grey.transparent })
        // Only pixels near the cut change, and the stroke's ink on either side stays.
        #expect(changed.allSatisfy { abs($0 % 1920 - 600) <= 10 })
        #expect(old[800 * 1920 + 500] != RattaRLE.Grey.transparent && new[800 * 1920 + 500] == old[800 * 1920 + 500])
        #expect(new[800 * 1920 + 600] == RattaRLE.Grey.transparent)
    }

    /// A piece cut again leaves the block; its own pieces name the first stroke as their parent, and
    /// both erasers.
    @Test func aPieceCutAgainLeavesTheBlock() throws {
        let before = try ElementChangeTests.inked()
        let target = try Self.line(in: before)
        let once = try Self.erased(before, records: [target.record])
        let right = try #require(try once.elements(page: 1).first { $0.bounds.minX > 600 && $0.points.isEmpty })
        let twice = try Self.erased(
            once, records: [right.record], along: [CGPoint(x: 850, y: 770), CGPoint(x: 850, y: 830)])
        let first = try RawRecords(once, page: 1)
        let second = try RawRecords(twice, page: 1)
        let number = target.record + 1
        #expect(!second.records.contains { $0.number == right.record + 1 })
        #expect(
            second.records.first { $0.number == number }?.bytes == first.records.first { $0.number == number }?.bytes)
        let firstEraser = try #require(first.records.last).number
        let secondEraser = try #require(second.records.last)
        let pieces = Self.pieces(of: number, in: second)
        let new = pieces.filter { $0.erasers == [firstEraser, secondEraser.number] }
        #expect(pieces.count == 3 && new.count == 2)
        #expect(secondEraser.sections.names == [-(right.record + 1)] + new.map(\.number))
        // The pieces of the stroke follow it in the order of their numbers.
        let order = second.records.map(\.number)
        let at = try #require(order.firstIndex(of: number))
        #expect(Array(order[(at + 1)...(at + 3)]) == pieces.map(\.number).sorted())
        #expect(NoteCheck.problem(in: twice) == nil)
    }

    /// One gesture across two strokes cuts both: the eraser names both, then every piece.
    @Test func oneGestureCutsTwoStrokes() throws {
        let before = try ElementChangeTests.inked()
        let elements = try before.elements(page: 1)
        let records = elements.map(\.record)
        #expect(records.count == 2)
        let after = try Self.erased(
            before, records: records, along: [CGPoint(x: 690, y: 800), CGPoint(x: 710, y: 800)])
        let new = try RawRecords(after, page: 1)
        let eraser = try #require(new.records.last)
        let pieces = records.flatMap { Self.pieces(of: $0 + 1, in: new) }.map(\.number).sorted()
        #expect(pieces.count == 4)
        #expect(eraser.sections.names == records.map { -($0 + 1) } + pieces)
    }

    /// A shape is cut the same way: its pieces are ink, kind `others`, and copy the rest of its record.
    @Test func aShapeIsCutTheSameWay() throws {
        let file = try StrokeWriterTests.note("shapes-tablet.note")
        let shape = try #require(try file.elements(page: 0).first { $0.shape == .polygon })
        let left = shape.bounds.minX
        let after = try Self.erased(
            file, page: 0, records: [shape.record],
            along: [CGPoint(x: left - 20, y: shape.bounds.midY), CGPoint(x: left + 20, y: shape.bounds.midY)])
        let old = try RawRecords(file, page: 0)
        let new = try RawRecords(after, page: 0)
        let original = try #require(old.records.first { $0.number == shape.record + 1 }).sections
        #expect(new.records.first { $0.number == shape.record + 1 }?.status == -4)
        let pieces = Self.pieces(of: original.number, in: new)
        // The frame cut once on its left side is one piece, with no hole.
        #expect(pieces.count == 1)
        for piece in pieces {
            #expect(piece.kind == "others" && original.kind == "GEO_polygon")
            #expect(piece.headWithoutBoxOrKind == original.headWithoutBoxOrKind)
            #expect(piece.tail == original.tail)
            #expect(piece.ringCount == 1)
        }
        #expect(NoteCheck.problem(in: after) == nil)
        // The piece is read as ink: a stroke cut over it alone is refused, as the tablet's eraser
        // would cut the piece too.
        let across = PenStroke(points: [
            CGPoint(x: left - 30, y: shape.bounds.midY + 60), CGPoint(x: left + 30, y: shape.bounds.midY + 60),
        ])
        let inked = try NoteFile(bytes: try NoteWriter.addStrokes(after, page: 0, strokes: [across]))
        let stroke = try #require(try inked.elements(page: 0).last).record
        let refusal = #expect(throws: NoteFormatError.self) {
            try NoteWriter.change(
                inked, page: 0, records: [stroke],
                .eraseAlong(path: [
                    CGPoint(x: left - 2, y: shape.bounds.midY + 40), CGPoint(x: left - 2, y: shape.bounds.midY + 80),
                ]))
        }
        #expect(
            refusal?.description.contains("under the eraser too") == true, "\(refusal?.description ?? "no refusal")")
    }

    /// The polygon of `shapes-tablet.note` cut across its middle, from left to right: its frame is
    /// left as two pieces, the top and the bottom.
    static func cutPolygon() throws -> (before: NoteFile, after: NoteFile, shape: PageElement) {
        let file = try StrokeWriterTests.note("shapes-tablet.note")
        let shape = try #require(try file.elements(page: 0).first { $0.shape == .polygon })
        let after = try erased(
            file, page: 0, records: [shape.record],
            along: [
                CGPoint(x: shape.bounds.minX - 20, y: shape.bounds.midY),
                CGPoint(x: shape.bounds.maxX + 20, y: shape.bounds.midY),
            ])
        return (file, after, shape)
    }

    /// The pieces of a cut shape are read as ink (#993), each with its own frame and number, the
    /// shape's tone and width, and an outline.
    @Test func aCutShapesPiecesAreReadAsInk() throws {
        let (_, after, shape) = try Self.cutPolygon()
        let read = try after.readElements(page: 0)
        #expect(!read.skipped.contains { $0.kind == "others" })
        #expect(!read.elements.contains { $0.record == shape.record })
        let numbers = Set(Self.pieces(of: shape.record + 1, in: try RawRecords(after, page: 0)).map(\.number))
        let pieces = read.elements.filter { numbers.contains($0.record + 1) }
        #expect(pieces.count == 2 && numbers.count == 2)
        for piece in pieces {
            #expect(piece.kind == .stroke && piece.shape == nil && piece.points.isEmpty)
            #expect(piece.content == shape.content && piece.layer == shape.layer)
            #expect(piece.outline != nil)
            #expect(shape.bounds.insetBy(dx: -2, dy: -2).contains(piece.bounds))
        }
        let (top, bottom) = (
            pieces.map(\.bounds).min { $0.minY < $1.minY }, pieces.map(\.bounds).max { $0.minY < $1.minY }
        )
        #expect(try #require(top).maxY < shape.bounds.midY && shape.bounds.midY < (try #require(bottom)).minY)
    }

    /// A piece of a cut shape is cut again as a piece of a stroke is: it leaves the block, and its
    /// pieces name the shape and both erasers (#993).
    @Test func aPieceOfACutShapeIsCutAgain() throws {
        let (_, once, shape) = try Self.cutPolygon()
        let first = try RawRecords(once, page: 0)
        let numbers = Set(Self.pieces(of: shape.record + 1, in: first).map(\.number))
        let top = try #require(
            try once.elements(page: 0).filter { numbers.contains($0.record + 1) }.min {
                $0.bounds.minY < $1.bounds.minY
            })
        let twice = try Self.erased(
            once, page: 0, records: [top.record],
            along: [
                CGPoint(x: top.bounds.midX, y: top.bounds.minY - 20),
                CGPoint(x: top.bounds.midX, y: top.bounds.minY + 20),
            ])
        let second = try RawRecords(twice, page: 0)
        #expect(!second.records.contains { $0.number == top.record + 1 })
        let firstEraser = try #require(first.records.last).number
        let eraser = try #require(second.records.last)
        let new = Self.pieces(of: shape.record + 1, in: second).filter { $0.erasers == [firstEraser, eraser.number] }
        #expect(new.count == 2)
        #expect(eraser.sections.names == [-(top.record + 1)] + new.map(\.number).sorted())
        #expect(NoteCheck.problem(in: twice) == nil)
        let read = Set(try twice.elements(page: 0).map { $0.record + 1 })
        #expect(new.allSatisfy { read.contains($0.number) })
    }

    // MARK: - The proof

    @Test func aPartlyErasedNotePassesTheNoteCheck() throws {
        let before = try ElementChangeTests.inked()
        let after = try Self.erased(before, records: [try Self.line(in: before).record])
        ElementChangeTests.expectOnly(page: 1, changedFrom: before, to: after)
    }

    // MARK: - What is refused

    /// A path that misses the stroke, one that takes all of it, and one over a stroke it does not
    /// name: the tablet's marks for these are not measured, or the tablet would cut the other one too.
    @Test func anEraseThatMissesTakesAllOrCutsAnotherIsRefused() throws {
        let before = try ElementChangeTests.inked()
        let target = try Self.line(in: before).record
        let small = try NoteFile(
            bytes: try NoteWriter.addStrokes(
                before, page: 1,
                strokes: [PenStroke(points: [CGPoint(x: 1000, y: 1500), CGPoint(x: 1003, y: 1500)], thickness: 200)]))
        let dot = try #require(try small.elements(page: 1).last).record
        let cases: [(NoteFile, Int, [CGPoint], String)] = [
            (before, target, [CGPoint(x: 600, y: 1500), CGPoint(x: 600, y: 1560)], "does not touch"),
            (small, dot, [CGPoint(x: 995, y: 1500), CGPoint(x: 1010, y: 1500)], "all of"),
            (before, target, [CGPoint(x: 690, y: 800), CGPoint(x: 710, y: 800)], "under the eraser"),
        ]
        for (file, record, path, words) in cases {
            let refusal = #expect(throws: NoteFormatError.self) {
                try NoteWriter.change(file, page: 1, records: [record], .eraseAlong(path: path))
            }
            #expect(refusal?.description.contains(words) == true, "\(refusal?.description ?? "no refusal")")
        }
    }

    /// The shapes whose cut is not measured, and a picture or a text box.
    @Test func anUnmeasuredElementIsRefused() throws {
        let shapes = try StrokeWriterTests.note("shapes-tablet.note")
        let content = try StrokeWriterTests.note("content.note")
        let others: [(NoteFile, PageElement)] =
            try shapes.elements(page: 0).filter { $0.shape != .polygon }.map { (shapes, $0) }
            + (try content.elements(page: 0).map { (content, $0) })
        #expect(others.count == 4)
        for (file, element) in others {
            let path = [
                CGPoint(x: element.bounds.minX, y: element.bounds.midY),
                CGPoint(x: element.bounds.midX, y: element.bounds.midY),
            ]
            #expect(throws: NoteFormatError.self) {
                try NoteWriter.change(file, page: 0, records: [element.record], .eraseAlong(path: path))
            }
        }
    }
}

import Foundation
import Testing

@testable import NoteFormat

/// Changes to the elements already on a page (#911): the marks the tablet's stroke eraser and lasso
/// leave, measured on the owner's reference notes of firmware 3.32.46 (private; only their byte
/// layout is in `docs/research/2026-11-note-format.md`). Every note here is synthetic or the public
/// Manta sample `erase-n5-20260016-all-mechanisms.note` (format 20260016).
@Suite struct ElementChangeTests {
    static let sampleName = "corpus/erase-n5-20260016-all-mechanisms.note"

    static func sample() throws -> NoteFile {
        try NoteFile(data: try FixtureTests.fixture(sampleName))
    }

    /// The tablet's dark grey pen tone.
    static let darkGrey = 157
    /// Two synthetic strokes that cross, added to page 2 of `content.note`.
    static let first = PenStroke(points: (0..<20).map { CGPoint(x: 400 + 30 * $0, y: 800) }, thickness: 600)
    static let second = PenStroke(
        points: (0..<20).map { CGPoint(x: 700, y: 650 + 15 * $0) }, tone: darkGrey, thickness: 600)

    static func inked() throws -> NoteFile {
        let file = try StrokeWriterTests.note("content.note")
        return try NoteFile(bytes: try NoteWriter.addStrokes(file, page: 1, strokes: [first, second]))
    }

    /// The eraser's path, across the first stroke.
    static let path = [CGPoint(x: 500, y: 760), CGPoint(x: 520, y: 840), CGPoint(x: 540, y: 760)]
    /// The lasso's loop, around the first stroke.
    static let loop = [
        CGPoint(x: 380, y: 770), CGPoint(x: 1000, y: 770), CGPoint(x: 1000, y: 830), CGPoint(x: 380, y: 830),
        CGPoint(x: 380, y: 770),
    ]

    /// Whether `element` is `stroke` read back: its first point within a pixel of the stroke's.
    static func starts(_ element: PageElement, _ stroke: PenStroke) -> Bool {
        guard let read = element.points.first, let written = stroke.points.first else { return false }
        return abs(read.x - written.x) <= 1 && abs(read.y - written.y) <= 1
    }

    static func changed(_ file: NoteFile, page: Int, records: [Int], _ change: ElementChange) throws -> NoteFile {
        try NoteFile(bytes: try NoteWriter.change(file, page: page, records: records, change))
    }

    // MARK: - The marks

    /// The Manta's stroke eraser and its lasso's Delete, on firmware 3.32.46 (the owner's reference
    /// notes, measured on 2026-12-24): the stroke's record leaves the block and no tool record is
    /// left; every other record keeps its bytes and its place.
    @Test(arguments: [true, false]) func anErasedOrDeletedStrokeLeavesTheBlock(erase: Bool) throws {
        let before = try Self.inked()
        let target = try #require(try before.elements(page: 1).first { Self.starts($0, Self.first) })
        let change: ElementChange = erase ? .erase(path: Self.path) : .delete(loop: Self.loop)
        let after = try Self.changed(before, page: 1, records: [target.record], change)
        let old = try RawRecords(before, page: 1)
        let new = try RawRecords(after, page: 1)
        let kept = old.records.filter { $0.number != target.record + 1 }
        #expect(new.records.count == old.records.count - 1)
        #expect(new.records.map(\.bytes) == kept.map(\.bytes))
        // The reader no longer gives it; the other stroke is untouched.
        let records = try after.elements(page: 1).map(\.record)
        #expect(!records.contains(target.record))
        #expect(records.count == (try before.elements(page: 1)).count - 1)
    }

    /// On the public sample too, the change takes out only the named record.
    @Test func onTheTabletsOwnPageOnlyTheNamedRecordLeaves() throws {
        let sample = try Self.sample()
        let tablet = try RawRecords(sample, page: 0)
        let live = try #require(try sample.elements(page: 0).first { $0.record == 11 })
        for change in [ElementChange.erase(path: Self.path), .delete(loop: Self.loop)] {
            let changed = try RawRecords(try Self.changed(sample, page: 0, records: [live.record], change), page: 0)
            #expect(changed.records.map(\.bytes) == tablet.records.filter { $0.number != 12 }.map(\.bytes))
        }
    }

    // MARK: - The proof

    @Test(arguments: [true, false]) func aChangedNotePassesTheNoteCheck(erase: Bool) throws {
        let before = try Self.inked()
        let target = try #require(try before.elements(page: 1).first { Self.starts($0, Self.first) })
        let change: ElementChange = erase ? .erase(path: Self.path) : .delete(loop: Self.loop)
        let after = try Self.changed(before, page: 1, records: [target.record], change)
        Self.expectOnly(page: 1, changedFrom: before, to: after)
        #expect(after.pages[1].metadata["PAGEID"] == before.pages[1].metadata["PAGEID"])
    }

    /// The erased stroke's ink leaves the layer: inside its outline and its drawn width, a pixel the
    /// other stroke's outline covers takes that stroke's tone and every other one is cleared; every
    /// pixel away from it keeps its value.
    @Test func theInkLeavesTheLayerAndTheCrossedStrokeStays() throws {
        let before = try Self.inked()
        let target = try #require(try before.elements(page: 1).first { Self.starts($0, Self.first) })
        let other = try #require(try before.elements(page: 1).first { Self.starts($0, Self.second) })
        let after = try Self.changed(before, page: 1, records: [target.record], .erase(path: Self.path))
        let old = try Self.mainLayer(before, page: 1)
        let new = try Self.mainLayer(after, page: 1)
        let ink = try NoteWriter.inkPixels(of: target, width: 1920, height: 2560)
        let kept = Set(OutlineFill.pixels(try #require(other.outline), width: 1920, height: 2560))
        #expect(!ink.isEmpty)
        for index in ink {
            #expect(new[index] == (kept.contains(index) ? UInt8(Self.darkGrey) : RattaRLE.Grey.transparent))
        }
        let touched = Set(ink)
        #expect(old.indices.allSatisfy { touched.contains($0) || old[$0] == new[$0] })
    }

    /// The tablet's own ink lies within `inkReach` of the outlines of the strokes it draws, so an
    /// erased stroke leaves no pixel of its own behind.
    @Test func theTabletsInkLiesWithinReachOfTheOutlines() throws {
        let sample = try Self.sample()
        let layer = try Self.mainLayer(sample, page: 0)
        let reach = Set(
            try sample.elements(page: 0).flatMap { try NoteWriter.inkPixels(of: $0, width: 1920, height: 2560) })
        let inked = layer.indices.filter { layer[$0] != RattaRLE.Grey.transparent }
        #expect(!inked.isEmpty)
        #expect(inked.allSatisfy { reach.contains($0) })
    }

    /// Erasing one of the tablet's own strokes clears its ink: in its box, every pixel left is the
    /// ink of a stroke still there.
    @Test(arguments: [true, false]) func aTabletStrokeLeavesNoInk(erase: Bool) throws {
        let sample = try Self.sample()
        let target = try #require(try sample.elements(page: 0).first { $0.record == 11 })
        let change: ElementChange = erase ? .erase(path: Self.path) : .delete(loop: Self.loop)
        let after = try Self.changed(sample, page: 0, records: [target.record], change)
        let layer = try Self.mainLayer(after, page: 0)
        let others = Set(
            try after.elements(page: 0).flatMap { try NoteWriter.inkPixels(of: $0, width: 1920, height: 2560) })
        let box = target.bounds
        let inBox = (Int(box.minY)...Int(box.maxY)).flatMap { row in
            (Int(box.minX)...Int(box.maxX)).map { row * 1920 + $0 }
        }
        #expect(inBox.allSatisfy { layer[$0] == RattaRLE.Grey.transparent || others.contains($0) })
        #expect(inBox.contains { layer[$0] == RattaRLE.Grey.transparent })
        #expect(NoteCheck.problem(in: after) == nil)
    }

    // MARK: - What is refused

    @Test func whatIsNotMeasuredIsRefusedWithItsReason() throws {
        let before = try Self.inked()
        let stroke = try #require(try before.elements(page: 1).first { $0.kind == .stroke }).record
        let unmeasured: [(ElementChange, String)] = [
            (.restyle(tone: 157), "a new tone"),
            (.changeText("new"), "a text box's new text"),
        ]
        for (change, words) in unmeasured {
            let refusal = #expect(throws: NoteFormatError.self) {
                try NoteWriter.change(before, page: 1, records: [stroke], change)
            }
            #expect(refusal?.description.contains(words) == true)
            #expect(refusal?.description.contains("not measured") == true)
        }
    }

    @Test func anElementTheMarksAreNotMeasuredOnIsRefused() throws {
        // A picture and a text box (content.note), and a shape (shapes-tablet.note).
        let content = try StrokeWriterTests.note("content.note")
        let shapes = try StrokeWriterTests.note("shapes-tablet.note")
        for (file, element) in [
            (content, try #require(try content.elements(page: 0).first { $0.kind == .picture })),
            (content, try #require(try content.elements(page: 0).first { $0.kind == .textBox })),
            (shapes, try #require(try shapes.elements(page: 0).first { $0.shape != nil })),
        ] {
            for change in [ElementChange.erase(path: Self.path), .delete(loop: Self.loop)] {
                #expect(throws: NoteFormatError.self) {
                    try NoteWriter.change(file, page: 0, records: [element.record], change)
                }
            }
        }
    }

    @Test func aChangeTheWriterCannotPlaceIsRefused() throws {
        let before = try Self.inked()
        let stroke = try #require(try before.elements(page: 1).first { $0.kind == .stroke }).record
        let erased = try Self.changed(before, page: 1, records: [stroke], .erase(path: Self.path))
        let refusals: [(NoteFile, Int, [Int], ElementChange)] = [
            (before, 9, [stroke], .erase(path: Self.path)),
            (before, 1, [], .erase(path: Self.path)),
            (before, 1, [stroke, stroke], .erase(path: Self.path)),
            (before, 1, [999], .erase(path: Self.path)),
            (erased, 1, [stroke], .erase(path: Self.path)),
            (before, 1, [stroke], .erase(path: [CGPoint(x: 10, y: 10)])),
            (before, 1, [stroke], .delete(loop: [CGPoint(x: 10, y: 10), CGPoint(x: 5000, y: 10)])),
        ]
        for (file, page, records, change) in refusals {
            #expect(throws: (any Error).self) { try NoteWriter.change(file, page: page, records: records, change) }
        }
    }

    @Test func aStrokeUnderAPictureIsRefused() throws {
        let file = try StrokeWriterTests.note("content.note")
        let picture = try #require(try file.elements(page: 0).first { $0.kind == .picture }).bounds
        let across = PenStroke(points: [
            CGPoint(x: picture.minX - 20, y: picture.midY), CGPoint(x: picture.midX, y: picture.midY),
        ])
        let inked = try NoteFile(bytes: try NoteWriter.addStrokes(file, page: 0, strokes: [across]))
        let stroke = try #require(try inked.elements(page: 0).last).record
        #expect(throws: NoteFormatError.self) {
            try NoteWriter.change(inked, page: 0, records: [stroke], .erase(path: Self.path))
        }
    }

    /// Whether the tests run in an optimized build, where a time means what it means in the product.
    static let optimized: Bool = {
        #if DEBUG
            false
        #else
            true
        #endif
    }()

    /// Each change on a page of 500 strokes stays under the ceiling of #263 (rule 6 of #965), in a
    /// release build, as the product runs: `swift test -c release -Xswiftc -enable-testing --filter
    /// aChangeOnAPageOf500StrokesIsQuick`. A debug build under the whole suite's load takes over 3 s.
    @Test(.enabled(if: optimized)) func aChangeOnAPageOf500StrokesIsQuick() throws {
        let strokes = (0..<500).map { (index: Int) -> PenStroke in
            let (left, top) = (100 + index % 20 * 85, 100 + index / 20 * 95)
            return PenStroke(points: (0..<12).map { (step: Int) in CGPoint(x: left + 3 * step, y: top) })
        }
        let file = try NoteFile(
            bytes: try NoteWriter.addStrokes(try StrokeWriterTests.note("content.note"), page: 1, strokes: strokes))
        let target = try #require(try file.elements(page: 1).last).record
        // The last stroke runs from x 1715 to 1748 at y 2380.
        let cut = ElementChange.eraseAlong(path: [CGPoint(x: 1730, y: 2370), CGPoint(x: 1730, y: 2390)])
        let clock = ContinuousClock()
        for change in [ElementChange.erase(path: Self.path), .delete(loop: Self.loop), cut] {
            let took = try clock.measure { _ = try NoteWriter.change(file, page: 1, records: [target], change) }
            #expect(took < .seconds(3))
        }
        // A text box moved on a page of 500 strokes below it.
        let below = strokes.map { stroke in
            PenStroke(points: stroke.points.map { CGPoint(x: $0.x, y: 1700 + ($0.y - 100) * 34 / 95) })
        }
        let content = try StrokeWriterTests.note("content.note")
        let boxed = try NoteFile(bytes: try NoteWriter.addStrokes(content, page: 0, strokes: below))
        let box = try #require(try boxed.elements(page: 0).first { $0.kind == .textBox }).record
        let took = try clock.measure {
            _ = try NoteWriter.change(boxed, page: 0, records: [box], .move(dx: 0, dy: 300))
        }
        #expect(took < .seconds(3))
    }

    // MARK: - Help

    /// The proof of a changed note: it passes the note check, every block of `before` is in it byte
    /// for byte, and only `page` differs.
    static func expectOnly(page: Int, changedFrom before: NoteFile, to after: NoteFile) {
        #expect(NoteCheck.problem(in: after) == nil)
        let footer = NoteWriter.footerAddress(before)
        #expect(Array(after.bytes[..<footer]) == Array(before.bytes[..<footer]))
        #expect(NoteDiff.changedPages(before, after) == [page])
        #expect(NoteDiff.untouchedChanged(before, after, edited: [page]).isEmpty)
    }

    static func mainLayer(_ file: NoteFile, page index: Int) throws -> [UInt8] {
        let page = file.pages[index]
        let layer = try #require(page.layers.first { $0.name == NoteFile.mainLayer })
        return try file.layerPixels(
            layer, of: page, width: 1920, height: 2560, pictures: file.pictureBoxes(page: index))
    }
}

/// The tool that made a record: its pen, colour, width, role and operation words.
struct Mark: Equatable {
    let pen: Int, colour: Int, thickness: Int, role: Int, operation: Int
}

/// The raw records of a page, read for what `ElementRecord` does not expose.
struct RawRecords {
    struct Record {
        let bytes: [UInt8]
        let statusAt: Int
        let number: Int
        let names: [Int]

        var status: Int32 { Int32(bitPattern: NoteFile.bits(bytes, at: statusAt)) }
        var withoutStatus: [UInt8] { Array(bytes[..<statusAt] + bytes[(statusAt + NoteFile.wordSize)...]) }
        var mark: Mark {
            Mark(
                pen: word(4), colour: word(8), thickness: word(12), role: Int(signed(ElementRecord.role)),
                operation: word(statusAt + NoteFile.wordSize))
        }

        func word(_ at: Int) -> Int { NoteFile.word(bytes, at: at) }
        func signed(_ at: Int) -> Int32 { Int32(bitPattern: NoteFile.bits(bytes, at: at)) }
    }

    let records: [Record]

    init(_ file: NoteFile, page index: Int) throws {
        let block = Array(try file.block(at: try #require(file.pages[index].metadata.address(ElementRecord.key))))
        records = try ElementRecord.trails(block, page: index).map { trail in
            let record = Array(block[trail.range])
            let at = trail.statusAt - trail.range.lowerBound
            let count = NoteFile.word(record, at: at + ElementRecord.outlineAfterTrail)
            let names = (0..<count).map {
                NoteFile.word(record, at: at + ElementRecord.outlineAfterTrail + NoteFile.wordSize * (1 + $0))
            }
            return Record(bytes: record, statusAt: at, number: trail.number, names: names)
        }
    }
}

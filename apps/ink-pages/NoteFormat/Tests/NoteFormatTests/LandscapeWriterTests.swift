import Foundation
import Testing

@testable import NoteFormat

/// The writer on a landscape page (#923). `landscape-tablet.note` is a note the agent made on the Manta with
/// `inkctl ink write`: one page of `ORIENTATION` 1090 with eleven strokes the tablet's file API wrote. Its
/// strokes, and those of the public sample `corpus/layout-n5-20230015-horizontal-1090.note`, store the page
/// turned: their size in screen units and their page size swap, and nothing else of the file API's layout
/// changes. No note here holds an element on a page of `ORIENTATION` 1270, so `turned()` is the same note with
/// its page given that value, and the writer must refuse it.
@Suite struct LandscapeWriterTests {
    static let turns = ["1090", "1270"]
    /// The page as it is drawn: the Manta's portrait height wide.
    static let width = 2560
    static let height = 1920
    /// How far a point may read back from where it was written: half a pixel, more than the rounding to
    /// screen units (8.45 to a pixel).
    static let near: CGFloat = 0.5

    static func landscape() throws -> NoteFile {
        try NoteFile(data: try FixtureTests.fixture("landscape-tablet.note"))
    }

    /// `landscape-tablet.note` with its page's `ORIENTATION` set to `turn`, in the page's own block.
    static func note(turn: String) throws -> NoteFile {
        let file = try landscape()
        guard turn != "1090" else { return file }
        var bytes = file.bytes
        let address = try NoteFile.pageAddresses(file.footer)[0]
        let block = (address + NoteFile.wordSize)..<(address + NoteFile.wordSize + NoteFile.word(bytes, at: address))
        let from = Array("<ORIENTATION:1090>".utf8)
        let start = try #require(
            block.first { bytes.indices.contains($0 + from.count - 1) && Array(bytes[$0..<($0 + from.count)]) == from })
        bytes.replaceSubrange(start..<(start + from.count), with: Array("<ORIENTATION:\(turn)>".utf8))
        let turned = try NoteFile(bytes: bytes)
        #expect(turned.pages[0].metadata["ORIENTATION"] == turn)
        #expect(turned.pages[0].isHorizontal)
        return turned
    }

    /// A stroke only a landscape page holds, past the portrait width, that runs right and up.
    static let wide = PenStroke(points: (0..<20).map { CGPoint(x: 1900 + 25 * $0, y: 1500 - 12 * $0) }, thickness: 400)

    /// The reason the writer gives for refusing `body`, or nil when it writes.
    static func refusal(_ body: () throws -> [UInt8]) -> String? {
        do {
            _ = try body()
            return nil
        } catch {
            return "\(error)"
        }
    }

    /// The element of `elements` whose box is clear of every other one's, so its ink is its own.
    static func alone(_ elements: [PageElement]) throws -> PageElement {
        try #require(
            elements.first { element in
                let box = element.bounds.insetBy(dx: -4, dy: -4)
                return !elements.contains { $0.record != element.record && $0.bounds.intersects(box) }
            })
    }

    static func mainLayer(_ file: NoteFile, page index: Int, width: Int, height: Int) throws -> [UInt8] {
        let page = file.pages[index]
        let layer = try #require(page.layers.first { $0.name == NoteFile.mainLayer })
        return try file.layerPixels(layer, of: page, width: width, height: height, pictures: [])
    }

    /// Whether every point of `read` lies within `near` of the point of `written` at its place, in the same order.
    static func samePath(_ read: [CGPoint], _ written: [CGPoint]) -> Bool {
        read.count == written.count
            && zip(read, written).allSatisfy { abs($0.x - $1.x) <= near && abs($0.y - $1.y) <= near }
    }

    // MARK: - A stroke

    /// On a 1090 page, a new stroke reads back at its points, in their order, with the page's turned frame as the
    /// tablet's file API writes it, and its ink is drawn upright where it is; every stroke already there keeps
    /// its place. A 1270 page is refused, with what is missing.
    @Test(arguments: turns) func aStrokeKeepsItsPlaceAndDirection(turn: String) throws {
        let before = try Self.note(turn: turn)
        let write = { try NoteWriter.addStrokes(before, page: 0, strokes: [Self.wide]) }
        guard turn == "1090" else {
            let reason = try #require(Self.refusal(write))
            #expect(reason.contains("1270") && reason.contains("not measured"), "\(reason)")
            return
        }
        let after = try NoteFile(bytes: try write())
        let old = try before.elements(page: 0)
        let new = try after.elements(page: 0)
        #expect(Array(new.dropLast()) == old)
        let stroke = try #require(new.last)
        #expect(stroke.kind == .stroke)
        #expect(Self.samePath(stroke.points, Self.wide.points))
        let box = StrokeRecord.bounds(Self.wide)
        #expect(
            stroke.bounds == CGRect(x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top))
        // The words that hold the page's frame are the tablet's own on this page: its size in screen units at
        // 132 and 136, and its page size near the record's end, where nothing of the stroke's content is.
        let tablet = try #require(try RawRecords(before, page: 0).records.first)
        let written = try #require(try RawRecords(after, page: 0).records.last)
        #expect([132, 136].map(written.word) == [132, 136].map(tablet.word))
        #expect(written.bytes.suffix(54) == tablet.bytes.suffix(54))
        // The ink is on the drawn page, upright: at each point of the path, as wide as the page is.
        let drawn = try after.render(page: 0)
        #expect((drawn.width, drawn.height) == (Self.width, Self.height))
        for point in Self.wide.points {
            #expect(drawn.pixels[Int(point.y) * Self.width + Int(point.x)] < 128, "no ink at \(point)")
        }
        #expect(NoteCheck.problem(in: after) == nil)
        #expect(NoteDiff.changedPages(before, after) == [0])
    }

    // MARK: - A whole erase and a lasso Delete

    /// On a 1090 page, a whole-stroke erase and a lasso Delete take the stroke out and its ink off the layer, at
    /// the page's turned size; every other stroke keeps its place and direction. A 1270 page is refused.
    @Test(arguments: turns, [true, false]) func aWholeEraseOrDeleteKeepsTheOtherStrokes(turn: String, erase: Bool)
        throws
    {
        let before = try Self.note(turn: turn)
        let elements = try before.elements(page: 0)
        let target = try Self.alone(elements)
        let box = target.bounds.insetBy(dx: -6, dy: -6)
        let loop = [
            CGPoint(x: box.minX, y: box.minY), CGPoint(x: box.maxX, y: box.minY), CGPoint(x: box.maxX, y: box.maxY),
            CGPoint(x: box.minX, y: box.maxY), CGPoint(x: box.minX, y: box.minY),
        ]
        let change: ElementChange = erase ? .erase(path: target.points) : .delete(loop: loop)
        let write = { try NoteWriter.change(before, page: 0, records: [target.record], change) }
        guard turn == "1090" else {
            let reason = try #require(Self.refusal(write))
            #expect(reason.contains("1270") && reason.contains("not measured"), "\(reason)")
            return
        }
        let after = try NoteFile(bytes: try write())
        #expect(try after.elements(page: 0) == elements.filter { $0.record != target.record })
        let layer = try Self.mainLayer(after, page: 0, width: Self.width, height: Self.height)
        let ink = try NoteWriter.inkPixels(of: target, width: Self.width, height: Self.height)
        #expect(!ink.isEmpty)
        #expect(ink.allSatisfy { layer[$0] == RattaRLE.Grey.transparent })
        let old = try Self.mainLayer(before, page: 0, width: Self.width, height: Self.height)
        #expect(ink.contains { old[$0] != RattaRLE.Grey.transparent })
        #expect(NoteCheck.problem(in: after) == nil)
    }

    // MARK: - What stays refused

    /// What no note here holds on a landscape page is refused on both turns, with the reason: a text box, a
    /// picture, a Heading, a keyword, a partial erase and a move.
    @Test(arguments: turns) func whatIsNotMeasuredOnALandscapePageIsRefusedByName(turn: String) throws {
        let file = try Self.note(turn: turn)
        let rect = PageRect(x: 2000, y: 200, width: 400, height: 60)
        let area: [NewElement] = [
            .textBox(rect: rect, text: "Wide", fontSize: 40),
            .picture(rect: rect, png: try AreaWriterTests.colourPNG()),
            .heading(rect: rect, style: Registry.NotefileFormatVersions.headingStyles[0]),
            .keyword(rect: nil, text: "wide"),
        ]
        let target = try Self.alone(try file.elements(page: 0))
        let reasons =
            area.map { element in Self.refusal { try NoteWriter.addElements(file, page: 0, elements: [element]) } }
            + [
                Self.refusal {
                    try NoteWriter.change(file, page: 0, records: [target.record], .eraseAlong(path: target.points))
                },
                Self.refusal { try NoteWriter.change(file, page: 0, records: [target.record], .move(dx: 10, dy: 0)) },
            ]
        for reason in reasons {
            let said = try #require(reason, "written on a \(turn) page")
            #expect(
                said.contains(turn == "1090" ? "landscape page" : "1270") && said.contains("not measured"), "\(said)")
        }
    }

    // MARK: - The shared check

    /// The check that every write passes reads every element back: one whose points moved, or whose path runs
    /// the other way, is named, on both turns; an untouched page has none.
    @Test(arguments: turns) func theCheckNamesAnElementThatMovedOrTurned(turn: String) throws {
        let before = try Self.note(turn: turn)
        #expect(try NoteCheck.misplaced(before, before, page: 0, except: []) == nil)
        let target = try Self.alone(try before.elements(page: 0))
        for reversed in [false, true] {
            let after = try NoteFile(bytes: try Self.altered(before, record: target.record, reversed: reversed))
            #expect(try NoteCheck.misplaced(before, after, page: 0, except: []) == target.record + 1)
            #expect(try NoteCheck.misplaced(before, after, page: 0, except: [target.record]) == nil)
        }
    }

    /// `file` with the points of the record numbered `record` (from 0) changed in place: in reverse order, or the
    /// first one moved 100 screen units to the left.
    static func altered(_ file: NoteFile, record: Int, reversed: Bool) throws -> [UInt8] {
        var bytes = file.bytes
        let address = try #require(file.pages[0].metadata.address(ElementRecord.key))
        let start = address + NoteFile.wordSize
        let block = Array(bytes[start..<(start + NoteFile.word(bytes, at: address))])
        let trail = try #require(try ElementRecord.trails(block, page: 0).first { $0.number == record + 1 })
        let recordAt = start + trail.range.lowerBound
        let reader = ElementRecord.Reader(bytes: Array(block[trail.range]), page: 0)
        let pointsAt = try reader.pointsStart(number: record)
        let count = try reader.word(at: pointsAt)
        let first = recordAt + pointsAt + NoteFile.wordSize
        let pointLength = ElementRecord.pointLength
        if reversed {
            let points = (0..<count).map { Array(bytes[(first + $0 * pointLength)..<(first + ($0 + 1) * pointLength)]) }
            bytes.replaceSubrange(first..<(first + count * pointLength), with: points.reversed().joined())
        } else {
            let inFromRight = first + NoteFile.wordSize
            bytes.replaceSubrange(
                inFromRight..<(inFromRight + NoteFile.wordSize),
                with: NoteWriter.word(NoteFile.word(bytes, at: inFromRight) + 100))
        }
        return bytes
    }
}

/// A note made for another model than the Manta, the Nomad first (#923): the reader takes it as a 1404 x 1872
/// page. The owner has no such tablet (2026-12-15), so the writer makes on it only what writes no new place, a
/// whole-stroke erase and a lasso Delete, and only into a copy. `nomad.note` is the synthetic note `note()`
/// builds: one portrait page with two strokes, in the frame the public A6X samples' records store.
@Suite struct NomadWriterTests {
    static let width = 1404
    static let height = 1872
    /// The record frame of a 1404 x 1872 page, as the strokes of `corpus/blank-a6x-3.15.27-shapes-rtr.note`
    /// store it: 11864 x 15819 screen units, the Manta's 8.45 to a pixel.
    static let frame = StrokeRecord.Frame(page: (width, height), screen: (11864, 15819))
    static let strokes = [
        PenStroke(points: (0..<16).map { CGPoint(x: 200 + 30 * $0, y: 400) }, thickness: 400),
        PenStroke(points: (0..<16).map { CGPoint(x: 900, y: 1200 + 20 * $0) }, thickness: 400),
    ]

    static func note() -> [UInt8] {
        var builder = NoteBuilder(version: "20260016")
        let header = builder.metadata([("FILE_TYPE", "NOTE"), ("APPLY_EQUIPMENT", "N6")])
        var pixels = [UInt8](repeating: RattaRLE.Grey.transparent, count: width * height)
        for stroke in strokes { try? StrokeRecord.draw(stroke, into: &pixels, width: width) }
        let bitmap = builder.block(RattaRLE.encode(pixels, greyscale: true, width: width, pictures: []))
        let layer = builder.metadata([
            ("LAYERTYPE", "NOTE"), ("LAYERPROTOCOL", "RATTA_RLE"), ("LAYERNAME", "MAINLAYER"),
            ("LAYERBITMAP", String(bitmap)),
        ])
        let records = strokes.enumerated().flatMap { offset, stroke in
            NoteWriter.lengthPrefixed(StrokeRecord.bytes(stroke, page: 1, number: offset + 1, frame: frame))
        }
        let elements = builder.block(NoteWriter.word(strokes.count) + records)
        let info = ##"[{"layerId"#0,"name"#"Main layer","isBackgroundLayer"#false,"isVisible"#true}]"##
        let page = builder.metadata([
            ("PAGEID", "P1"), ("PAGESTYLE", "style_white"), ("ORIENTATION", "1000"),
            ("MAINLAYER", String(layer)), ("LAYER1", "0"), ("LAYER2", "0"), ("LAYER3", "0"), ("BGLAYER", "0"),
            ("LAYERINFO", info), ("LAYERSEQ", "MAINLAYER"), ("TOTALPATH", String(elements)),
        ])
        return builder.finish(header: header, pages: [page])
    }

    static func nomad() throws -> NoteFile {
        try NoteFile(data: try FixtureTests.fixture("nomad.note"))
    }

    @Test func theFixtureIsTheBuiltNote() throws {
        let stored = [UInt8](try FixtureTests.fixture("nomad.note"))
        let built = Self.note()
        #if arch(x86_64)
            // CoreGraphics rounds a stroke's edge pixels at half coverage otherwise on an Intel Mac, so a few run
            // lengths of the picture differ: 11 bytes, measured on macOS 26.7. Elsewhere the two are the same.
            #expect(stored.count == built.count)
            #expect(zip(stored, built).count { $0 != $1 } <= 11)
        #else
            #expect(stored == built)
        #endif
        let file = try Self.nomad()
        #expect(file.pageSize == (Self.width, Self.height))
        #expect(NoteCheck.problem(in: file) == nil)
        let elements = try file.elements(page: 0)
        #expect(elements.count == 2)
        for (element, stroke) in zip(elements, Self.strokes) {
            #expect(LandscapeWriterTests.samePath(element.points, stroke.points))
        }
    }

    /// The writer's rule: a note of any model but the Manta is written only as a copy.
    @Test func onlyAMantaNoteIsWrittenInPlace() throws {
        #expect(NoteWriter.writesOnlyACopy(try Self.nomad()))
        #expect(!NoteWriter.writesOnlyACopy(try LandscapeWriterTests.landscape()))
        #expect(!NoteWriter.writesOnlyACopy(try StrokeWriterTests.note("content.note")))
    }

    /// A whole-stroke erase and a lasso Delete take the stroke and its ink out, at the page's own size, and the
    /// other stroke keeps its place and direction.
    @Test(arguments: [true, false]) func aWholeEraseOrDeleteIsWritten(erase: Bool) throws {
        let before = try Self.nomad()
        let elements = try before.elements(page: 0)
        let target = elements[0]
        let box = target.bounds.insetBy(dx: -6, dy: -6)
        let loop = [
            CGPoint(x: box.minX, y: box.minY), CGPoint(x: box.maxX, y: box.minY), CGPoint(x: box.maxX, y: box.maxY),
            CGPoint(x: box.minX, y: box.maxY), CGPoint(x: box.minX, y: box.minY),
        ]
        let change: ElementChange = erase ? .erase(path: target.points) : .delete(loop: loop)
        let after = try NoteFile(bytes: try NoteWriter.change(before, page: 0, records: [target.record], change))
        #expect(try after.elements(page: 0) == [elements[1]])
        let layer = try LandscapeWriterTests.mainLayer(after, page: 0, width: Self.width, height: Self.height)
        let ink = try NoteWriter.inkPixels(of: target, width: Self.width, height: Self.height)
        #expect(!ink.isEmpty && ink.allSatisfy { layer[$0] == RattaRLE.Grey.transparent })
        let kept = try NoteWriter.inkPixels(of: elements[1], width: Self.width, height: Self.height)
        let old = try LandscapeWriterTests.mainLayer(before, page: 0, width: Self.width, height: Self.height)
        #expect(kept.allSatisfy { layer[$0] == old[$0] })
        #expect(NoteCheck.problem(in: after) == nil)
    }

    /// What writes a new place is refused on such a note, with the reason: a stroke, a text box, a partial erase
    /// and a move.
    @Test func whatWritesANewPlaceIsRefused() throws {
        let file = try Self.nomad()
        let target = try file.elements(page: 0)[0]
        let reasons = [
            LandscapeWriterTests.refusal { try NoteWriter.addStrokes(file, page: 0, strokes: [Self.strokes[0]]) },
            LandscapeWriterTests.refusal {
                try NoteWriter.addElements(
                    file, page: 0,
                    elements: [.textBox(rect: PageRect(x: 10, y: 10, width: 200, height: 40), text: "N", fontSize: 30)])
            },
            LandscapeWriterTests.refusal {
                try NoteWriter.change(file, page: 0, records: [target.record], .eraseAlong(path: target.points))
            },
            LandscapeWriterTests.refusal {
                try NoteWriter.change(file, page: 0, records: [target.record], .move(dx: 5, dy: 0))
            },
        ]
        for reason in reasons {
            let said = try #require(reason)
            #expect(said.contains("Manta"), "\(said)")
        }
    }
}

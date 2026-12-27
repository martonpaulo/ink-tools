import Foundation
import Testing

@testable import NoteFormat

/// The Mac route of #263: each edit keeps the bytes it does not change.
@Suite struct NoteWriterTests {
    static func content() throws -> NoteFile {
        try NoteFile(data: try FixtureTests.fixture("content.note"))
    }

    @Test func testMovingAPageAndBackGivesTheSameBytes() throws {
        let file = try Self.content()
        let moved = try NoteFile(bytes: try NoteWriter.movePage(file, from: 1, to: 3))
        let back = try NoteWriter.movePage(moved, from: 3, to: 1)
        #expect(back == file.bytes)
    }

    @Test func testAMovedPageKeepsItsBlocks() throws {
        let file = try Self.content()
        let moved = try NoteFile(bytes: try NoteWriter.movePage(file, from: 1, to: 3))
        #expect(moved.pages.map(\.metadata) == [0, 2, 3, 1].map { file.pages[$0].metadata })
        // Every block before the footer is the old file's.
        let footer = NoteWriter.footerAddress(file)
        #expect(Array(moved.bytes[..<footer]) == Array(file.bytes[..<footer]))
    }

    @Test(arguments: [(0, 0), (0, 3), (3, 0), (2, 2)])
    func testEveryPageStaysOnce(from: Int, to: Int) throws {
        let file = try Self.content()
        let moved = try NoteFile(bytes: try NoteWriter.movePage(file, from: from, to: to))
        let ids = moved.pages.compactMap { $0.metadata["PAGEID"] }
        #expect(Set(ids) == Set(file.pages.compactMap { $0.metadata["PAGEID"] }))
        #expect(ids.count == file.pages.count)
        #expect(moved.pages[to].metadata == file.pages[from].metadata)
    }

    @Test func testAMoveOutsideTheNoteIsRefused() throws {
        let file = try Self.content()
        #expect(throws: NoteFormatError.badPage(4)) { try NoteWriter.movePage(file, from: 4, to: 0) }
        #expect(throws: NoteFormatError.badPage(-1)) { try NoteWriter.movePage(file, from: 0, to: -1) }
    }

    @Test func testATitleKeyFollowsItsPage() throws {
        var builder = NoteBuilder()
        let header = builder.metadata([("FILE_TYPE", "NOTE")])
        let pages = (1...3).map { builder.metadata([("PAGEID", "P\($0)")]) }
        let footer = builder.metadata(
            [
                ("PAGE1", String(pages[0])), ("PAGE2", String(pages[1])), ("PAGE3", String(pages[2])),
                ("TITLE_00030120", "3"), ("KEYWORD_00010400", "9"), ("FILE_FEATURE", String(header)),
            ])
        builder.bytes += NoteWriter.tailMarker + NoteWriter.word(footer)
        let file = try NoteFile(bytes: builder.bytes)
        let moved = try NoteFile(bytes: try NoteWriter.movePage(file, from: 2, to: 0))
        #expect(moved.pages.compactMap { $0.metadata["PAGEID"] } == ["P3", "P1", "P2"])
        #expect(moved.footer["TITLE_00010120"] == "3")
        #expect(moved.footer["KEYWORD_00020400"] == "9")
    }

    /// The tablet's own page move, measured in device round 14 (#442): a note of three pages, a
    /// Heading on page 3 and a link on page 1 to page 3; page 3 moved before page 1. The Heading key
    /// and the outgoing link key take their page's new number, the link block keeps `OBJPAGE:3`,
    /// and the header stays byte for byte.
    @Test func testAMoveWritesTheKeysAsTheTabletsOwnMove() throws {
        var builder = NoteBuilder()
        let header = builder.metadata([("FILE_TYPE", "NOTE"), ("FINALOPERATION_PAGE", "3")])
        let pages = (1...3).map { builder.metadata([("PAGEID", "P\($0)")]) }
        let heading = builder.metadata([("TITLESTYLE", "1201000")])
        let link = builder.metadata([("OBJPAGE", "3"), ("PAGEID", "P3")])
        let footer = builder.metadata(
            [
                ("PAGE1", String(pages[0])), ("PAGE2", String(pages[1])), ("PAGE3", String(pages[2])),
                ("TITLE_000303930101", String(heading)), ("LINKO_00010393029801230845", String(link)),
                ("FILE_FEATURE", String(header)),
            ])
        builder.bytes += NoteWriter.tailMarker + NoteWriter.word(footer)
        let file = try NoteFile(bytes: builder.bytes)
        let moved = try NoteFile(bytes: try NoteWriter.movePage(file, from: 2, to: 0))
        #expect(moved.footer["TITLE_000103930101"] == String(heading))
        #expect(moved.footer["TITLE_000303930101"] == nil)
        #expect(moved.footer["LINKO_00020393029801230845"] == String(link))
        #expect(moved.footer["LINKO_00010393029801230845"] == nil)
        let footerAddress = NoteWriter.footerAddress(file)
        // The header, the page blocks and the link block, with its OBJPAGE, are the old bytes.
        #expect(Array(moved.bytes[..<footerAddress]) == Array(file.bytes[..<footerAddress]))
    }

    @Test(.enabled(if: PageDrawing.drawsText)) func testTextIsDrawnIntoTheMainLayerOnly() throws {
        let file = try Self.content()
        let edited = try NoteFile(
            bytes: try NoteWriter.drawText(
                file, page: 1, text: "Ink", in: PageRect(x: 100, y: 100, width: 300, height: 120), fontSize: 80))
        let footer = NoteWriter.footerAddress(file)
        // Nothing is written over: the new blocks follow the old ones.
        #expect(Array(edited.bytes[..<footer]) == Array(file.bytes[..<footer]))
        for index in [0, 2, 3] { #expect(edited.pages[index] == file.pages[index]) }
        let background = { (note: NoteFile) in note.pages[1].layers.first { $0.name == "BGLAYER" }?.bitmapAddress }
        #expect(background(edited) == background(file))
        let drawn = try edited.render(page: 1).pixels
        let box = (100..<220).flatMap { row in (100..<400).map { row * 1920 + $0 } }
        #expect(box.contains { drawn[$0] == RattaRLE.Grey.black })
        #expect(edited.pages[1].metadata["PAGEID"] == file.pages[1].metadata["PAGEID"])
    }

    @Test func testAPictureIsDrawnIntoTheMainLayerOnly() throws {
        let file = try Self.content()
        let black = PageBitmap(width: 4, height: 4, pixels: [UInt8](repeating: 0, count: 16))
        let png = try black.pngData()
        let rect = PageRect(x: 200, y: 300, width: 160, height: 80)
        let edited = try NoteFile(bytes: try NoteWriter.drawPicture(file, page: 2, imageData: png, in: rect))
        let footer = NoteWriter.footerAddress(file)
        #expect(Array(edited.bytes[..<footer]) == Array(file.bytes[..<footer]))
        for index in [0, 1, 3] { #expect(edited.pages[index] == file.pages[index]) }
        let drawn = try edited.render(page: 2).pixels
        let width = file.pageSize.width
        let inside = (rect.y..<(rect.y + rect.height)).flatMap { row in
            (rect.x..<(rect.x + rect.width)).map { row * width + $0 }
        }
        #expect(inside.allSatisfy { drawn[$0] == RattaRLE.Grey.black })
        // Outside the rectangle the page is as it was.
        let before = try file.render(page: 2).pixels
        let outside = Set(0..<drawn.count).subtracting(inside)
        #expect(outside.allSatisfy { drawn[$0] == before[$0] })
    }

    @Test func testAPictureOutsideTheNoteIsRefused() throws {
        let file = try Self.content()
        let png = try PageBitmap(width: 1, height: 1, pixels: [0]).pngData()
        #expect(throws: NoteFormatError.badPage(4)) {
            try NoteWriter.drawPicture(file, page: 4, imageData: png, in: PageRect(x: 0, y: 0, width: 1, height: 1))
        }
    }
}

/// `note-tool diff`: which blocks of each page an edit kept (#263).
@Suite struct NoteDiffTests {
    @Test func testAMoveKeepsEveryPageBlock() throws {
        let file = try NoteWriterTests.content()
        let moved = try NoteFile(bytes: try NoteWriter.movePage(file, from: 1, to: 3))
        let lines = NoteDiff.lines(file, moved)
        #expect(lines.first == "pages: 4 -> 4")
        #expect(lines.contains { $0.hasPrefix("page 2 -> 4: metadata equal, MAINLAYER equal") })
        let pageLines = lines.filter { $0.hasPrefix("page ") }
        #expect(pageLines.count == 4)
        #expect(pageLines.allSatisfy { !$0.contains("changed") && !$0.contains("added") && !$0.contains("removed") })
    }

    @Test(.enabled(if: PageDrawing.drawsText)) func testAnEditNamesTheChangedLayerOnly() throws {
        let file = try NoteWriterTests.content()
        let edited = try NoteFile(
            bytes: try NoteWriter.drawText(
                file, page: 1, text: "Ink", in: PageRect(x: 100, y: 100, width: 300, height: 120), fontSize: 80))
        let lines = NoteDiff.lines(file, edited)
        let page2 = try #require(lines.first { $0.hasPrefix("page 2 -> 2: ") })
        #expect(page2.contains("metadata changed"))
        #expect(page2.contains("MAINLAYER changed"))
        #expect(page2.contains("BGLAYER equal"))
        for number in [1, 3, 4] {
            let line = try #require(lines.first { $0.hasPrefix("page \(number) -> \(number): ") })
            #expect(!line.contains("changed"))
        }
    }

    @Test func testAPageMissingFromAfterIsNamed() throws {
        var builder = NoteBuilder()
        let header = builder.metadata([("FILE_TYPE", "NOTE")])
        let page = builder.metadata([("PAGEID", "P1")])
        let one = try NoteFile(bytes: builder.finish(header: header, pages: [page]))
        var other = NoteBuilder()
        let otherHeader = other.metadata([("FILE_TYPE", "NOTE")])
        let otherPage = other.metadata([("PAGEID", "P2")])
        let two = try NoteFile(bytes: other.finish(header: otherHeader, pages: [otherPage]))
        #expect(NoteDiff.lines(one, two) == ["pages: 1 -> 1", "page 1: not found in AFTER"])
    }
}

@Suite struct RattaRLEEncodeTests {
    @Test func testEveryRunLengthComesBack() throws {
        let runs: [(UInt8, Int)] = [
            (0x00, 1), (0xff, 128), (0xfe, 129), (0x00, 130), (0x9d, 16383), (0xff, 16384),
            (0x00, 16385), (0xc9, 40000), (0x30, 7), (0x50, 255),
        ]
        let pixels = runs.flatMap { repeatElement($0.0, count: $0.1) }
        let encoded = RattaRLE.encode(pixels, greyscale: true)
        let decoded = try RattaRLE.decode(encoded[...], width: pixels.count, height: 1, greyscale: true)
        #expect(decoded == pixels)
    }

    @Test func testAGreyThatIsAColourCodeComesBackAsANeighbour() throws {
        let pixels: [UInt8] = [0x61, 0x65, 0x80]
        let decoded = try RattaRLE.decode(
            RattaRLE.encode(pixels, greyscale: true)[...], width: 3, height: 1, greyscale: true)
        #expect(decoded[2] == 0x80)
        #expect(!RattaRLE.greyscaleCodes.keys.contains(decoded[0]))
        #expect(abs(Int(decoded[0]) - 0x61) <= 8)
    }

    @Test func testAFixtureLayerComesBack() throws {
        let file = try NoteWriterTests.content()
        let page = file.pages[1]
        let layer = try #require(page.layers.first { $0.name == "MAINLAYER" })
        let pixels = try file.layerPixels(layer, of: page, width: 1920, height: 2560)
        let again = try RattaRLE.decode(
            RattaRLE.encode(pixels, greyscale: file.storesGreyscale)[...], width: 1920, height: 2560,
            greyscale: file.storesGreyscale)
        #expect(again == pixels)
    }
}

/// The stroke writer of #648: real stroke records the tablet lassos and erases.
@Suite struct StrokeWriterTests {
    static func note(_ name: String) throws -> NoteFile {
        try NoteFile(data: try FixtureTests.fixture(name))
    }

    static let wave = (0..<40).map { CGPoint(x: 300 + Double($0) * 12, y: 900 + 40 * sin(Double($0) / 4)) }

    static func added(_ name: String, page: Int = 0, _ strokes: [PenStroke]) throws -> (NoteFile, NoteFile) {
        let file = try note(name)
        return (file, try NoteFile(bytes: try NoteWriter.addStrokes(file, page: page, strokes: strokes)))
    }

    @Test func testAWrittenStrokeReadsBackWithItsPoints() throws {
        let (before, after) = try Self.added("content.note", [PenStroke(points: Self.wave, tone: 157, thickness: 500)])
        let elements = try after.elements(page: 0)
        #expect(elements.count == (try before.elements(page: 0)).count + 1)
        let stroke = try #require(elements.last)
        #expect(stroke.content == .stroke(penColor: 157, thickness: 500))
        #expect(stroke.layer == 0)
        #expect(stroke.points.count == Self.wave.count)
        for (read, written) in zip(stroke.points, Self.wave) {
            #expect(abs(read.x - written.x) <= 1 && abs(read.y - written.y) <= 1)
        }
        // The box holds half the width of ink around the points; the lasso selects by the outline.
        #expect(stroke.bounds.minX == 297 && stroke.bounds.maxX == 771)
        #expect((stroke.outline?.first?.count ?? 0) == 2 * Self.wave.count + 1)
    }

    @Test func testUntouchedPagesKeepTheirBytes() throws {
        let (before, after) = try Self.added("content.note", page: 1, [PenStroke(points: Self.wave)])
        #expect(NoteDiff.untouchedChanged(before, after, edited: [1]).isEmpty)
        #expect(NoteDiff.changedPages(before, after) == [1])
        // Every block before the old footer is the old file's.
        let footer = NoteWriter.footerAddress(before)
        #expect(Array(after.bytes[..<footer]) == Array(before.bytes[..<footer]))
        // One page save appended: the footer's DIRTY count grows by one.
        let dirty = try #require(Int(before.footer["DIRTY"] ?? ""))
        #expect(Int(after.footer["DIRTY"] ?? "") == dirty + 1)
    }

    @Test func testExistingRecordsKeepTheirBytes() throws {
        let (before, after) = try Self.added("elements-tablet.note", [PenStroke(points: Self.wave)])
        let old = Array(try before.block(at: try #require(before.pages[0].metadata.address("TOTALPATH"))))
        let new = Array(try after.block(at: try #require(after.pages[0].metadata.address("TOTALPATH"))))
        #expect(NoteFile.word(new, at: 0) == NoteFile.word(old, at: 0) + 1)
        #expect(Array(new[4..<old.count]) == Array(old[4...]))
        #expect(Array(try after.elements(page: 0).dropLast()) == (try before.elements(page: 0)))
    }

    @Test func testANewStrokeTakesANumberPastErasedRecords() throws {
        let file = try Self.note("realtime-text-tablet.note")
        let block = Array(try file.block(at: try #require(file.pages[0].metadata.address("TOTALPATH"))))
        let highest = try ElementRecord.highestNumber(block, page: 0)
        // The page holds records the tablet no longer draws; the highest number counts them too.
        let shown = try file.readElements(page: 0)
        #expect(NoteFile.word(block, at: 0) > shown.elements.count + shown.skipped.count)
        #expect(highest >= (shown.elements.map(\.record).max() ?? -1) + 1)
        let after = try NoteFile(
            bytes: try NoteWriter.addStrokes(file, page: 0, strokes: [PenStroke(points: Self.wave)]))
        #expect(try after.elements(page: 0).last?.record == highest)
    }

    @Test func testThePageWithNoStrokesGetsItsFirstRecord() throws {
        let (_, after) = try Self.added("blank.note", [PenStroke(points: Self.wave)])
        let elements = try after.elements(page: 0)
        #expect(elements.count == 1)
        #expect(elements.first?.record == 0)
    }

    @Test func testTheLayerShowsTheStrokeInItsTone() throws {
        let (_, after) = try Self.added("blank.note", [PenStroke(points: Self.wave, tone: 201, thickness: 800)])
        let page = after.pages[0]
        let layer = try #require(page.layers.first { $0.name == "MAINLAYER" })
        let pixels = try after.layerPixels(layer, of: page, width: 1920, height: 2560)
        let at = { (point: CGPoint) in pixels[Int(point.y) * 1920 + Int(point.x)] }
        #expect(Self.wave.allSatisfy { at($0) == 201 })
        #expect(at(CGPoint(x: 100, y: 100)) == RattaRLE.Grey.transparent)
    }

    @Test(arguments: [1, 128, 255])
    func testAToneOutsideTheMantaFourIsRefused(tone: Int) throws {
        let file = try Self.note("blank.note")
        #expect(throws: NoteFormatError.badTone(tone)) {
            try NoteWriter.addStrokes(file, page: 0, strokes: [PenStroke(points: Self.wave, tone: tone)])
        }
    }

    @Test func testAStrokeTheWriterCannotPlaceIsRefused() throws {
        let file = try Self.note("blank.note")
        let refusals: [[PenStroke]] = [
            [],
            [PenStroke(points: [])],
            [PenStroke(points: Self.wave, thickness: 0)],
            [PenStroke(points: [CGPoint(x: 1920, y: 10)])],
            [PenStroke(points: [CGPoint(x: -1, y: 10)])],
            [PenStroke(points: Self.wave, layer: 4)],
            [PenStroke(points: Self.wave), PenStroke(points: Self.wave, layer: 1)],
        ]
        for strokes in refusals {
            #expect(throws: NoteFormatError.self) { try NoteWriter.addStrokes(file, page: 0, strokes: strokes) }
        }
        #expect(throws: NoteFormatError.badPage(1)) {
            try NoteWriter.addStrokes(file, page: 1, strokes: [PenStroke(points: Self.wave)])
        }
    }

    @Test func testAMissingLayerIsRefused() throws {
        let file = try Self.note("blank.note")
        #expect(throws: NoteFormatError.badStroke("page 1 has no LAYER2")) {
            try NoteWriter.addStrokes(file, page: 0, strokes: [PenStroke(points: Self.wave, layer: 2)])
        }
    }

    /// A landscape page of 1090 takes a stroke (`LandscapeWriterTests`); one of 1270 is not measured (#923).
    @Test func testALandscapePageTurnedTo1270IsRefused() throws {
        let file = try LandscapeWriterTests.note(turn: "1270")
        let index = try #require(file.pages.firstIndex { $0.isHorizontal })
        #expect(throws: NoteFormatError.self) {
            try NoteWriter.addStrokes(
                file, page: index, strokes: [PenStroke(points: [CGPoint(x: 10, y: 10)])]
            )
        }
    }
}

/// The element writer of #649: text boxes, pictures, Headings and keywords as real elements.
@Suite struct AreaWriterTests {
    static let text = NewElement.textBox(
        rect: PageRect(x: 300, y: 1700, width: 600, height: 60), text: "Mac text", fontSize: 40)

    static func added(_ name: String, page: Int = 0, _ elements: [NewElement]) throws -> (NoteFile, NoteFile) {
        let file = try StrokeWriterTests.note(name)
        return (file, try NoteFile(bytes: try NoteWriter.addElements(file, page: page, elements: elements)))
    }

    /// A 4 by 2 PNG in red, green, blue and three greys that are none of the 16, then two whites.
    static func colourPNG() throws -> Data { try FixtureTests.fixture("colour.png") }

    static func mainLayer(_ file: NoteFile, page index: Int = 0, pictures: [CGRect] = []) throws -> [UInt8] {
        let page = file.pages[index]
        let layer = try #require(page.layers.first { $0.name == "MAINLAYER" })
        return try file.layerPixels(layer, of: page, width: 1920, height: 2560, pictures: pictures)
    }

    @Test(.enabled(if: PageDrawing.drawsText)) func testAddedElementsReadBack() throws {
        let picture = NewElement.picture(
            rect: PageRect(x: 1000, y: 1900, width: 40, height: 20), png: try Self.colourPNG())
        let (before, after) = try Self.added("elements-tablet.note", [Self.text, picture])
        let old = try before.elements(page: 0)
        let new = try after.elements(page: 0)
        #expect(Array(new.prefix(old.count)) == old)
        #expect(new.count == old.count + 2)
        let (box, image) = (new[old.count], new[old.count + 1])
        #expect(box.content == .textBox(text: "Mac text", fontSize: 40))
        #expect(abs(box.bounds.minX - 300) < 1 && abs(box.bounds.minY - 1700) < 1 && abs(box.bounds.maxX - 899) < 1)
        #expect(image.kind == .picture)
        #expect(abs(image.bounds.minX - 1000) < 1 && abs(image.bounds.maxY - 1920) < 1)
        #expect(Set([box.record, image.record]).count == 2)
        #expect(!old.map(\.record).contains(box.record))
        // The text is drawn in the layer: some black inside its box, none outside.
        let pixels = try Self.mainLayer(after)
        #expect((1700..<1760).contains { row in (300..<900).contains { pixels[row * 1920 + $0] == 0 } })
    }

    @Test func testAColourPictureIsWrittenInMantaGreys() throws {
        let rect = PageRect(x: 1000, y: 1900, width: 40, height: 20)
        let (_, after) = try Self.added("blank.note", [.picture(rect: rect, png: try Self.colourPNG())])
        guard case .picture(let png) = try #require(try after.elements(page: 0).first).content else {
            Issue.record("no picture read back")
            return
        }
        let stored = try PageBitmap(imageData: png)
        #expect(stored.width == 40 && stored.height == 20)
        #expect(stored.pixels.allSatisfy { $0 % 17 == 0 })
        // The layer holds the same greys, each exactly, read with the picture codes as the page is
        // drawn (#912).
        let pixels = try Self.mainLayer(after, pictures: after.pictureBoxes(page: 0))
        let drawn = (rect.y..<(rect.y + rect.height)).flatMap { row in
            (rect.x..<(rect.x + rect.width)).map { pixels[row * 1920 + $0] }
        }
        #expect(drawn == stored.pixels)
        #expect(Set(drawn).count > 2)
    }

    @Test(.enabled(if: PageDrawing.drawsText)) func testATextBoxSetsPageTextBoxAndDisable() throws {
        let (fresh, written) = try Self.added("headings-tablet.note", [Self.text])
        #expect(fresh.pages[0].metadata["DISABLE"] == "none")
        #expect(written.pages[0].metadata["PAGETEXTBOX"] == "1")
        #expect(written.pages[0].metadata["DISABLE"] == "300,1700,600,60|")
        // A page that already has text boxes keeps their rectangles and adds the new one.
        let (_, more) = try Self.added("elements-tablet.note", [Self.text])
        #expect(more.pages[0].metadata["DISABLE"] == "200,600,900,54|200,1300,900,54|300,1700,600,60|")
    }

    @Test func testAHeadingAndAKeywordReadBack() throws {
        let file = try StrokeWriterTests.note("elements-tablet.note")
        let stroke = try #require(try file.elements(page: 0).first { $0.kind == .stroke })
        let frame = stroke.bounds.insetBy(dx: -4, dy: -4)
        let band = PageRect(x: Int(frame.minX), y: Int(frame.minY), width: Int(frame.width), height: Int(frame.height))
        let covered = try file.elements(page: 0).filter { $0.kind == .stroke && $0.bounds.intersects(frame) }
        let elements: [NewElement] = [
            .heading(rect: PageRect(x: 1500, y: 2300, width: 200, height: 80), style: "1000000"),
            .heading(rect: band, style: "1201000"),
            .keyword(rect: nil, text: "typed"),
            .keyword(rect: PageRect(x: 400, y: 900, width: 100, height: 50), text: "inked"),
        ]
        let after = try NoteFile(bytes: try NoteWriter.addElements(file, page: 0, elements: elements))
        let headings = try after.headings()
        #expect(headings.map(\.box) == [band, PageRect(x: 1500, y: 2300, width: 200, height: 80)])
        #expect(headings.map(\.level) == [4, 2])
        // The band's picture holds the ink it covers, in the ink's own tone.
        #expect(try after.image(of: headings[0]).pixels.contains(RattaRLE.Grey.black))
        // Its record names the strokes it covers, so the tablet draws their ink over the band again.
        #expect(try AreaRecordReading.lastRecord(after).covers == covered.map { $0.record + 1 })
        // The band is drawn in its light grey where there was no ink, the ink over it in black.
        let old = try Self.mainLayer(file)
        let new = try Self.mainLayer(after)
        let inside = (band.y..<(band.y + band.height)).flatMap { row in
            (band.x..<(band.x + band.width)).map { row * 1920 + $0 }
        }
        #expect(inside.allSatisfy { old[$0] == RattaRLE.Grey.transparent ? new[$0] == 201 : new[$0] == 0 })
        #expect(try after.keywords().map(\.text) == ["typed", "inked"])
        #expect(try after.keywords().last?.box == PageRect(x: 400, y: 900, width: 100, height: 50))
        #expect(after.footer.pairs.contains { $0.key == "KEYWORD_00010900" })
    }

    @Test(.enabled(if: PageDrawing.drawsText)) func testUntouchedPagesKeepTheirBytes() throws {
        let (before, after) = try Self.added("content.note", page: 1, [Self.text, .keyword(rect: nil, text: "k")])
        #expect(NoteDiff.untouchedChanged(before, after, edited: [1]).isEmpty)
        #expect(NoteDiff.changedPages(before, after) == [1])
        let footer = NoteWriter.footerAddress(before)
        #expect(Array(after.bytes[..<footer]) == Array(before.bytes[..<footer]))
    }

    /// The same check for a picture, which every system draws (#973).
    @Test func testAPictureLeavesTheUntouchedPagesTheirBytes() throws {
        let picture = NewElement.picture(
            rect: PageRect(x: 300, y: 1000, width: 200, height: 150), png: try Self.colourPNG())
        let (before, after) = try Self.added("content.note", page: 1, [picture])
        #expect(NoteDiff.changedPages(before, after) == [1])
        #expect(NoteDiff.untouchedChanged(before, after, edited: [1]).isEmpty)
        let footer = NoteWriter.footerAddress(before)
        #expect(Array(after.bytes[..<footer]) == Array(before.bytes[..<footer]))
    }

    @Test func testAnElementTheWriterCannotPlaceIsRefused() throws {
        let file = try StrokeWriterTests.note("blank.note")
        let refusals: [[NewElement]] = [
            [],
            [.textBox(rect: PageRect(x: 1800, y: 10, width: 200, height: 40), text: "past", fontSize: 30)],
            [.textBox(rect: PageRect(x: -1, y: 10, width: 200, height: 40), text: "past", fontSize: 30)],
            [.textBox(rect: PageRect(x: 10, y: 10, width: 200, height: 40), text: "", fontSize: 30)],
            [.picture(rect: PageRect(x: 10, y: 2500, width: 100, height: 100), png: try Self.colourPNG())],
            [.heading(rect: PageRect(x: 10, y: 10, width: 100, height: 50), style: "1000001")],
            [.keyword(rect: nil, text: "")],
        ]
        for elements in refusals {
            #expect(throws: NoteFormatError.self) { try NoteWriter.addElements(file, page: 0, elements: elements) }
        }
        let landscape = try StrokeWriterTests.note("landscape-tablet.note")
        let index = try #require(landscape.pages.firstIndex { $0.isHorizontal })
        #expect(throws: NoteFormatError.self) {
            try NoteWriter.addElements(landscape, page: index, elements: [Self.text])
        }
    }

    @Test func testTheCreationStampHasTheTabletsForm() {
        let stamp = NoteWriter.creationStamp(Date(timeIntervalSince1970: 1_000_000_000.25))
        #expect(stamp.count == 20 && stamp.allSatisfy(\.isNumber))
        #expect(stamp.hasSuffix("250000"))
    }

    /// The stamp is the computer's own time, as a formatter writes it (#969): the UTC time moved by the zone's offset
    /// on that date. A formatter in the local zone is no reference: on Linux it gives other offsets than the
    /// zone's history in some zones (#976).
    @Test func testTheCreationStampIsTheFormattersTime() throws {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = try #require(TimeZone(identifier: "UTC"))
        formatter.dateFormat = "yyyyMMddHHmmss"
        for seconds in [0, 951_782_400, 1_700_000_000, 1_735_689_599, 4_102_444_799] {
            let date = Date(timeIntervalSince1970: TimeInterval(seconds))
            let local = date.addingTimeInterval(TimeInterval(TimeZone.current.secondsFromGMT(for: date)))
            #expect(NoteWriter.creationStamp(date) == formatter.string(from: local) + "000000")
        }
    }
}

/// The last area record of page 1, read for what `ElementRecord` does not expose.
enum AreaRecordReading {
    struct Area {
        let covers: [Int]
    }

    /// The strokes a Heading band record covers: the items after its trail status.
    static func lastRecord(_ file: NoteFile) throws -> Area {
        let block = Array(try file.block(at: try #require(file.pages[0].metadata.address("TOTALPATH"))))
        var offset = NoteFile.wordSize
        var last = offset
        for _ in 0..<NoteFile.word(block, at: 0) {
            last = offset
            offset += NoteFile.wordSize + NoteFile.word(block, at: offset)
        }
        let record = Array(block[last..<offset])
        let reader = ElementRecord.Reader(bytes: record, page: 0)
        let points = NoteFile.word(record, at: ElementRecord.disabledAreas + NoteFile.wordSize)
        let trail = try reader.trail(
            after: ElementRecord.disabledAreas + 2 * NoteFile.wordSize + points * ElementRecord.pointLength)
        let count = NoteFile.word(record, at: trail.at + ElementRecord.outlineAfterTrail)
        return Area(
            covers: (0..<count).map {
                NoteFile.word(record, at: trail.at + ElementRecord.outlineAfterTrail + NoteFile.wordSize * (1 + $0))
            })
    }
}

/// A page's template changed by the Mac on route B (#337): the page points at another page's
/// stored background and keeps everything else.
@Suite struct NoteWriterStyleTests {
    static func templates() throws -> NoteFile {
        try NoteFile(data: try FixtureTests.fixture("templates.note"))
    }

    @Test func aPageTakesTheTemplateOfTheScratchPageThatLeaves() throws {
        let file = try Self.templates()
        #expect(file.pages.count == 3 && file.pages[0].style != file.pages[2].style)
        let changed = try NoteFile(bytes: try NoteWriter.changeStyle(file, pages: [0], like: 2, droppingSource: true))
        #expect(changed.pages.count == 2)
        for key in NoteWriter.styleKeys {
            #expect(changed.pages[0].metadata[key] == file.pages[2].metadata[key])
        }
        // Every other key of the page, its PAGEID and its layers among them, is kept.
        let others = { (page: Page) in page.metadata.pairs.filter { !NoteWriter.styleKeys.contains($0.key) } }
        #expect(others(changed.pages[0]) == others(file.pages[0]))
        #expect(changed.pages[1].metadata == file.pages[1].metadata)
        // The page's background draws as the scratch page's template.
        #expect(try changed.render(page: 0, ink: false).pixels == (try file.render(page: 2, ink: false)).pixels)
        // Every block before the footer is the old file's.
        let footer = NoteWriter.footerAddress(file)
        #expect(Array(changed.bytes[..<footer]) == Array(file.bytes[..<footer]))
    }

    @Test func aTemplateTheNoteStoresNeedsNoScratchPage() throws {
        let file = try Self.templates()
        let changed = try NoteFile(bytes: try NoteWriter.changeStyle(file, pages: [0, 1], like: 2))
        #expect(changed.pages.count == 3)
        #expect(changed.pages.map(\.style) == [file.pages[2].style, file.pages[2].style, file.pages[2].style])
    }

    @Test func aPageOutsideTheNoteOrAScratchPageNotLastIsRefused() throws {
        let file = try Self.templates()
        #expect(throws: NoteFormatError.badPage(5)) { try NoteWriter.changeStyle(file, pages: [5], like: 2) }
        #expect(throws: NoteFormatError.badPage(2)) { try NoteWriter.changeStyle(file, pages: [2], like: 2) }
        #expect(throws: NoteFormatError.badPage(1)) {
            try NoteWriter.changeStyle(file, pages: [0], like: 1, droppingSource: true)
        }
    }
}

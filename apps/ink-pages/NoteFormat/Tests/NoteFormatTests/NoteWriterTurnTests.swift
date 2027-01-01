import Foundation
import Testing

@testable import NoteFormat

/// A page turned between portrait and landscape by the computer (#341): its content keeps its place, in page pixels.
@Suite struct NoteWriterTurnTests {
    static func note(_ name: String) throws -> NoteFile { try NoteWriterPagesTests.note(name) }

    /// `blank.note` with `strokes` on its page, written by the shared writer.
    static func inked(_ strokes: [PenStroke]) throws -> NoteFile {
        try NoteFile(bytes: try NoteWriter.addStrokes(try note("blank"), page: 0, strokes: strokes))
    }

    static func line(_ x: Double, _ y: Double, length: Double = 300) -> PenStroke {
        PenStroke(points: [CGPoint(x: x, y: y), CGPoint(x: x + length, y: y + 40)])
    }

    /// The drawn pixels of `page` in the square both turns share, the top left 1920 x 1920.
    static func shared(_ page: PageBitmap) -> [UInt8] {
        (0..<1920).flatMap { row in page.pixels[(row * page.width)..<(row * page.width + 1920)] }
    }

    @Test func testTheWhiteTemplatesOfBothTurnsStoreTheSameBackground() throws {
        // The measured fact the turn stands on: the tablet's landscape white page and its portrait one.
        let landscape = try Self.note("landscape-tablet")
        let portrait = try Self.note("blank")
        let wide = try #require(landscape.footer.address("STYLE_style_h_white_a5x2"))
        let tall = try #require(portrait.footer.address("STYLE_style_white_a5x2"))
        #expect(try landscape.block(at: wide) == portrait.block(at: tall))
    }

    @Test func testALandscapePageOfTheTabletTurnsToPortraitAndBack() throws {
        let file = try Self.note("landscape-tablet")
        #expect(try NoteWriter.turnRefusal(file, page: 0) == nil)
        let portrait = try NoteFile(bytes: try NoteWriter.turnPage(file, page: 0))
        let page = portrait.pages[0]
        #expect(!page.isHorizontal)
        #expect(page.metadata["ORIENTATION"] == "1000")
        #expect(page.style == "style_white_a5x2")
        #expect(page.metadata["PAGEID"] == file.pages[0].metadata["PAGEID"])
        #expect(portrait.footer.address("STYLE_style_white_a5x2") != nil)
        #expect(portrait.footer["DIRTY"] == "2")
        // Every stroke keeps its box, its points and its outline, in page pixels.
        #expect(try portrait.elements(page: 0) == file.elements(page: 0))
        let before = try file.render(page: 0)
        let turned = try portrait.render(page: 0)
        #expect((turned.width, turned.height) == (1920, 2560))
        #expect(Self.shared(turned) == Self.shared(before))
        #expect(turned.pixels[(1920 * 1920)...].allSatisfy { $0 == turned.pixels.last })
        // One turn back gives the page as it was drawn, with the same elements.
        let back = try NoteFile(bytes: try NoteWriter.turnPage(portrait, page: 0))
        #expect(back.pages[0].metadata["ORIENTATION"] == "1090")
        #expect(back.pages[0].style == "style_h_white_a5x2")
        #expect(try back.render(page: 0) == before)
        #expect(try back.elements(page: 0) == file.elements(page: 0))
    }

    @Test func testAPortraitPageOfStrokesTurnsToLandscapeAndBack() throws {
        let file = try Self.inked([Self.line(100, 200), Self.line(1500, 1700, length: 400)])
        let landscape = try NoteFile(bytes: try NoteWriter.turnPage(file, page: 0))
        #expect(landscape.pages[0].isHorizontal)
        #expect(landscape.pages[0].metadata["ORIENTATION"] == "1090")
        #expect(landscape.footer.address("STYLE_style_h_white_a5x2") == file.footer.address("STYLE_style_white_a5x2"))
        #expect(try landscape.elements(page: 0) == file.elements(page: 0))
        // The turned page takes a stroke in its wide part, as a landscape page of the tablet does (#923).
        let wider = try NoteWriter.addStrokes(landscape, page: 0, strokes: [Self.line(2100, 300)])
        #expect(try NoteFile(bytes: wider).elements(page: 0).count == 3)
        let back = try NoteFile(bytes: try NoteWriter.turnPage(landscape, page: 0))
        #expect(try back.render(page: 0) == file.render(page: 0))
    }

    @Test func testInkThatWouldLeaveThePageIsNamedAndTheTurnRefused() throws {
        let file = try Self.inked([Self.line(100, 200), Self.line(300, 2300)])
        #expect(try NoteWriter.turnHides(file, page: 0) == [2])
        #expect(try NoteWriter.turnRefusal(file, page: 0) == .hidesContent)
        #expect(throws: NoteFormatError.turnRefused(.hidesContent)) { try NoteWriter.turnPage(file, page: 0) }
    }

    @Test func testWhatNoTurnedPageMeasuresIsRefusedByName() throws {
        let content = try Self.note("content")
        // A text box on page 1; grid, ruled and dot templates on the others.
        #expect(try NoteWriter.turnRefusal(content, page: 0) == .pageParts)
        #expect(try NoteWriter.turnRefusal(content, page: 1) == .template)
        #expect(try NoteWriter.turnRefusal(try Self.note("headings-tablet"), page: 0) != nil)
        // The public sample's landscape page is ruled; the erase sample holds the eraser's own records.
        let ruled = try NoteFile(data: try FixtureTests.fixture("corpus/layout-n5-20230015-horizontal-1090.note"))
        #expect(try NoteWriter.turnRefusal(ruled, page: 0) == .template)
        let erased = try NoteFile(data: try FixtureTests.fixture(ElementChangeTests.sampleName))
        #expect(try erased.pages.indices.map { try NoteWriter.turnRefusal(erased, page: $0) }.allSatisfy { $0 != nil })
        #expect(try NoteWriter.turnRefusal(try Self.note("landscape"), page: 1) == .unmeasured)
        #expect(throws: NoteFormatError.badPage(4)) { try NoteWriter.turnRefusal(content, page: 4) }
    }

    @Test func testPenStrokesWithAnAnglePerPointTurn() throws {
        // The public sample's strokes were drawn with the pen: they store an angle per point, kept as it is.
        let file = try NoteFile(
            data: try FixtureTests.fixture("corpus/stroke-n5-20260016-isolation-tools-colors-widths.note"))
        #expect(try NoteWriter.turnRefusal(file, page: 0) == nil)
        let turned = try NoteFile(bytes: try NoteWriter.turnPage(file, page: 0))
        #expect(try turned.elements(page: 0) == file.elements(page: 0))
        // Its recognized words were placed before the turn, so the page is marked as not recognized (#440).
        #expect(turned.pages[0].metadata["RECOGNSTATUS"] == "0")
        #expect(try NoteFile(bytes: try NoteWriter.turnPage(turned, page: 0)).render(page: 0) == file.render(page: 0))
    }

    @Test func testAPageOf500StrokesTurnsUnderTheCeiling() throws {
        let strokes = (0..<500).map { Self.line(100 + Double($0 % 20) * 80, 100 + Double($0 / 20) * 70, length: 60) }
        let file = try Self.inked(strokes)
        let start = Date()
        let turned = try NoteFile(bytes: try NoteWriter.turnPage(file, page: 0))
        // The 3 s ceiling of #263; a debug build.
        #expect(Date().timeIntervalSince(start) < 3)
        #expect(try turned.elements(page: 0).count == 500)
    }
}

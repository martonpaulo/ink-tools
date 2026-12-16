import Foundation
import Testing

@testable import NoteFormat

/// #649: a text box, a picture and a Heading band written with a tablet record's own values give
/// that record's bytes.
@Suite struct AreaRecordTests {
    /// The bytes of record `index` of page 1's element block, without its length word.
    static func tabletRecord(_ fixture: String, index: Int) throws -> [UInt8] {
        let file = try NoteFile(data: try FixtureTests.fixture(fixture))
        let address = try #require(file.pages[0].metadata.address(ElementRecord.key))
        let block = Array(try file.block(at: address))
        var offset = NoteFile.wordSize
        for _ in 0..<index { offset += NoteFile.wordSize + NoteFile.word(block, at: offset) }
        let length = NoteFile.word(block, at: offset)
        return Array(block[(offset + NoteFile.wordSize)..<(offset + NoteFile.wordSize + length)])
    }

    static func png(_ fixture: String) throws -> Data {
        let file = try NoteFile(data: try FixtureTests.fixture(fixture))
        for element in try file.elements(page: 0) {
            if case .picture(let png) = element.content { return png }
        }
        throw NoteFormatError.badPicture(fixture)
    }

    /// Where the stored points start in a record without its length word: after the count of
    /// disabled areas (none) and the count of points.
    static let pointsAt = ElementRecord.disabledAreas + NoteFile.wordSize

    @Test func testATextBoxRecordMatchesTheTabletsOwn() throws {
        let tablet = try Self.tabletRecord("elements-tablet.note", index: 23)
        let element = AreaElement(
            content: .textBox(text: "First text box", fontSize: 40, created: "20261126074010631237"),
            rect: PageRect(x: 200, y: 600, width: 900, height: 54))
        let written = AreaRecord.bytes(element, page: 1, number: 24)
        #expect(written.count == tablet.count)
        // The points are the tablet's to one screen unit (`AreaRecord.units`); every other byte is its own.
        let points = Self.pointsAt..<(Self.pointsAt + 5 * ElementRecord.pointLength)
        #expect(Array(written[..<points.lowerBound]) == Array(tablet[..<points.lowerBound]))
        #expect(Array(written[points.upperBound...]) == Array(tablet[points.upperBound...]))
        for at in stride(from: points.lowerBound, to: points.upperBound, by: NoteFile.wordSize) {
            #expect(abs(NoteFile.word(written, at: at) - NoteFile.word(tablet, at: at)) <= 1)
        }
    }

    @Test(arguments: [
        ("elements-tablet.note", 24, PageRect(x: 760, y: 1130, width: 400, height: 300), 25),
        ("picture-tablet.note", 0, PageRect(x: 660, y: 1080, width: 600, height: 400), 1),
    ])
    func testAPictureRecordMatchesTheTabletsOwn(fixture: String, index: Int, rect: PageRect, number: Int) throws {
        let tablet = try Self.tabletRecord(fixture, index: index)
        let element = AreaElement(content: .picture(png: try Self.png(fixture)), rect: rect)
        #expect(AreaRecord.bytes(element, page: 1, number: number) == tablet)
    }

    @Test func testAHeadingBandMatchesTheTabletsOwn() throws {
        let tablet = try Self.tabletRecord("headings-tablet.note", index: 25)
        let element = AreaElement(
            content: .heading(style: 1_157_254, covers: Array(7...12)),
            rect: PageRect(x: 298, y: 593, width: 394, height: 123))
        #expect(AreaRecord.bytes(element, page: 1, number: 26) == tablet)
    }

    @Test func testAWrittenTextBoxReadsBack() throws {
        let element = AreaElement(
            content: .textBox(text: "Mac text", fontSize: 32, created: "20261129120000000000"),
            rect: PageRect(x: 300, y: 400, width: 500, height: 60))
        let record = AreaRecord.bytes(element, page: 1, number: 3)
        let block = NoteWriter.word(1) + NoteWriter.lengthPrefixed(record)
        let read = try ElementRecord.elements(block, pageHeight: 2560, page: 0)
        let only = try #require(read.elements.first)
        #expect(only.content == .textBox(text: "Mac text", fontSize: 32))
        #expect(only.record == 2)
        #expect(abs(only.bounds.minX - 300) < 1 && abs(only.bounds.minY - 400) < 1)
        #expect(abs(only.bounds.width - 499) < 1 && abs(only.bounds.height - 59) < 1)
    }

    /// The darkest pixels' box inside `rect` of a `width`-wide picture, as (x, y, width, height).
    static func ink(_ pixels: [UInt8], width: Int, in rect: PageRect) -> [Int] {
        var (left, top, right, bottom) = (Int.max, Int.max, -1, -1)
        for y in rect.y..<(rect.y + rect.height) {
            for x in rect.x..<(rect.x + rect.width) where pixels[y * width + x] < NoteWriter.halfCoverage {
                (left, top, right, bottom) = (min(left, x), min(top, y), max(right, x), max(bottom, y))
            }
        }
        return [left, top, right - left + 1, bottom - top + 1]
    }

    /// A text box the Mac draws sits where the tablet draws it again, its insets and its letters'
    /// widths within 2 pixels; the Mac's drawing once moved by 20 pixels and grew by 5 % at the
    /// tablet's first redraw (#649).
    @Test(.enabled(if: PageDrawing.isAvailable), arguments: [("First text box", 600), ("Second text box", 1300)])
    func testATextBoxIsDrawnWhereTheTabletDrawsIt(text: String, top: Int) throws {
        let file = try NoteFile(data: try FixtureTests.fixture("elements-tablet.note"))
        let page = try file.render(page: 0, template: false)
        let rect = PageRect(x: 200, y: top, width: 900, height: 54)
        let margin = PageRect(x: rect.x - 40, y: rect.y - 40, width: rect.width + 80, height: rect.height + 80)
        let tablet = Self.ink(page.pixels, width: page.width, in: margin)
        let coverage = try PageDrawing.textCoverage(text, width: rect.width, height: rect.height, fontSize: 40)
        let whole = PageRect(x: 0, y: 0, width: rect.width, height: rect.height)
        let mac = Self.ink(coverage.map { 255 - $0 }, width: rect.width, in: whole)
        let placed = [mac[0] + rect.x, mac[1] + rect.y, mac[2], mac[3]]
        #expect(zip(placed, tablet).allSatisfy { abs($0 - $1) <= 2 }, "Mac \(placed), tablet \(tablet)")
    }
}

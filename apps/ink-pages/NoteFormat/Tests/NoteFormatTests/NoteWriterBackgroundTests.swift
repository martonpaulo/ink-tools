import Foundation
import Testing

@testable import NoteFormat

/// New pages with a PDF page or an image as their background, written by the computer (#340).
@Suite struct NoteWriterBackgroundTests {
    static func note(_ name: String) throws -> NoteFile { try NoteWriterPagesTests.note(name) }

    /// A picture of `width` x `height` of one gray.
    static func plain(_ width: Int, _ height: Int, gray: UInt8) -> PageBitmap {
        PageBitmap(width: width, height: height, pixels: [UInt8](repeating: gray, count: width * height))
    }

    static let mantaLevels = Set((0..<16).map { UInt8($0 * 17) })

    @Test func testMD5MatchesTheStandardAndTheTabletsTemplate() throws {
        #expect(MD5.hex([]) == "d41d8cd98f00b204e9800998ecf8427e")
        #expect(MD5.hex(Array("abc".utf8)) == "900150983cd24fb0d6963f7d28e17f72")
        #expect(
            MD5.hex(Array("12345678901234567890123456789012345678901234567890123456789012345678901234567890".utf8))
                == "57edf4a22be3c955ac49da2e2107b67a")
        // The tablet names its custom template by the MD5 of the PNG it stored.
        let file = try Self.note("custom-template-tablet")
        let png = try #require(try file.customTemplate(page: 0))
        #expect(file.pages[0].metadata["PAGESTYLEMD5"]?.hasPrefix(MD5.hex([UInt8](png))) == true)
    }

    @Test func testAWidePictureFillsThePageWidthCenteredInMantaGrays() throws {
        let fitted = try PageBackground.fitted(Self.plain(100, 50, gray: 100), width: 1920, height: 2560)
        #expect((fitted.width, fitted.height) == (1920, 2560))
        // 1920 x 960, from row 800: gray 100 becomes 102, the nearest of the 16.
        #expect(fitted.pixels[799 * 1920 + 960] == 255)
        #expect(fitted.pixels[800 * 1920] == 102)
        #expect(fitted.pixels[1759 * 1920 + 1919] == 102)
        #expect(fitted.pixels[1760 * 1920] == 255)
        #expect(Set(fitted.pixels).isSubset(of: Self.mantaLevels))
    }

    @Test func testAnA4PageFillsThePageHeight() throws {
        // 210 x 297: as tall as the page, 1810 wide, 55 pixels of white on each side.
        let fitted = try PageBackground.fitted(Self.plain(210, 297, gray: 0), width: 1920, height: 2560)
        let row = Array(fitted.pixels[(1280 * 1920)..<(1281 * 1920)])
        #expect(row.firstIndex(of: 0) == 55)
        #expect(row.lastIndex(of: 0) == 1864)
        #expect(fitted.pixels[0] == 255 && fitted.pixels[55] == 0 && fitted.pixels[2559 * 1920 + 55] == 0)
    }

    @Test func testAPictureOfNoPixelsIsRefused() {
        let empty = PageBitmap(width: 0, height: 0, pixels: [])
        #expect(throws: NoteFormatError.badBitmapSize(width: 0, height: 0)) {
            try PageBackground.fitted(empty, width: 1920, height: 2560)
        }
    }

    @Test func testNewPagesTakeTheirPicturesAsTheTabletStoresATemplate() throws {
        let file = try Self.note("headings-tablet")
        let first = PageBackground(name: "study-1", picture: Self.plain(300, 400, gray: 60))
        let second = PageBackground(name: "study-2", picture: Self.plain(400, 300, gray: 200))
        let bytes = try NoteWriter.addPages(
            file, at: 0, like: 0, backgrounds: [first, second], pageIDs: ["P-one", "P-two"])
        let added = try NoteFile(bytes: bytes)
        #expect(NoteWriterPagesTests.ids(added) == ["P-one", "P-two"] + NoteWriterPagesTests.ids(file))
        // Every block of the note before keeps its bytes.
        let end = NoteWriter.footerAddress(file)
        #expect(Array(bytes[..<end]) == Array(file.bytes[..<end]))
        for (offset, background) in [first, second].enumerated() {
            let page = added.pages[offset].metadata
            #expect(page["PAGESTYLE"] == "user_" + background.name)
            let png = [UInt8](try #require(try added.customTemplate(page: offset)))
            let md5 = MD5.hex(png) + "_\(png.count)"
            #expect(page["PAGESTYLEMD5"] == md5)
            #expect(added.footer["STYLE_user_\(background.name)\(md5)"] != nil)
            #expect(page["TOTALPATH"] == "0")
            let drawn = try added.render(page: offset)
            #expect(drawn.templateFailure == nil)
            #expect(drawn.pixels == (try PageBackground.fitted(background.picture, width: 1920, height: 2560)).pixels)
        }
        // The Headings of the old first page are on page 3 now.
        #expect(try added.headings().map(\.page) == file.headings().map { $0.page + 2 })
        #expect(try added.render(page: 2).pixels == file.render(page: 0).pixels)
        #expect(NoteCheck.problem(in: added) == nil)
    }

    @Test func testOnePictureTwiceIsStoredOnce() throws {
        let file = try Self.note("blank")
        let background = PageBackground(name: "same", picture: Self.plain(10, 10, gray: 0))
        let added = try NoteFile(
            bytes: try NoteWriter.addPages(
                file, at: 1, like: 0, backgrounds: [background, background], pageIDs: ["P-a", "P-b"]))
        #expect(added.pages.count == file.pages.count + 2)
        #expect(added.footer.pairs.filter { $0.key.hasPrefix("STYLE_user_same") }.count == 1)
        let layers = try [1, 2].map { page in
            try NoteFile.metadata(added.bytes, at: try #require(added.pages[page].metadata.address("BGLAYER")))
        }
        #expect(layers[0]["LAYERBITMAP"] == layers[1]["LAYERBITMAP"])
    }

    @Test(arguments: NoteWriterPagesTests.mantaNotes)
    func testUntouchedPagesKeepTheirBytes(note name: String) throws {
        let file = try Self.note(name)
        let before = try NoteWriterPagesTests.blocks(file)
        let background = PageBackground(name: "page", picture: Self.plain(20, 30, gray: 120))
        let after = try NoteFile(
            bytes: try NoteWriter.addPages(
                file, at: file.pages.count, like: 0, backgrounds: [background], pageIDs: ["P-new"]))
        for (id, address) in try NoteWriterPagesTests.blocks(after) where id != "P-new" {
            #expect(before[id] == address, "\(name): page \(id)")
        }
        #expect(after.pages.last?.style == "user_page")
    }

    @Test func testWhatTheWriterCannotWriteIsRefusedByName() throws {
        let file = try Self.note("blank")
        let picture = Self.plain(10, 10, gray: 0)
        #expect(throws: NoteFormatError.self) {
            try NoteWriter.addPages(
                file, at: 0, like: 0, backgrounds: [PageBackground(name: "a b", picture: picture)], pageIDs: ["P-a"])
        }
        #expect(throws: NoteFormatError.badPageList("each new page needs an id of its own")) {
            try NoteWriter.addPages(
                file, at: 0, like: 0, backgrounds: [PageBackground(name: "a", picture: picture)], pageIDs: [])
        }
        #expect(throws: NoteFormatError.badPageList("no picture was given")) {
            try NoteWriter.addPages(file, at: 0, like: 0, backgrounds: [], pageIDs: [])
        }
        let landscape = try Self.note("landscape-tablet")
        let turned = try #require(landscape.pages.indices.first { landscape.pages[$0].isHorizontal })
        #expect(throws: NoteFormatError.self) {
            try NoteWriter.addPages(
                landscape, at: 0, like: turned, backgrounds: [PageBackground(name: "a", picture: picture)],
                pageIDs: ["P-a"])
        }
    }
}

/// Backgrounds fitted in the browser extension before they are written (#340): the preview a Cancel drops.
@Suite struct FittedBackgroundTests {
    static let page = (width: 1920, height: 2560)

    static func fittedPNG(gray: UInt8) throws -> [UInt8] {
        try PageBackground.fittedPNG(NoteWriterBackgroundTests.plain(30, 40, gray: gray), width: 1920, height: 2560)
    }

    @Test func testAFittedPictureIsWrittenAsTheWriterFitsIt() throws {
        let file = try NoteWriterBackgroundTests.note("blank")
        let picture = NoteWriterBackgroundTests.plain(30, 40, gray: 90)
        let png = try Self.fittedPNG(gray: 90)
        let fitted = try PageBackground.Fitted(name: "study", png: png, width: 1920, height: 2560)
        let written = try NoteWriter.addPages(file, at: 1, like: 0, fitted: [fitted], pageIDs: ["P-one"])
        let direct = try NoteWriter.addPages(
            file, at: 1, like: 0, backgrounds: [PageBackground(name: "study", picture: picture)], pageIDs: ["P-one"])
        #expect(written == direct)
        #expect(try NoteFile(bytes: written).customTemplate(page: 1).map { [UInt8]($0) } == png)
    }

    @Test func testAPictureThatIsNotAFittedBackgroundIsRefused() throws {
        let png = try Self.fittedPNG(gray: 0)
        // Another page size.
        #expect(throws: NoteFormatError.badPicture("a")) {
            try PageBackground.Fitted(name: "a", png: png, width: 1920, height: 2559)
        }
        // A gray that is none of the screen's 16.
        let off = try PortablePNG.encode(NoteWriterBackgroundTests.plain(1920, 2560, gray: 100))
        #expect(throws: NoteFormatError.badPicture("a")) {
            try PageBackground.Fitted(name: "a", png: off, width: 1920, height: 2560)
        }
        // A PNG cut short, and bytes that are no PNG.
        #expect(throws: NoteFormatError.self) {
            try PageBackground.Fitted(name: "a", png: Array(png.dropLast(20)), width: 1920, height: 2560)
        }
        #expect(throws: NoteFormatError.self) {
            try PageBackground.Fitted(name: "a", png: [1, 2, 3], width: 1920, height: 2560)
        }
    }

    @Test func testABackgroundOfAnotherPageSizeIsNotWritten() throws {
        let file = try NoteWriterBackgroundTests.note("blank")
        let small = try PageBackground.fittedPNG(NoteWriterBackgroundTests.plain(3, 4, gray: 0), width: 30, height: 40)
        let fitted = try PageBackground.Fitted(name: "small", png: small, width: 30, height: 40)
        #expect(throws: NoteFormatError.badPicture("small")) {
            try NoteWriter.addPages(file, at: 0, like: 0, fitted: [fitted], pageIDs: ["P-a"])
        }
    }

    @Test(arguments: [
        ("Chapter 3.pdf", "Chapter_3"), ("scan.page.png", "scan_page"), ("  résumé!.jpg", "r_sum"), (".png", "png"),
        ("notes", "notes"), ("***.png", "background"), ("a__b-c.png", "a__b-c"),
        (String(repeating: "x", count: 70) + ".png", String(repeating: "x", count: 64)),
    ])
    func testAFileNameBecomesATemplateName(file: String, name: String) {
        #expect(PageBackground.templateName(file) == name)
    }

    @Test func testNewPagesOfABackgroundAreRefusedWhereAddPagesRefusesThem() throws {
        #expect(NoteWriter.backgroundRefusal(try NoteWriterBackgroundTests.note("blank"), like: 0) == nil)
        let landscape = try NoteWriterBackgroundTests.note("landscape-tablet")
        let turned = try #require(landscape.pages.indices.first { landscape.pages[$0].isHorizontal })
        #expect(NoteWriter.backgroundRefusal(landscape, like: turned) == .unmeasured)
        #expect(NoteWriter.backgroundRefusal(try NoteWriterBackgroundTests.note("nomad"), like: 0) == .unmeasured)
    }
}

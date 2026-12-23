import Foundation
import Testing

@testable import NoteFormat

/// What the reader needs where the system has less: a picture reader from outside, and numbers of a file
/// that `Int` may not hold, as in WebAssembly (#969).
@Suite struct PortableReaderTests {
    static func reader(
        declares declared: (width: Int, height: Int) = (TemplateTests.width, TemplateTests.height),
        gives bitmap: PageBitmap
    ) -> TemplatePictureReader {
        TemplatePictureReader(size: { _ in declared }, bitmap: { _ in bitmap })
    }

    static let grey = PageBitmap(
        width: TemplateTests.width, height: TemplateTests.height,
        pixels: [UInt8](repeating: 200, count: TemplateTests.width * TemplateTests.height))

    @Test func aCustomTemplateIsDrawnFromThePictureGiven() throws {
        let file = try NoteFile(data: try FixtureTests.fixture("custom-template.note"))
        #expect(try file.customTemplate(page: 0) == (try FixtureTests.fixture("custom-template-background.png")))
        let drawn = try file.render(page: 0, reader: Self.reader(gives: Self.grey))
        #expect(drawn.templateFailure == nil)
        #expect(drawn.pixels[0] == 200)
        #expect(
            drawn.pixels[TemplateTests.ink.y.lowerBound * drawn.width + TemplateTests.ink.x.lowerBound]
                == RattaRLE.Grey.black)
    }

    /// Another size than the page's, declared or given: the ink stays, and the page says why it has no template.
    @Test func aPictureOfAnotherSizeIsNotDrawn() throws {
        let file = try NoteFile(data: try FixtureTests.fixture("custom-template.note"))
        let small = PageBitmap(width: 1, height: 1, pixels: [200])
        let short = PageBitmap(width: Self.grey.width, height: Self.grey.height, pixels: [200])
        for reader in [
            Self.reader(declares: (1, 1), gives: Self.grey), Self.reader(gives: small), Self.reader(gives: short),
        ] {
            let drawn = try file.render(page: 0, reader: reader)
            #expect(drawn.templateFailure != nil)
            #expect(drawn.pixels[0] == RattaRLE.Grey.transparent)
        }
    }

    @Test func aBuiltInTemplateIsNoCustomOne() throws {
        let file = try NoteFile(data: try FixtureTests.fixture("templates.note"))
        for page in file.pages.indices { #expect(try file.customTemplate(page: page) == nil) }
        #expect(throws: NoteFormatError.badPage(99)) { try file.customTemplate(page: 99) }
    }

    @Test func aNumberTooLargeForTheSystemReadsAsTheLargest() {
        #expect(Metadata.address(text: "42") == 42)
        #expect(Metadata.address(text: String(Int64.max)) == Int.max)
        #expect(Metadata.address(text: "99999999999999999999") == nil)
        #expect(Metadata.address(text: "x") == nil)
        #expect(NoteFile.word([0xFF, 0xFF, 0xFF, 0xFF], at: 0) == Int(clamping: UInt32.max))
        #expect(NoteFile.bits([1, 0, 0, 0x80], at: 0) == 0x8000_0001)
    }

    /// The count of disabled areas is refused before it is multiplied by an area's length.
    @Test func aCountOfAreasPastTheRecordIsRefused() throws {
        var bytes = [UInt8](repeating: 0, count: 1024)
        let start = ElementRecord.disabledAreas + ElementRecord.word
        #expect(try ElementRecord.Reader(bytes: bytes, page: 0).pointsStart(number: 0) == start)
        for index in 0..<ElementRecord.word { bytes[ElementRecord.disabledAreas + index] = 0xFF }
        let reader = ElementRecord.Reader(bytes: bytes, page: 0)
        #expect(throws: NoteFormatError.self) { try reader.pointsStart(number: 0) }
    }

    /// The forms a layer's fields take in `LAYERINFO`: a value it lacks, or cannot be read, is the default.
    @Test(arguments: [
        (##"[{"layerId"#1,"isVisible"#false}]"##, ["LAYER1": false]),
        (##"[{"layerId"#0,"isVisible"#0},{"isBackgroundLayer"#1}]"##, ["MAINLAYER": false, "BGLAYER": true]),
        (##"[{"layerId"#2}]"##, ["LAYER2": true]),
        (##"[{"layerId"#"2","isVisible"#"no"}]"##, ["MAINLAYER": true]),
        (##"[{"layerId"#2},7]"##, [:]),
        ("no list", [:]),
    ])
    func aLayersFieldsAreRead(info: String, shown: [String: Bool]) {
        let page = Page(metadata: Metadata(pairs: [.init(key: "LAYERINFO", value: info)]), layers: [])
        #expect(page.visibility == shown)
    }
}

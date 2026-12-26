import Foundation
import Testing

@testable import NoteFormat

/// The portable drawing writes text on Linux and in WebAssembly too (#976), beside strokes and pictures (#973).
@Suite struct PageDrawingTests {
    @Test func everySystemDrawsText() throws {
        #expect(PageDrawing.drawsText)
        let coverage = try PageDrawing.textCoverage("Ink", width: 90, height: 40, fontSize: 30)
        #expect(coverage.count == 90 * 40)
        #expect(coverage.contains { $0 >= NoteWriter.halfCoverage })
    }

    @Test func aStrokeAPictureAndATextAreDrawn() throws {
        let blank = try StrokeWriterTests.note("blank.note")
        let png = try FixtureTests.fixture("colour.png")
        _ = try NoteWriter.addStrokes(blank, page: 0, strokes: [PenStroke(points: StrokeWriterTests.wave)])
        _ = try NoteWriter.addElements(
            blank, page: 0,
            elements: [.picture(rect: PageRect(x: 10, y: 10, width: 8, height: 4), png: png), AreaWriterTests.text])
        _ = try NoteFile(data: try FixtureTests.fixture("custom-template.note")).render(page: 0)
    }

    /// The browser decodes a JPEG before it reaches the writer; here it is refused by its name.
    #if !canImport(CoreGraphics)
        @Test func aJPEGIsRefusedByName() {
            let jpeg = Data([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00])
            #expect(throws: NoteFormatError.unsupportedPicture("JPEG")) { try PageBitmap(imageData: jpeg) }
            #expect(throws: NoteFormatError.unsupportedPicture("JPEG")) { try PageDrawing.pictureSize(jpeg) }
        }
    #endif
}

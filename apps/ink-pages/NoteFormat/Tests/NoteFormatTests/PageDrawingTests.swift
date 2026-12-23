import Foundation
import Testing

@testable import NoteFormat

/// On a system with no font that matches the tablet's, a text is refused by name: never a blank
/// page, never a note written without its text (#905, #973). Strokes and pictures are drawn there.
@Suite(.enabled(if: !PageDrawing.drawsText)) struct PageDrawingTests {
    @Test func everyTextIsRefused() throws {
        let blank = try StrokeWriterTests.note("blank.note")
        let calls: [() throws -> Void] = [
            { _ = try NoteWriter.addElements(blank, page: 0, elements: [AreaWriterTests.text]) },
            {
                _ = try NoteWriter.drawText(
                    blank, page: 0, text: "Ink", in: PageRect(x: 0, y: 0, width: 90, height: 40), fontSize: 30)
            },
            { _ = try PageDrawing.textCoverage("Ink", width: 90, height: 40, fontSize: 30) },
        ]
        for call in calls { #expect(throws: NoteFormatError.textUnavailable) { try call() } }
    }

    @Test func aStrokeAndAPictureAreDrawnBesideARefusedText() throws {
        let blank = try StrokeWriterTests.note("blank.note")
        let png = try FixtureTests.fixture("colour.png")
        _ = try NoteWriter.addStrokes(blank, page: 0, strokes: [PenStroke(points: StrokeWriterTests.wave)])
        _ = try NoteWriter.addElements(
            blank, page: 0, elements: [.picture(rect: PageRect(x: 10, y: 10, width: 8, height: 4), png: png)])
        _ = try NoteFile(data: try FixtureTests.fixture("custom-template.note")).render(page: 0)
    }

    /// The browser decodes a JPEG before it reaches the writer; here it is refused by its name.
    @Test func aJPEGIsRefusedByName() {
        let jpeg = Data([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00])
        #expect(throws: NoteFormatError.unsupportedPicture("JPEG")) { try PageBitmap(imageData: jpeg) }
        #expect(throws: NoteFormatError.unsupportedPicture("JPEG")) { try PageDrawing.pictureSize(jpeg) }
    }
}

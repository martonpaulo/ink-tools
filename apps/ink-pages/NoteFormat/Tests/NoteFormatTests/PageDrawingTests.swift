import Foundation
import Testing

@testable import NoteFormat

/// On a system with no CoreGraphics, whatever needs a drawing is refused by name: never a blank
/// page, never a note written without its ink (#905).
@Suite(.enabled(if: !PageDrawing.isAvailable)) struct PageDrawingTests {
    @Test func everyDrawingCallIsRefused() throws {
        let blank = try StrokeWriterTests.note("blank.note")
        let custom = try NoteFile(data: try FixtureTests.fixture("custom-template.note"))
        let png = try FixtureTests.fixture("colour.png")
        let stroke = PenStroke(points: StrokeWriterTests.wave)
        let calls: [() throws -> Void] = [
            { _ = try PageBitmap(imageData: png) },
            { _ = try PageBitmap(width: 1, height: 1, pixels: [0]).pngData() },
            { _ = try custom.render(page: 0) },
            { _ = try NoteWriter.addStrokes(blank, page: 0, strokes: [stroke]) },
            { _ = try NoteWriter.addElements(blank, page: 0, elements: [AreaWriterTests.text]) },
        ]
        for call in calls { #expect(throws: NoteFormatError.drawingUnavailable) { try call() } }
    }
}

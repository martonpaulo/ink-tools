import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import Testing

/// A shape written by a computer with no tablet, as one pen stroke along its outline (#973).
@Suite struct ShapeStrokesTests {
    static let page = CGSize(width: 1920, height: 2560)

    @Test func aLineIsItsTwoEndsAndAPolygonClosesOnItsFirstCorner() {
        let line = GeometryShape.line(from: CGPoint(x: 10.4, y: 20.6), to: CGPoint(x: 40, y: 20))
        #expect(line.strokePoints == [CGPoint(x: 10, y: 21), CGPoint(x: 40, y: 20)])
        let corners = [CGPoint(x: 10, y: 10), CGPoint(x: 50, y: 10), CGPoint(x: 30, y: 40)]
        #expect(GeometryShape.polygon(corners).strokePoints == corners + [corners[0]])
    }

    @Test func anEllipseIsClosedOnItsOutlineAtWholePixels() {
        let center = CGPoint(x: 500, y: 750)
        let points = GeometryShape.ellipse(center: center, horizontal: 200, vertical: 150).strokePoints
        #expect(points.first == points.last)
        #expect(points.count > 100 && points.count <= 721)
        #expect(points.allSatisfy { $0.x == $0.x.rounded() && $0.y == $0.y.rounded() })
        #expect(zip(points, points.dropFirst()).allSatisfy { $0 != $1 })
        // Each point lies on the ellipse to within the pixel it was rounded to.
        for point in points {
            let (x, y) = ((point.x - center.x) / 200, (point.y - center.y) / 150)
            #expect(abs((x * x + y * y).squareRoot() - 1) < 0.005)
        }
        let small = GeometryShape.ellipse(center: center, horizontal: 2, vertical: 1).strokePoints
        #expect(small.count >= 2 && small.first == small.last)
    }

    /// Every shape of Insert › Shape is written as a stroke that reads back on its page, and the
    /// other pages keep their bytes.
    @Test(arguments: ShapeKind.allCases) func everyShapeIsWrittenAsAStroke(kind: ShapeKind) throws {
        let note = try Fixtures.note("content.note")
        let shape = ShapeDrawing.shape(
            kind, from: CGPoint(x: 300, y: 600), to: CGPoint(x: 700, y: 900), constrained: false, page: Self.page)
        let stroke = PenStroke(points: shape.strokePoints, thickness: ShapeDrawing.penWidth)
        let written = try NoteFile(bytes: try NoteWriter.addStrokes(note, page: 1, strokes: [stroke]))
        #expect(NoteDiff.untouchedChanged(note, written, edited: [1]).isEmpty)
        let element = try #require(try written.elements(page: 1).last)
        #expect(element.content == .stroke(penColor: 0, thickness: ShapeDrawing.penWidth))
        let box = shape.box
        #expect(
            abs(element.bounds.minX - CGFloat(box.left)) <= 3 && abs(element.bounds.maxY - CGFloat(box.bottom)) <= 3)
    }
}

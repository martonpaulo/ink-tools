import Foundation
import InkPagesKit
import Testing

/// A shape read back from its stored points (#884), dense as the tablet writes an ellipse.
@Suite struct ShapeReadingTests {
    /// An ellipse's outline of `count` points round `center`, turned by `degrees`.
    static func outline(
        center: CGPoint, horizontal: Double, vertical: Double, degrees: Double = 0, count: Int = 6000
    ) -> [CGPoint] {
        let turn = degrees * .pi / 180
        return (0...count).map { step in
            let angle = 2 * Double.pi * Double(step) / Double(count)
            let (x, y) = (horizontal * cos(angle), vertical * sin(angle))
            return CGPoint(x: center.x + x * cos(turn) - y * sin(turn), y: center.y + x * sin(turn) + y * cos(turn))
        }
    }

    @Test func aLineReadsFromItsEndsAndNothingElseDoes() {
        let (from, to) = (CGPoint(x: 200, y: 300), CGPoint(x: 700, y: 420))
        #expect(GeometryShape(lineThrough: [from, to]) == .line(from: from, to: to))
        #expect(GeometryShape(lineThrough: [from, CGPoint(x: 450, y: 361), to]) == .line(from: from, to: to))
        #expect(GeometryShape(lineThrough: [from, CGPoint(x: 450, y: 400), to]) == nil, "a corner")
        #expect(GeometryShape(lineThrough: [from, CGPoint(x: 800, y: 444), to]) == nil, "past its end")
        #expect(GeometryShape(lineThrough: [from, from]) == nil)
        #expect(GeometryShape(lineThrough: []) == nil)
    }

    @Test func aClosedOutlineReadsAsItsCorners() {
        let corners = [CGPoint(x: 1, y: 1), CGPoint(x: 90, y: 1), CGPoint(x: 90, y: 60)]
        #expect(GeometryShape(polygonOutline: corners + [corners[0]]) == .polygon(corners))
        #expect(GeometryShape(polygonOutline: corners) == nil, "open")
        #expect(GeometryShape(polygonOutline: [corners[0], corners[1], corners[0]]) == nil, "two corners")
        let ring = Self.outline(center: CGPoint(x: 500, y: 500), horizontal: 90, vertical: 90, count: 64)
        #expect(GeometryShape(polygonOutline: ring) == nil, "64 corners and the closing point")
        #expect(GeometryShape(polygonOutline: []) == nil)
    }

    @Test(arguments: [(180.0, 110.0), (110, 180), (200, 200), (900, 3)])
    func anUnturnedOutlineReadsAsItsRadii(horizontal: Double, vertical: Double) {
        let center = CGPoint(x: 950.4, y: 1200.3)
        let points = Self.outline(center: center, horizontal: horizontal, vertical: vertical)
        #expect(
            GeometryShape(ellipseOutline: points)
                == .ellipse(center: CGPoint(x: 950, y: 1200), horizontal: Int(horizontal), vertical: Int(vertical)))
    }

    /// The helper inserts an ellipse unturned only, so a turned one stays its outline.
    @Test func aTurnedEllipseOrAnotherOutlineIsNoEllipse() {
        let center = CGPoint(x: 900, y: 900)
        let turned = Self.outline(center: center, horizontal: 300, vertical: 100, degrees: 30)
        #expect(GeometryShape(ellipseOutline: turned) == nil)
        let square = [CGPoint(x: 0, y: 0), CGPoint(x: 99, y: 0), CGPoint(x: 99, y: 99), CGPoint(x: 0, y: 99)]
        #expect(GeometryShape(ellipseOutline: square) == nil)
        #expect(GeometryShape(ellipseOutline: [center, center]) == nil)
        #expect(GeometryShape(ellipseOutline: []) == nil)
    }
}

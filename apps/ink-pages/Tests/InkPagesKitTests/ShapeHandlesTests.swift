import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import Testing

/// The handles of a selected shape, and the shape a drag on one makes (#352).
@Suite struct ShapeHandlesTests {
    static let page = CGSize(width: 1404, height: 1872)

    private func handles(_ shape: GeometryShape) throws -> ShapeHandles {
        try #require(ShapeHandles(shape, page: Self.page))
    }

    private func drag(_ handles: ShapeHandles, _ handle: Int, _ x: CGFloat, _ y: CGFloat, shift: Bool = false)
        throws -> GeometryShape
    {
        try #require(handles.dragged(handle, to: CGPoint(x: x, y: y), constrained: shift, page: Self.page))
    }

    /// The shape a record of the tablet stores as `points`, as the note is read again: a line's two
    /// ends, a polygon closed on its first corner, an ellipse's outline.
    private func readAgain(_ shape: GeometryShape) throws -> ShapeHandles {
        let stored: String
        switch shape {
        case .line: stored = "straightLine"
        case .polygon: stored = "GEO_polygon"
        case .ellipse: stored = "GEO_ellipse"
        }
        let read = try #require(ShapeHandles.shape(stored: stored, points: shape.strokePoints))
        return try handles(read)
    }

    /// `shapes-tablet.note`, drawn with the tablet's own tools (#884): a line, a rectangle and an
    /// ellipse, each read with its handles.
    @Test func theTabletsOwnShapesShowHandles() throws {
        let elements = try Fixtures.note("shapes-tablet.note").elements(page: 0)
        let read = try elements.map { element in
            let stored = try #require(element.shape?.rawValue)
            let shape = try #require(ShapeHandles.shape(stored: stored, points: element.points))
            return try handles(shape)
        }
        #expect(read.map(\.kind) == [.line, .rectangle, .ellipse])
        // The tablet keeps a shape's points at parts of a pixel: 200.12, 300.12 for the line's start.
        let ends = [CGPoint(x: 200, y: 300), CGPoint(x: 700, y: 420)]
        #expect(zip(read[0].handles, ends).allSatisfy { abs($0.x - $1.x) < 0.5 && abs($0.y - $1.y) < 0.5 })
        #expect(read.map(\.handles.count) == [2, 4, 4])
        // The ellipse's handles are its box's corners: radii 180 and 110.
        let box = EditRect(around: read[2].handles)
        #expect((box.right - box.left, box.bottom - box.top) == (360, 220))
    }

    /// A line, an arrow, a rectangle and an ellipse change by a handle and read again as the same kind.
    @Test(arguments: [ShapeKind.line, .arrow, .rectangle, .ellipse])
    func eachShapeStaysItsKindWhenReadAgain(kind: ShapeKind) throws {
        let drawn = ShapeDrawing.shape(
            kind, from: CGPoint(x: 300, y: 400), to: CGPoint(x: 700, y: 800), constrained: false, page: Self.page)
        let before = try handles(drawn)
        let after = try readAgain(try drag(before, 1, 900, 1100))
        #expect(after.kind == before.kind)
        #expect(after.handles != before.handles)
    }

    @Test func aLineOrAnArrowMovesOnlyTheEndDragged() throws {
        let line = try handles(.line(from: CGPoint(x: 100, y: 100), to: CGPoint(x: 500, y: 100)))
        #expect(try drag(line, 0, 50, 300) == .line(from: CGPoint(x: 50, y: 300), to: CGPoint(x: 500, y: 100)))
        // Shift keeps a multiple of 45° from the end that stays.
        guard case .line(_, let to) = try drag(line, 1, 900, 130, shift: true) else {
            Issue.record("not a line")
            return
        }
        #expect(abs(to.y - 100) < 0.001)
        let (tail, tip) = (CGPoint(x: 100, y: 500), CGPoint(x: 500, y: 500))
        let arrow = try handles(ShapeDrawing.shape(.arrow, from: tail, to: tip, constrained: false, page: Self.page))
        #expect(arrow.kind == .arrow && arrow.handles == [tail, tip])
        let moved = try handles(try drag(arrow, 1, 500, 900))
        #expect(moved.kind == .arrow && moved.handles == [tail, CGPoint(x: 500, y: 900)])
    }

    @Test func aRectangleOrAnEllipseKeepsTheOppositeCorner() throws {
        let rectangle = try handles(
            .polygon([
                CGPoint(x: 100, y: 100), CGPoint(x: 400, y: 100), CGPoint(x: 400, y: 300), CGPoint(x: 100, y: 300),
            ]))
        #expect(rectangle.kind == .rectangle)
        // The bottom right corner dragged past the top left one: the box grows away from it.
        #expect(try drag(rectangle, 2, 600, 700).box == EditRect(left: 100, top: 100, right: 600, bottom: 700))
        #expect(try drag(rectangle, 2, 50, 50).box == EditRect(left: 50, top: 50, right: 100, bottom: 100))
        // Shift keeps it square, and the smallest side of a drawn shape holds.
        #expect(
            try drag(rectangle, 2, 600, 300, shift: true).box == EditRect(left: 100, top: 100, right: 600, bottom: 600))
        #expect(try drag(rectangle, 2, 101, 101).box == EditRect(left: 100, top: 100, right: 116, bottom: 116))
        let ellipse = try handles(.ellipse(center: CGPoint(x: 500, y: 500), horizontal: 200, vertical: 100))
        #expect(ellipse.kind == .ellipse)
        #expect(
            try drag(ellipse, 0, 100, 200) == .ellipse(center: CGPoint(x: 400, y: 400), horizontal: 300, vertical: 200))
    }

    @Test func aDragOffThePageIsKeptOnIt() throws {
        let line = try handles(.line(from: CGPoint(x: 100, y: 100), to: CGPoint(x: 500, y: 100)))
        #expect(try drag(line, 1, 5000, -40) == .line(from: CGPoint(x: 100, y: 100), to: CGPoint(x: 1404, y: 0)))
        let triangle = try handles(
            .polygon([CGPoint(x: 200, y: 100), CGPoint(x: 300, y: 300), CGPoint(x: 100, y: 300)]))
        #expect(triangle.kind == .polygon)
        #expect(
            try drag(triangle, 0, -10, 2000)
                == .polygon([CGPoint(x: 0, y: 1872), CGPoint(x: 300, y: 300), CGPoint(x: 100, y: 300)]))
    }

    /// A shape with no handles is moved whole: a rounded rectangle's 32 corners, and the points of a
    /// turned ellipse or of a kind the rules do not know, which read as no shape at all.
    @Test func aShapeTheRulesDoNotKnowShowsNoHandles() throws {
        let rounded = ShapeDrawing.shape(
            .roundedRectangle, from: CGPoint(x: 100, y: 100), to: CGPoint(x: 500, y: 400), constrained: false,
            page: Self.page)
        #expect(ShapeHandles(rounded, page: Self.page) == nil)
        let turned = (0...600).map { step in
            let angle = 2 * Double.pi * Double(step) / 600
            let (x, y) = (300 * cos(angle), 100 * sin(angle))
            return CGPoint(x: 700 + x * cos(0.5) - y * sin(0.5), y: 700 + x * sin(0.5) + y * cos(0.5))
        }
        #expect(ShapeHandles.shape(stored: "GEO_ellipse", points: turned) == nil)
        #expect(ShapeHandles.shape(stored: "fiveStarsSignal", points: [CGPoint(x: 1, y: 1)]) == nil)
        let line = try handles(.line(from: CGPoint(x: 1, y: 1), to: CGPoint(x: 90, y: 1)))
        #expect(line.dragged(2, to: .zero, constrained: false, page: Self.page) == nil)
    }
}

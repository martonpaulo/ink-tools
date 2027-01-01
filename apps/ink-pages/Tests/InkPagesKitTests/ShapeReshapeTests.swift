import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import Testing

/// The edit a drag on a shape's handle makes, and its read-back (#352).
@Suite struct ShapeReshapeTests {
    static let page = CGSize(width: 1404, height: 1872)

    private func handles(_ shape: GeometryShape) throws -> ShapeHandles {
        try #require(ShapeHandles(shape, page: Self.page))
    }

    /// How the tablet stores `shape`'s record: its kind name and its points.
    private func stored(_ shape: GeometryShape) -> ShapeHandles.StoredRecord {
        switch shape {
        case .line: ("straightLine", shape.strokePoints)
        case .polygon: ("GEO_polygon", shape.strokePoints)
        case .ellipse: ("GEO_ellipse", shape.strokePoints)
        }
    }

    /// The helper's JSON of `element`, its keys sorted.
    private func json(_ element: HelperElement) throws -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        return try #require(String(bytes: try encoder.encode(element), encoding: .utf8))
    }

    /// The tablet's own line of `shapes-tablet.note`, dragged by its start, is sent as a `geometry` element in the
    /// stored shape's tone and width, and stored again it reads back as the same line.
    @Test func theTabletsOwnLineIsSentAsAGeometryElement() throws {
        let line = try #require(try Fixtures.note("shapes-tablet.note").elements(page: 0).first)
        guard case .stroke(let penColor, let thickness) = line.content else {
            Issue.record("not a stroke")
            return
        }
        let kind = try #require(line.shape?.rawValue)
        let shape = try #require(ShapeHandles.shape(stored: kind, points: line.points))
        let made = try #require(
            try handles(shape).dragged(0, to: CGPoint(x: 100, y: 200), constrained: false, page: Self.page))
        let element = try #require(ShapeHandles.element(made, penColor: penColor, thickness: thickness))
        #expect(
            try json(element)
                == #"{"kind":"geometry","penColor":0,"penWidth":400,"points":[[100,200],[700,420]],"shape":"straightLine"}"#
        )
        let after = try handles(made)
        let record = stored(made)
        let name = try #require(record.stored)
        #expect(
            ShapeHandles.readsBack(
                kind: after.kind, handles: after.handles, stored: name, points: record.points, page: Self.page))
    }

    /// A tone that is no pen tone, and a width the helper's geometry element does not take, are refused by name.
    @Test func aStoredToneOrWidthTheHelperCannotTakeIsRefused() {
        #expect(ShapeHandles.refusal(penColor: 0, thickness: 400) == nil)
        #expect(ShapeHandles.refusal(penColor: 7, thickness: 400) == .tone)
        #expect(ShapeHandles.refusal(penColor: 0, thickness: 50) == .width)
        #expect(ShapeHandles.refusal(penColor: 0x9D, thickness: 6000) == .width)
        let line = GeometryShape.line(from: .zero, to: CGPoint(x: 10, y: 10))
        #expect(ShapeHandles.element(line, penColor: 7, thickness: 400) == nil)
    }

    /// Each kind changed by a handle reads back as itself where the drag left it, and never as another kind or
    /// at the place before the drag.
    @Test(arguments: [ShapeKind.line, .arrow, .rectangle, .ellipse])
    func eachKindReadsBackWhereTheDragLeftIt(kind: ShapeKind) throws {
        let drawn = ShapeDrawing.shape(
            kind, from: CGPoint(x: 300, y: 400), to: CGPoint(x: 700, y: 800), constrained: false, page: Self.page)
        let before = try handles(drawn)
        let made = try #require(before.dragged(1, to: CGPoint(x: 900, y: 1100), constrained: false, page: Self.page))
        let after = try handles(made)
        let (now, old) = (stored(made), stored(drawn))
        let reads = { (handles: ShapeHandles, record: ShapeHandles.StoredRecord) in
            ShapeHandles.readsBack(
                kind: handles.kind, handles: handles.handles, stored: record.stored ?? "", points: record.points,
                page: Self.page)
        }
        #expect(reads(after, now))
        #expect(!reads(after, old))
        let other: ShapeHandles.Kind = after.kind == .ellipse ? .rectangle : .ellipse
        #expect(
            !ShapeHandles.readsBack(
                kind: other, handles: after.handles, stored: now.stored ?? "", points: now.points, page: Self.page))
    }

    /// The page read again holds the new shape in place of the old one, and nothing else more or less.
    @Test func theNewShapeReplacesTheOldOne() throws {
        let rectangle = ShapeDrawing.shape(
            .rectangle, from: CGPoint(x: 100, y: 100), to: CGPoint(x: 400, y: 300), constrained: false,
            page: Self.page)
        let made = try #require(
            try handles(rectangle).dragged(2, to: CGPoint(x: 600, y: 700), constrained: false, page: Self.page))
        let after = try handles(made)
        let ink: ShapeHandles.StoredRecord = (nil, [CGPoint(x: 10, y: 10), CGPoint(x: 50, y: 20)])
        let replaced = { (kept: [ShapeHandles.StoredRecord], now: [ShapeHandles.StoredRecord]) in
            ShapeHandles.replaced(kind: after.kind, handles: after.handles, kept: kept, now: now, page: Self.page)
        }
        #expect(replaced([ink], [ink, stored(made)]))
        // The old shape left on the page: the delete did not happen.
        #expect(!replaced([ink], [ink, stored(rectangle), stored(made)]))
        // No new shape: the insert did not happen, or it landed as another kind.
        #expect(!replaced([ink], [ink]))
        #expect(!replaced([ink], [ink, (nil, made.strokePoints)]))
        // An equal shape already on the page still needs one more.
        #expect(replaced([ink, stored(made)], [ink, stored(made), stored(made)]))
        #expect(!replaced([ink, stored(made)], [ink, stored(made), stored(rectangle)]))
    }
}

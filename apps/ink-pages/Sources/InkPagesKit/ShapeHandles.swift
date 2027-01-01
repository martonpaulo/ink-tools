// The handles of a selected shape, and the shape a drag on one makes (#352): a line and an arrow by
// their two ends, a rectangle and an ellipse by the corners of their box, another polygon by its
// corners. Every new shape is the same kind of shape, so the tablet keeps it as its own geometry
// element; a shape this file does not know has no handle and is moved whole. Pure geometry in page
// pixels: the page draws the handles, and the write path sends the new shape.
import PortableFoundation

/// A shape the person can change by its handles (#352).
public struct ShapeHandles: Sendable, Equatable {
    /// What the handles change, as the person sees the shape.
    public enum Kind: String, Sendable, Equatable, Codable {
        case line, arrow, rectangle, ellipse, polygon
    }

    /// The most corners a polygon has and still shows a handle on each; a rounded rectangle, of 32,
    /// shows none and is moved whole.
    /// shortcut: a rounded rectangle has no handles, upgrade when one is asked to keep its corners round.
    public static let mostPolygonHandles = 8

    /// The corners of a rectangle, as `ShapeDrawing` draws one.
    static let rectangleCorners = 4

    public let kind: Kind
    public let shape: GeometryShape
    /// Where each handle is, in page pixels, in the order `dragged` numbers them.
    public let handles: [CGPoint]

    /// The handles of `shape` on a page of `page` pixels; nil for a shape with none, moved whole.
    public init?(_ shape: GeometryShape, page: CGSize) {
        self.shape = shape
        switch shape {
        case .line(let from, let to):
            (kind, handles) = (.line, [from, to])
        case .ellipse:
            (kind, handles) = (.ellipse, Self.corners(of: shape.box))
        case .polygon(let corners):
            if Self.isArrow(corners, page: page) {
                (kind, handles) = (.arrow, [corners[0], corners[1]])
            } else if Self.isRectangle(corners) {
                (kind, handles) = (.rectangle, corners)
            } else if corners.count <= Self.mostPolygonHandles {
                (kind, handles) = (.polygon, corners)
            } else {
                return nil
            }
        }
    }

    /// The shape a tablet record of kind `stored` (its kind name, as `straightLine`) keeps as
    /// `points`, the way the note stores it: nil for any other kind name, and for points the reading
    /// rules of `GeometryShape` do not read as that kind, such as a turned ellipse.
    public static func shape(stored: String, points: [CGPoint]) -> GeometryShape? {
        switch stored {
        case "straightLine": GeometryShape(lineThrough: points)
        case "GEO_polygon": GeometryShape(polygonOutline: points)
        case "GEO_circle", "GEO_ellipse": GeometryShape(ellipseOutline: points)
        default: nil
        }
    }

    /// The shape after handle `handle` is dragged to `point`, kept on a page of `page` pixels and
    /// of the same kind; `constrained`, Shift, keeps a line or an arrow at a multiple of 45° and a
    /// rectangle or an ellipse square. Nil for a handle the shape does not have.
    public func dragged(_ handle: Int, to point: CGPoint, constrained: Bool, page: CGSize) -> GeometryShape? {
        guard handles.indices.contains(handle) else { return nil }
        switch kind {
        case .line, .arrow:
            let fixed = handles[1 - handle]
            // `ShapeDrawing`'s rule of a drawn line: on the page, snapped with Shift, never too short.
            guard
                case .line(_, let moved) = ShapeDrawing.shape(
                    .line, from: fixed, to: point, constrained: constrained, page: page)
            else { return nil }
            let (from, to) = handle == 0 ? (moved, fixed) : (fixed, moved)
            return kind == .line
                ? .line(from: from, to: to) : .polygon(ShapeDrawing.arrow(from: from, to: to, page: page))
        case .rectangle, .ellipse:
            // The opposite corner stays, as in common editors; the box keeps `ShapeDrawing`'s smallest side.
            let opposite = handles[(handle + 2) % handles.count]
            let box = ShapeDrawing.box(from: opposite, to: point, square: constrained, page: page)
            return ShapeDrawing.shape(kind == .rectangle ? .rectangle : .ellipse, in: box)
        case .polygon:
            var corners = handles
            corners[handle] = ShapeDrawing.clamp(point, page: page)
            return .polygon(corners)
        }
    }

    /// A box's corners, clockwise from the top left, as `ShapeDrawing` orders a rectangle's.
    static func corners(of box: EditRect) -> [CGPoint] {
        let (left, top, right, bottom) = (CGFloat(box.left), CGFloat(box.top), CGFloat(box.right), CGFloat(box.bottom))
        return [
            CGPoint(x: left, y: top), CGPoint(x: right, y: top), CGPoint(x: right, y: bottom),
            CGPoint(x: left, y: bottom),
        ]
    }

    /// Whether `corners` are an arrow as `ShapeDrawing.arrow` draws one from its first corner, the tail,
    /// to its second, the tip, each within the reading tolerance, as the tablet keeps whole pixels.
    static func isArrow(_ corners: [CGPoint], page: CGSize) -> Bool {
        guard let tail = corners.first, corners.count > 1, tail != corners[1] else { return false }
        let drawn = ShapeDrawing.arrow(from: tail, to: corners[1], page: page)
        return drawn.count == corners.count && zip(drawn, corners).allSatisfy { isNear($0, $1) }
    }

    /// Whether `corners` are an upright rectangle: four corners, each side across or down the page.
    static func isRectangle(_ corners: [CGPoint]) -> Bool {
        let count = rectangleCorners
        guard corners.count == count else { return false }
        let box = EditRect(around: corners)
        guard box.right > box.left, box.bottom > box.top else { return false }
        let sides = corners.indices.map { (corners[$0], corners[($0 + 1) % count]) }
        let across = sides.map { start, end in abs(start.y - end.y) <= GeometryShape.readingTolerance }
        let down = sides.map { start, end in abs(start.x - end.x) <= GeometryShape.readingTolerance }
        // Sides take turns: across, down, across, down, from either.
        return sides.indices.allSatisfy { across[$0] == down[($0 + 1) % count] && across[$0] != down[$0] }
    }

    static func isNear(_ one: CGPoint, _ other: CGPoint) -> Bool {
        abs(one.x - other.x) <= GeometryShape.readingTolerance && abs(one.y - other.y) <= GeometryShape.readingTolerance
    }
}

// A shape read back from the points the note stores for it (#884). The tablet writes an ellipse as
// its whole outline, a point about every 0.15 pixel (6091 for one of 180 by 110), so a copy that sent
// the points was too large for one request, and it landed as ink. Pure geometry in page pixels.
import PortableFoundation

extension GeometryShape {
    /// How far a stored point may lie from the shape it reads as, in page pixels: past the whole
    /// pixels the tablet rounds to, and too little to see.
    static let readingTolerance: CGFloat = 2

    /// The line through `points`; nil when a point lies off it or its ends are the same pixel.
    public init?(lineThrough points: [CGPoint]) {
        guard let from = points.first, let to = points.last else { return nil }
        let (dx, dy) = (to.x - from.x, to.y - from.y)
        let length = hypot(dx, dy)
        guard length >= 1 else { return nil }
        let isOnIt = points.allSatisfy { point in
            let (x, y) = (point.x - from.x, point.y - from.y)
            let along = (x * dx + y * dy) / length
            return abs(x * dy - y * dx) / length <= Self.readingTolerance
                && (-Self.readingTolerance...(length + Self.readingTolerance)).contains(along)
        }
        guard isOnIt else { return nil }
        self = .line(from: from, to: to)
    }

    /// The polygon whose closed outline is `points`; nil when it is open or has a number of corners
    /// the helper does not take.
    public init?(polygonOutline points: [CGPoint]) {
        guard let first = points.first, let last = points.last,
            hypot(last.x - first.x, last.y - first.y) <= Self.readingTolerance,
            (Self.minPolygonCorners..<Self.maxPolygonPoints).contains(points.count - 1)
        else { return nil }
        self = .polygon(Array(points.dropLast()))
    }

    /// The circle or the unturned ellipse whose outline is `points`; nil for a turned one, which the
    /// helper cannot insert, and for any outline that is neither.
    public init?(ellipseOutline points: [CGPoint]) {
        guard let first = points.first else { return nil }
        var (left, top, right, bottom) = (first.x, first.y, first.x, first.y)
        for point in points {
            (left, right) = (min(left, point.x), max(right, point.x))
            (top, bottom) = (min(top, point.y), max(bottom, point.y))
        }
        let (horizontal, vertical) = ((right - left) / 2, (bottom - top) / 2)
        guard horizontal >= 1, vertical >= 1 else { return nil }
        let middle = CGPoint(x: (left + right) / 2, y: (top + bottom) / 2)
        let isOnIt = points.allSatisfy { point in
            let (x, y) = ((point.x - middle.x) / horizontal, (point.y - middle.y) / vertical)
            // The distance to the ellipse, to the first order: the equation's value over its slope.
            let slope = 2 * hypot(x / horizontal, y / vertical)
            return abs(x * x + y * y - 1) <= Self.readingTolerance * slope
        }
        guard isOnIt else { return nil }
        self = .ellipse(
            center: CGPoint(x: middle.x.rounded(), y: middle.y.rounded()), horizontal: Int(horizontal.rounded()),
            vertical: Int(vertical.rounded()))
    }

    /// The shape `dx` and `dy` pixels further.
    func moved(_ dx: Int, _ dy: Int) -> GeometryShape {
        func moved(_ point: CGPoint) -> CGPoint { CGPoint(x: point.x + CGFloat(dx), y: point.y + CGFloat(dy)) }
        return switch self {
        case .line(let from, let to): .line(from: moved(from), to: moved(to))
        case .polygon(let corners): .polygon(corners.map(moved))
        case .ellipse(let center, let horizontal, let vertical):
            .ellipse(center: moved(center), horizontal: horizontal, vertical: vertical)
        }
    }

    /// Whether the helper could take the shape on some page, each number at most `furthest`. Asked
    /// before `box`, which stops the app on a number no integer holds.
    func isPossible(within furthest: Int) -> Bool {
        func isNear(_ points: [CGPoint]) -> Bool {
            points.allSatisfy { abs($0.x) <= CGFloat(furthest) && abs($0.y) <= CGFloat(furthest) }
        }
        return switch self {
        case .line(let from, let to): isNear([from, to]) && from != to
        case .polygon(let corners):
            isNear(corners) && (Self.minPolygonCorners..<Self.maxPolygonPoints).contains(corners.count)
        case .ellipse(let center, let horizontal, let vertical):
            isNear([center]) && (1...furthest).contains(horizontal) && (1...furthest).contains(vertical)
        }
    }
}

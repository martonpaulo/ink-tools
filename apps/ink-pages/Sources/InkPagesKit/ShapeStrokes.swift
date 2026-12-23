// A shape as the points of one pen stroke along its outline (#973): what a computer with no tablet
// writes for a shape, as `NoteWriter.addStrokes` takes them, so the tablet lassoes and erases it as
// ink. The tablet's own geometry record is not written: its bytes are not measured (#911). Pure
// geometry in page pixels.
import PortableFoundation

extension GeometryShape {
    /// The fewest and the most points an ellipse's outline takes.
    static let ellipsePoints = 16...720
    /// About one point every this many page pixels along an ellipse.
    static let ellipseSpacing: CGFloat = 4
    /// The 3 of Ramanujan's formula for the length of an ellipse.
    static let ramanujanFactor: CGFloat = 3

    /// The points of one pen stroke along the shape, each at a whole page pixel: a line's two ends,
    /// a polygon's corners and its first corner again, an ellipse's outline closed, with no point twice
    /// in a row.
    public var strokePoints: [CGPoint] {
        let points: [CGPoint]
        switch self {
        case .line(let from, let to):
            points = [from, to]
        case .polygon(let corners):
            points = corners + corners.prefix(1)
        case .ellipse(let center, let horizontal, let vertical):
            let (radiusX, radiusY) = (CGFloat(horizontal), CGFloat(vertical))
            // Ramanujan's length of an ellipse's outline, enough to space its points.
            let three = Self.ramanujanFactor
            let product = (three * radiusX + radiusY) * (radiusX + three * radiusY)
            let length = CGFloat.pi * (three * (radiusX + radiusY) - product.squareRoot())
            let count = min(
                max(Int(length / Self.ellipseSpacing), Self.ellipsePoints.lowerBound), Self.ellipsePoints.upperBound)
            points = (0...count).map { step in
                let turn = 2 * CGFloat.pi * CGFloat(step % count) / CGFloat(count)
                return CGPoint(x: center.x + radiusX * cos(turn), y: center.y + radiusY * sin(turn))
            }
        }
        let whole = points.map { CGPoint(x: $0.x.rounded(), y: $0.y.rounded()) }
        return whole.indices.filter { $0 == 0 || whole[$0] != whole[$0 - 1] }.map { whole[$0] }
    }
}

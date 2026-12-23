// The points, sizes and boxes of the pages, for WebAssembly alone: the small Foundation has no
// CGPoint, CGSize or CGRect. Each answers as Foundation's own, and GeometryTests compares the two.
#if os(WASI)
    import FoundationEssentials
#else
    import Foundation
#endif

#if os(WASI)
    /// CGFloat and Double convert into each other elsewhere; here they are one type.
    public typealias CGFloat = Double
#endif

public struct CGPoint: Sendable, Hashable, Codable {
    public var x: CGFloat
    public var y: CGFloat

    public static let zero = CGPoint(x: 0.0, y: 0.0)

    public init() { self = .zero }

    public init(x: CGFloat, y: CGFloat) {
        self.x = x
        self.y = y
    }

    public init(x: Int, y: Int) { self.init(x: CGFloat(x), y: CGFloat(y)) }

    public init(from decoder: any Decoder) throws {
        var values = try decoder.unkeyedContainer()
        try self.init(x: values.decode(CGFloat.self), y: values.decode(CGFloat.self))
    }

    public func encode(to encoder: any Encoder) throws {
        try [x, y].encode(to: encoder)
    }
}

public struct CGSize: Sendable, Hashable, Codable {
    public var width: CGFloat
    public var height: CGFloat

    public static let zero = CGSize(width: 0.0, height: 0.0)

    public init() { self = .zero }

    public init(width: CGFloat, height: CGFloat) {
        self.width = width
        self.height = height
    }

    public init(width: Int, height: Int) { self.init(width: CGFloat(width), height: CGFloat(height)) }

    public init(from decoder: any Decoder) throws {
        var values = try decoder.unkeyedContainer()
        try self.init(width: values.decode(CGFloat.self), height: values.decode(CGFloat.self))
    }

    public func encode(to encoder: any Encoder) throws {
        try [width, height].encode(to: encoder)
    }
}

public struct CGRect: Sendable, Hashable, Codable {
    public var origin: CGPoint
    public var size: CGSize

    public static let zero = CGRect(origin: .zero, size: .zero)
    /// No box at all, which a box of no area is not: the box of nothing drawn.
    public static let null = CGRect(origin: CGPoint(x: CGFloat.infinity, y: CGFloat.infinity), size: .zero)

    public init() { self = .zero }

    public init(origin: CGPoint, size: CGSize) {
        self.origin = origin
        self.size = size
    }

    public init(x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat) {
        self.init(origin: CGPoint(x: x, y: y), size: CGSize(width: width, height: height))
    }

    public init(x: Int, y: Int, width: Int, height: Int) {
        self.init(origin: CGPoint(x: x, y: y), size: CGSize(width: width, height: height))
    }

    public init(from decoder: any Decoder) throws {
        var values = try decoder.unkeyedContainer()
        try self.init(origin: values.decode(CGPoint.self), size: values.decode(CGSize.self))
    }

    public func encode(to encoder: any Encoder) throws {
        var values = encoder.unkeyedContainer()
        try values.encode(origin)
        try values.encode(size)
    }

    public var width: CGFloat { abs(size.width) }
    public var height: CGFloat { abs(size.height) }
    public var minX: CGFloat { min(origin.x, origin.x + size.width) }
    public var maxX: CGFloat { max(origin.x, origin.x + size.width) }
    public var midX: CGFloat { origin.x + size.width / 2 }
    public var minY: CGFloat { min(origin.y, origin.y + size.height) }
    public var maxY: CGFloat { max(origin.y, origin.y + size.height) }
    public var midY: CGFloat { origin.y + size.height / 2 }

    public var isNull: Bool { origin.x == .infinity || origin.y == .infinity }
    public var isEmpty: Bool { isNull || size.width == 0 || size.height == 0 }

    /// The smallest box of whole pixels around this one.
    public var integral: CGRect {
        guard !isNull else { return self }
        return CGRect(
            minX: minX.rounded(.down), minY: minY.rounded(.down), maxX: maxX.rounded(.up), maxY: maxY.rounded(.up))
    }

    public func insetBy(dx: CGFloat, dy: CGFloat) -> CGRect {
        guard !isNull else { return self }
        guard width >= 2 * dx, height >= 2 * dy else { return .null }
        return CGRect(x: minX + dx, y: minY + dy, width: width - 2 * dx, height: height - 2 * dy)
    }

    public func union(_ other: CGRect) -> CGRect {
        guard !isNull else { return other }
        guard !other.isNull else { return self }
        return CGRect(
            minX: min(minX, other.minX), minY: min(minY, other.minY), maxX: max(maxX, other.maxX),
            maxY: max(maxY, other.maxY))
    }

    /// The part both boxes hold: a box of no area where they only touch, `.null` where they are apart.
    public func intersection(_ other: CGRect) -> CGRect {
        guard !isNull, !other.isNull else { return .null }
        let left = max(minX, other.minX)
        let top = max(minY, other.minY)
        let right = min(maxX, other.maxX)
        let bottom = min(maxY, other.maxY)
        guard left <= right, top <= bottom else { return .null }
        return CGRect(minX: left, minY: top, maxX: right, maxY: bottom)
    }

    /// Whether the boxes share a place. As on macOS, a box ends just before its right and bottom edges, so
    /// two that only touch share none; one of no width or height is the line it stands on.
    public func intersects(_ other: CGRect) -> Bool {
        guard !isNull, !other.isNull else { return false }
        return Self.meet(minX, maxX, other.minX, other.maxX) && Self.meet(minY, maxY, other.minY, other.maxY)
    }

    private static func meet(_ start: CGFloat, _ end: CGFloat, _ otherStart: CGFloat, _ otherEnd: CGFloat) -> Bool {
        let place = max(start, otherStart)
        return (place < end || start == end && place == start)
            && (place < otherEnd || otherStart == otherEnd && place == otherStart)
    }

    public func contains(_ point: CGPoint) -> Bool {
        !isEmpty && point.x >= minX && point.x < maxX && point.y >= minY && point.y < maxY
    }

    public func contains(_ other: CGRect) -> Bool { other.isNull || union(other) == union(self) }

    private init(minX: CGFloat, minY: CGFloat, maxX: CGFloat, maxY: CGFloat) {
        self.init(x: minX, y: minY, width: maxX - minX, height: maxY - minY)
    }
}

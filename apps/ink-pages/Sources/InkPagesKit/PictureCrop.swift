// Crop mode of an image on its page (#355): the image keeps its place, its eight handles pull the
// kept box inside it, snapped to whole image pixels, as Preview's and Keynote's crop in place.
import CoreGraphics
import Foundation

/// The kept part of one image while it is cropped.
public struct PictureCrop: Sendable, Equatable {
    /// The page the image is on.
    public let page: Int
    /// The image's selection id, and its record.
    public let id: Int
    /// The image's box on the page, in page pixels, where the edits on their way put it.
    public let box: CGRect
    /// Its size in pixels: the box rounded out, as its pixels are cut from the page.
    public let imageSize: CGSize
    /// The part kept, in image pixels, whole numbers, inside the image.
    public private(set) var kept: CGRect

    /// The smallest side the handles leave, in image pixels.
    public static let smallestSide: CGFloat = 8

    public init(page: Int, id: Int, box: CGRect) {
        self.page = page
        self.id = id
        self.box = box
        let rounded = box.integral
        imageSize = rounded.size
        kept = CGRect(origin: .zero, size: rounded.size)
    }

    /// Page pixels per image pixel, on each axis.
    private var scale: CGSize {
        CGSize(
            width: imageSize.width > 0 ? box.width / imageSize.width : 1,
            height: imageSize.height > 0 ? box.height / imageSize.height : 1)
    }

    /// The kept part on the page, in page pixels.
    public var keptOnPage: CGRect {
        CGRect(
            x: box.minX + kept.minX * scale.width, y: box.minY + kept.minY * scale.height,
            width: kept.width * scale.width, height: kept.height * scale.height)
    }

    /// Whether the whole image is kept, so applying sends nothing.
    public var keepsAll: Bool { kept.size == imageSize }

    /// The kept part with `handle` dragged to `point` on the page, the opposite side staying.
    public mutating func drag(_ handle: ResizeHandle, to point: CGPoint) {
        let inImage = CGPoint(
            x: (point.x - box.minX) / max(scale.width, .leastNonzeroMagnitude),
            y: (point.y - box.minY) / max(scale.height, .leastNonzeroMagnitude))
        set(handle, to: inImage)
    }

    /// The kept part with `handle` moved by `dx`, `dy` image pixels: the arrow keys.
    public mutating func nudge(_ handle: ResizeHandle, dx: CGFloat, dy: CGFloat) {
        let at = ResizeHandle.point(of: handle, in: kept)
        set(handle, to: CGPoint(x: at.x + dx, y: at.y + dy))
    }

    private mutating func set(_ handle: ResizeHandle, to point: CGPoint) {
        let side = min(Self.smallestSide, imageSize.width, imageSize.height)
        var left = kept.minX
        var right = kept.maxX
        var top = kept.minY
        var bottom = kept.maxY
        let x = point.x.rounded()
        let y = point.y.rounded()
        if handle.movesLeft { left = min(max(x, 0), right - side) }
        if handle.movesRight { right = max(min(x, imageSize.width), left + side) }
        if handle.movesTop { top = min(max(y, 0), bottom - side) }
        if handle.movesBottom { bottom = max(min(y, imageSize.height), top + side) }
        kept = CGRect(x: left, y: top, width: right - left, height: bottom - top)
    }
}

extension ResizeHandle {
    /// The handle's place on `frame`: a corner or the middle of a side.
    public static func point(of handle: ResizeHandle, in frame: CGRect) -> CGPoint {
        let x = handle.movesLeft ? frame.minX : handle.movesRight ? frame.maxX : frame.midX
        let y = handle.movesTop ? frame.minY : handle.movesBottom ? frame.maxY : frame.midY
        return CGPoint(x: x, y: y)
    }
}

// Crop, Trim Margins and Invert (#355), Remove Background and Straighten (#357) of an image on a
// page: pure operations on its grey pixels, which the app sends as an image replacement through
// `ElementTransform`, as Rotate and Flip are sent (#326). Only Manta tones: every pixel stays one of the 16 greys (`MantaGreys`).
import CoreGraphics
import Foundation

/// An image's grey pixels, one byte each, row by row from the top left.
public struct PictureEdit: Sendable, Equatable {
    public let width: Int
    public let height: Int
    public let pixels: [UInt8]

    public init(width: Int, height: Int, pixels: [UInt8]) {
        self.width = width
        self.height = height
        self.pixels = pixels
    }

    /// The greys that count as a margin when trimming: the two lightest of the 16, as a scan's
    /// paper is rarely pure white.
    public static let marginGreys = MantaGreys.levels.suffix(2)

    /// The pixels inside `rect` (image pixels, whole numbers), nil when it holds no pixel of the
    /// image or keeps the whole image, so nothing is sent.
    public func cropped(to rect: CGRect) -> PictureEdit? {
        let kept = rect.integral.intersection(CGRect(x: 0, y: 0, width: width, height: height))
        guard !kept.isNull, kept.width >= 1, kept.height >= 1,
            kept.size != CGSize(width: width, height: height)
        else { return nil }
        let (left, top, keptWidth, keptHeight) = (Int(kept.minX), Int(kept.minY), Int(kept.width), Int(kept.height))
        let rows = (top..<(top + keptHeight)).flatMap { row in
            pixels[(row * width + left)..<(row * width + left + keptWidth)]
        }
        return PictureEdit(width: keptWidth, height: keptHeight, pixels: rows)
    }

    /// The smallest box, in image pixels, that holds every pixel darker than the margin greys; nil
    /// when the whole image is margin, so a trim never leaves an empty image.
    public func trimmedBox() -> CGRect? {
        var (minX, minY, maxX, maxY) = (width, height, -1, -1)
        for row in 0..<height {
            for column in 0..<width where !Self.marginGreys.contains(pixels[row * width + column]) {
                minX = min(minX, column)
                maxX = max(maxX, column)
                minY = min(minY, row)
                maxY = max(maxY, row)
            }
        }
        guard maxX >= 0 else { return nil }
        return CGRect(x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1)
    }

    /// Each grey turned to its opposite, black for white, rounded to the 16 greys.
    public func inverted() -> PictureEdit {
        PictureEdit(
            width: width, height: height,
            pixels: pixels.map { MantaGreys.nearest(Int(UInt8.max) - Int($0)) })
    }

    /// The subject kept and the background whitened (#357): each pixel outside `mask` (one flag per
    /// pixel, row by row, true on the subject) becomes white; nil for a mask of another size.
    public func masked(by mask: [Bool]) -> PictureEdit? {
        guard mask.count == pixels.count, let white = MantaGreys.levels.last else { return nil }
        return PictureEdit(width: width, height: height, pixels: zip(pixels, mask).map { $1 ? $0 : white })
    }

    /// A page's corners, and a pixel's centre from its top left corner, in pixels.
    static let cornerCount = 4
    static let centre: CGFloat = 0.5

    /// A photographed page made upright (#357): the quadrilateral `corners` (top left, top right,
    /// bottom right, bottom left, in image pixels) mapped onto a rectangle as wide as its longer top
    /// or bottom side and as tall as its longer left or right side, sampled bilinearly and rounded
    /// to the 16 greys. Nil for corners that do not make a convex quadrilateral inside the image, or
    /// a result under `PictureCrop.smallestSide` on a side.
    public func straightened(corners: [CGPoint]) -> PictureEdit? {
        guard corners.count == Self.cornerCount, width > 0, height > 0,
            corners.allSatisfy({ (0...CGFloat(width)).contains($0.x) && (0...CGFloat(height)).contains($0.y) }),
            Self.isConvex(corners)
        else { return nil }
        let (topLeft, topRight, bottomRight, bottomLeft) = (corners[0], corners[1], corners[2], corners[3])
        func length(_ from: CGPoint, _ to: CGPoint) -> CGFloat { hypot(to.x - from.x, to.y - from.y) }
        let outWidth = Int(max(length(topLeft, topRight), length(bottomLeft, bottomRight)).rounded())
        let outHeight = Int(max(length(topLeft, bottomLeft), length(topRight, bottomRight)).rounded())
        guard CGFloat(min(outWidth, outHeight)) >= PictureCrop.smallestSide else { return nil }
        let map = SquareToQuad(corners)
        var out = [UInt8](repeating: 0, count: outWidth * outHeight)
        for row in 0..<outHeight {
            for column in 0..<outWidth {
                let at = map.point(
                    s: (CGFloat(column) + Self.centre) / CGFloat(outWidth),
                    t: (CGFloat(row) + Self.centre) / CGFloat(outHeight))
                let grey = sample(x: at.x - Self.centre, y: at.y - Self.centre)
                out[row * outWidth + column] = MantaGreys.nearest(Int(grey.rounded()))
            }
        }
        // The outer ring samples across the page's edge, half photo ground, so its greys alternate
        // in a stippled line; it takes its inner neighbour's grey instead (#357).
        for row in 0..<outHeight {
            out[row * outWidth] = out[row * outWidth + 1]
            out[row * outWidth + outWidth - 1] = out[row * outWidth + outWidth - 2]
        }
        for column in 0..<outWidth {
            out[column] = out[outWidth + column]
            out[(outHeight - 1) * outWidth + column] = out[(outHeight - 2) * outWidth + column]
        }
        return PictureEdit(width: outWidth, height: outHeight, pixels: out)
    }

    /// The grey at (`x`, `y`) between pixel centres, bilinear, the edge pixels extended.
    private func sample(x: CGFloat, y: CGFloat) -> CGFloat {
        let x = min(max(x, 0), CGFloat(width - 1))
        let y = min(max(y, 0), CGFloat(height - 1))
        let (left, top) = (Int(x), Int(y))
        let (right, bottom) = (min(left + 1, width - 1), min(top + 1, height - 1))
        let (fx, fy) = (x - CGFloat(left), y - CGFloat(top))
        func grey(_ column: Int, _ row: Int) -> CGFloat { CGFloat(pixels[row * width + column]) }
        let upper = grey(left, top) * (1 - fx) + grey(right, top) * fx
        let lower = grey(left, bottom) * (1 - fx) + grey(right, bottom) * fx
        return upper * (1 - fy) + lower * fy
    }

    /// The middle of this image with the aspect of `box`, as Keynote's Replace Image fills a frame
    /// (#358): the excess of the wider or taller side is cut evenly from both ends. The image itself
    /// when it already has that aspect, to the pixel.
    public func filling(aspectOf box: CGRect) -> PictureEdit {
        guard width > 0, height > 0, box.width > 0, box.height > 0 else { return self }
        let aspect = box.width / box.height
        let keptWidth = min(CGFloat(width), (CGFloat(height) * aspect).rounded())
        let keptHeight = min(CGFloat(height), (CGFloat(width) / aspect).rounded())
        let kept = CGRect(
            x: ((CGFloat(width) - keptWidth) / 2).rounded(.down),
            y: ((CGFloat(height) - keptHeight) / 2).rounded(.down),
            width: max(1, keptWidth), height: max(1, keptHeight))
        return cropped(to: kept) ?? self
    }

    /// This image's place inside `box` (page pixels): as large as fits with its own aspect, centred,
    /// so a straightened page is not stretched to the photo's box (#357).
    public func box(fittedIn box: CGRect) -> CGRect {
        guard width > 0, height > 0 else { return box }
        let scale = min(box.width / CGFloat(width), box.height / CGFloat(height))
        let size = CGSize(width: CGFloat(width) * scale, height: CGFloat(height) * scale)
        return CGRect(
            x: box.midX - size.width / 2, y: box.midY - size.height / 2, width: size.width, height: size.height)
    }

    /// Whether the four points, in order, turn the same way at every corner, none straight.
    static func isConvex(_ corners: [CGPoint]) -> Bool {
        let turns = corners.indices.map { index in
            let (a, b, c) = (corners[index], corners[(index + 1) % cornerCount], corners[(index + 2) % cornerCount])
            return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
        }
        return turns.allSatisfy { $0 > 0 } || turns.allSatisfy { $0 < 0 }
    }

    /// Where the part `kept` (image pixels) of an image shown at `box` on its page sits after a
    /// crop: the same place it had, so the rest of the page does not move.
    public func box(keeping kept: CGRect, of box: EditRect) -> EditRect {
        let scaleX = Double(box.right - box.left) / Double(width)
        let scaleY = Double(box.bottom - box.top) / Double(height)
        return EditRect(
            CGRect(
                x: Double(box.left) + kept.minX * scaleX, y: Double(box.top) + kept.minY * scaleY,
                width: kept.width * scaleX, height: kept.height * scaleY))
    }
}

/// The projective map of the unit square onto a quadrilateral (Heckbert, «Fundamentals of Texture
/// Mapping and Image Warping», 1989, section 2.2.3): (0, 0), (1, 0), (1, 1) and (0, 1) go to the
/// corners in order.
struct SquareToQuad {
    private let a, b, c, d, e, f, g, h: CGFloat

    init(_ corners: [CGPoint]) {
        let (p0, p1, p2, p3) = (corners[0], corners[1], corners[2], corners[3])
        let (dx1, dx2, dx3) = (p1.x - p2.x, p3.x - p2.x, p0.x - p1.x + p2.x - p3.x)
        let (dy1, dy2, dy3) = (p1.y - p2.y, p3.y - p2.y, p0.y - p1.y + p2.y - p3.y)
        let den = dx1 * dy2 - dx2 * dy1
        let parallelogram = dx3 == 0 && dy3 == 0 || den == 0
        g = parallelogram ? 0 : (dx3 * dy2 - dx2 * dy3) / den
        h = parallelogram ? 0 : (dx1 * dy3 - dx3 * dy1) / den
        a = p1.x - p0.x + g * p1.x
        b = p3.x - p0.x + h * p3.x
        c = p0.x
        d = p1.y - p0.y + g * p1.y
        e = p3.y - p0.y + h * p3.y
        f = p0.y
    }

    func point(s: CGFloat, t: CGFloat) -> CGPoint {
        let w = g * s + h * t + 1
        return CGPoint(x: (a * s + b * t + c) / w, y: (d * s + e * t + f) / w)
    }
}

/// An image's edit in place, from Tools or crop mode (#355).
public enum PictureChange: Sendable, Equatable {
    /// Keep the part `rect`, in image pixels.
    case crop(CGRect)
    /// Keep the box that holds every pixel darker than the margin greys.
    case trimMargins
    /// Turn each grey to its opposite.
    case invert
    /// Keep the subject, one flag per image pixel, and whiten the rest (#357).
    case removeBackground(mask: [Bool])
    /// Map the page whose corners are these, in image pixels from the top left, onto an upright
    /// rectangle (#357).
    case straighten(corners: [CGPoint])
    /// Put another image, already in Manta greys, in the image's place: cut to the box's aspect
    /// around its middle, so it fills the same frame and nothing is stretched (#358).
    case replace(PictureEdit)
}

import CoreGraphics
import Foundation
import Testing

@testable import InkPages

/// Vision's page corners for Straighten Image (#357), on synthetic photos.
@Suite struct ImageVisionTests {
    /// A light page drawn tilted on a dark ground, `width` x `height`, and its corners from the top
    /// left: top left, top right, bottom right, bottom left.
    static func tiltedPage(width: Int, height: Int) throws -> (CGImage, [CGPoint]) {
        let corners = [
            CGPoint(x: 180, y: 90), CGPoint(x: 600, y: 140), CGPoint(x: 560, y: 520), CGPoint(x: 130, y: 470),
        ]
        let context = try greyContext(width: width, height: height)
        context.setFillColor(gray: 0.15, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        // CoreGraphics counts y from the bottom.
        let path = CGMutablePath()
        path.addLines(between: corners.map { CGPoint(x: $0.x, y: CGFloat(height) - $0.y) })
        path.closeSubpath()
        context.addPath(path)
        context.setFillColor(gray: 0.95, alpha: 1)
        context.fillPath()
        // A few printed lines along the page, as a photographed page shows them.
        context.setStrokeColor(gray: 0.2, alpha: 1)
        context.setLineWidth(6)
        let flip = { (point: CGPoint) in CGPoint(x: point.x, y: CGFloat(height) - point.y) }
        let along = { (from: CGPoint, to: CGPoint, share: CGFloat) in
            CGPoint(x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share)
        }
        for line in 1...6 {
            let share = CGFloat(line) / 8
            let left = along(corners[0], corners[3], share)
            let right = along(corners[1], corners[2], share)
            context.move(to: flip(along(left, right, 0.15)))
            context.addLine(to: flip(along(left, right, 0.85)))
        }
        context.strokePath()
        return (try #require(context.makeImage()), corners)
    }

    /// A grey bitmap context of `width` x `height` pixels.
    static func greyContext(width: Int, height: Int) throws -> CGContext {
        try #require(
            CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
    }

    @Test func aTiltedPageGivesItsFourCorners() async throws {
        let (width, height) = (800, 600)
        let (image, drawn) = try Self.tiltedPage(width: width, height: height)
        let found = try #require(try await ImageVision.documentCorners(of: image))
        #expect(found.count == 4)
        let reach = 0.03 * Double(max(width, height))
        for (corner, expected) in zip(found, drawn) {
            #expect(hypot(corner.x - expected.x, corner.y - expected.y) <= reach, "\(corner) for \(expected)")
        }
    }

    @Test func aFlatGreyImageHasNoPage() async throws {
        let context = try Self.greyContext(width: 400, height: 300)
        context.setFillColor(gray: 0.5, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: 400, height: 300))
        #expect(try await ImageVision.documentCorners(of: try #require(context.makeImage())) == nil)
    }
}

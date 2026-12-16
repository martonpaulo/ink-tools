import CoreGraphics
import Foundation
import InkPagesKit
import Testing

/// Crop mode's kept box (#355): inside the image, snapped to whole image pixels, never thinner
/// than its smallest side.
@Suite struct PictureCropTests {
    /// An image of 400 by 200 pixels on its page: an image's pixels are cut from the page.
    static let crop = PictureCrop(page: 0, id: 3, box: CGRect(x: 100, y: 50, width: 400, height: 200))

    @Test func aNewCropKeepsTheWholeImage() {
        #expect(Self.crop.keepsAll)
        #expect(Self.crop.keptOnPage == Self.crop.box)
    }

    @Test func aDraggedHandleSnapsToWholeImagePixelsAndStaysInside() {
        var crop = Self.crop
        crop.drag(.topLeft, to: CGPoint(x: 141.4, y: 74.6))
        #expect(crop.kept == CGRect(x: 41, y: 25, width: 359, height: 175))
        crop.drag(.bottomRight, to: CGPoint(x: 900, y: 900))
        #expect(crop.kept.maxX == 400 && crop.kept.maxY == 200)
        #expect(!crop.keepsAll)
    }

    @Test func aHandleNeverFoldsTheBoxOverItself() {
        var crop = Self.crop
        crop.drag(.left, to: CGPoint(x: 2000, y: 0))
        #expect(crop.kept.width == PictureCrop.smallestSide)
        #expect(crop.kept.maxX == 400)
    }

    @Test func anArrowKeyMovesAHandleByOneImagePixel() {
        var crop = Self.crop
        crop.nudge(.right, dx: -1, dy: 0)
        crop.nudge(.top, dx: 0, dy: 10)
        #expect(crop.kept == CGRect(x: 0, y: 10, width: 399, height: 190))
        // The page shows the kept part at the image's scale.
        #expect(crop.keptOnPage == CGRect(x: 100, y: 60, width: 399, height: 190))
    }
}

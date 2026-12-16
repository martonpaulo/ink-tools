import CoreGraphics
import Foundation
import InkPagesKit
import Testing

/// Crop, Trim Margins and Invert of an image (#355): pure grey pixel operations, Manta greys only.
@Suite struct PictureEditTests {
    /// A 6 by 4 white image with a 2 by 2 black square at (2, 1), and a near white speck at (0, 3).
    static let image: PictureEdit = {
        var pixels = [UInt8](repeating: 255, count: 24)
        for (x, y) in [(2, 1), (3, 1), (2, 2), (3, 2)] { pixels[y * 6 + x] = 0 }
        pixels[3 * 6] = 238
        return PictureEdit(width: 6, height: 4, pixels: pixels)
    }()

    @Test func testCropKeepsThePixelsInside() throws {
        let kept = try #require(Self.image.cropped(to: CGRect(x: 2, y: 1, width: 3, height: 2)))
        #expect(kept.width == 3 && kept.height == 2)
        #expect(kept.pixels == [0, 0, 255, 0, 0, 255])
    }

    @Test func testACropOutsideTheImageOrOfTheWholeImageIsNil() {
        #expect(Self.image.cropped(to: CGRect(x: 10, y: 10, width: 4, height: 4)) == nil)
        #expect(Self.image.cropped(to: CGRect(x: 0, y: 0, width: 6, height: 4)) == nil)
        #expect(Self.image.cropped(to: CGRect(x: -2, y: -2, width: 20, height: 20)) == nil)
        // A rect running past the edge keeps only the image's part.
        #expect(Self.image.cropped(to: CGRect(x: 4, y: 2, width: 9, height: 9))?.width == 2)
    }

    @Test func testTrimFindsTheInkBox() {
        // The near white speck counts as margin.
        #expect(Self.image.trimmedBox() == CGRect(x: 2, y: 1, width: 2, height: 2))
    }

    @Test func testAnAllWhiteImageHasNoTrimBox() {
        let blank = PictureEdit(width: 3, height: 3, pixels: [UInt8](repeating: 255, count: 9))
        #expect(blank.trimmedBox() == nil)
    }

    @Test func testInvertGivesOnlyMantaGreys() {
        let all = PictureEdit(width: 256, height: 1, pixels: (0...255).map { UInt8($0) })
        let inverted = all.inverted()
        #expect(inverted.pixels.allSatisfy { MantaGreys.levels.contains($0) })
        #expect(inverted.pixels.first == 255 && inverted.pixels.last == 0)
        // Twice is the image again, for an image already in Manta greys.
        let greys = PictureEdit(width: 16, height: 1, pixels: MantaGreys.levels)
        #expect(greys.inverted().inverted() == greys)
    }

    @Test func testTheKeptBoxStaysInPlace() {
        // The 6 by 4 image shown at twice its size from (100, 200).
        let box = EditRect(left: 100, top: 200, right: 112, bottom: 208)
        let kept = Self.image.box(keeping: CGRect(x: 2, y: 1, width: 2, height: 2), of: box)
        #expect(kept == EditRect(left: 104, top: 202, right: 108, bottom: 206))
    }
}

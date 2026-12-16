import Foundation
import Testing

@testable import NoteFormat

/// A page written again keeps every pixel outside the edit, a picture's greys too (#912): inside a
/// picture or a text box the layer takes `RattaRLE.pictureCodes`, so a rewrite must read and write
/// that box with them.
@Suite struct PictureRewriteTests {
    /// The picture of `picture-tablet.note`, as its element record gives it (`AreaRecordTests`).
    static let pictureBox = CGRect(x: 660, y: 1080, width: 600, height: 400)

    @Test func testEveryCodeComesBackInsideAndOutsideAPicture() throws {
        // One pixel of each of the 256 codes inside the picture's box, and again outside it.
        let width = 512
        let codes = (0..<width).map { UInt8($0 % 256) }
        let picture = CGRect(x: 0, y: 0, width: 256, height: 1)
        for greyscale in [true, false] {
            let pixels = try RattaRLE.decode(
                RattaRLE.encode(codes, greyscale: greyscale)[...], width: width, height: 1, greyscale: greyscale,
                pictures: [picture])
            let again = try RattaRLE.decode(
                RattaRLE.encode(pixels, greyscale: greyscale, width: width, pictures: [picture])[...],
                width: width, height: 1, greyscale: greyscale, pictures: [picture])
            let differ = (0..<width).filter { again[$0] != pixels[$0] }
            #expect(differ.isEmpty, "greyscale \(greyscale): codes \(differ.map { $0 % 256 }) changed")
        }
    }

    @Test func testATabletPictureKeepsItsGreysAfterAnEditElsewhere() throws {
        let file = try NoteFile(data: try FixtureTests.fixture("picture-tablet.note"))
        let before = try file.render(page: 0, template: false)
        let edited = try NoteFile(
            bytes: try NoteWriter.replaceMainLayer(file, page: 0) { pixels, width in
                pixels[10 * width + 10] = RattaRLE.Grey.black
            })
        let after = try edited.render(page: 0, template: false)
        let changed = (0..<before.pixels.count).filter { before.pixels[$0] != after.pixels[$0] }
        let inside = changed.filter {
            Self.pictureBox.contains(CGPoint(x: $0 % before.width, y: $0 / before.width))
        }
        #expect(inside.count == 0, "\(inside.count) pixels of the picture changed")
        #expect(changed == [10 * before.width + 10], "\(changed.count) pixels changed")
    }
}

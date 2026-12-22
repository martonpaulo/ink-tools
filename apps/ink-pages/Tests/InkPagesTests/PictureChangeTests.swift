import CoreGraphics
import Foundation
import InkPagesKit
import Testing

@testable import InkPages
@testable import NoteFormat

/// Crop, Trim Margins and Invert of an image on a note from the tablet (#355): the new file made
/// from the Mac's copy, drawn at once and sent as a picture replaced in its box.
extension EditSessionTests {
    @Test func anInvertedImageIsSentInItsBoxAsANewFileOfMantaGreys() async throws {
        let (editor, folder) = try pictureEditor("inverted-pictures")
        defer { try? FileManager.default.removeItem(at: folder) }
        let picture = try picture()
        #expect(await editor.edit([picture.selectable], page: 0, .invert))
        // Drawn at once as the new file over the old box, named for Undo.
        #expect(editor.liftedChanges(on: 0).map(\.matrix) == [.identity])
        #expect(editor.history.undoKind.map(Copy.name(of:)) == Copy.name(of: .invert))
        await settle(editor)
        let sent = try #require(tablet.sent.first { $0["op"] as? String == "modifyElements" })
        #expect(sent["num"] as? Int == picture.record + 1)
        #expect((sent["rect"] as? [String: Int])?["left"] == picture.box.left)
        let file = try #require(sent["file"] as? String)
        let image = try PictureImport.image(at: URL(filePath: file))
        let greys = try PictureImport.greys(of: image)
        #expect(greys.pixels.allSatisfy(MantaGreys.levels.contains))
        // The inverse of the image the window showed, not a fresh cut of the page.
        let before = try await PictureImport.pixels(
            try NoteFile(data: original), page: 0, record: picture.record, box: picture.box, matrix: .identity)
        #expect(greys == before.inverted())
    }

    /// Counted while its new file is made, so a window closed meanwhile asks about it (#886).
    @Test func anImageChangeCountsWhileItsNewFileIsMade() async throws {
        let (editor, folder) = try pictureEditor("counted-pictures")
        defer { try? FileManager.default.removeItem(at: folder) }
        var counted: [Int] = []
        editor.pictureFolder = {
            counted.append(editor.preparing)
            return folder
        }
        #expect(await editor.edit([try picture().selectable], page: 0, .invert))
        // Once for the change itself; a send that has its file already asks for no folder.
        #expect(counted == [1] && editor.preparing == 0 && editor.pending.count == 1)
        await settle(editor)
    }

    @Test func aCropSendsTheKeptPartInPlaceAndOneKeepingAllSendsNothing() async throws {
        let (editor, folder) = try pictureEditor("cropped-pictures")
        defer { try? FileManager.default.removeItem(at: folder) }
        let picture = try picture()
        let whole = CGRect(origin: .zero, size: picture.box.rect.integral.size)
        #expect(!(await editor.edit([picture.selectable], page: 0, .crop(whole))))
        #expect(editor.pending.isEmpty)
        let kept = CGRect(
            x: 10, y: 20, width: (whole.width / 2).rounded(.down), height: (whole.height / 2).rounded(.down))
        #expect(await editor.edit([picture.selectable], page: 0, .crop(kept)))
        #expect(editor.history.undoKind.map(Copy.name(of:)) == Copy.cropImage)
        await settle(editor)
        let sent = try #require(tablet.sent.first { $0["op"] as? String == "modifyElements" })
        let rect = try #require(sent["rect"] as? [String: Int])
        #expect(abs((rect["left"] ?? 0) - (picture.box.left + 10)) <= 1)
        #expect(abs((rect["top"] ?? 0) - (picture.box.top + 20)) <= 1)
        let image = try PictureImport.image(at: URL(filePath: try #require(sent["file"] as? String)))
        #expect(image.width == Int(kept.width) && image.height == Int(kept.height))
    }

    /// Remove Background (#357): a mask of another size is refused with the bar's message, and one
    /// that keeps every pixel sends nothing.
    @Test func aBackgroundRemovalKeepingEveryPixelSendsNothingAndAWrongMaskIsRefused() async throws {
        let (editor, folder) = try pictureEditor("masked-pictures")
        defer { try? FileManager.default.removeItem(at: folder) }
        let picture = try picture()
        #expect(!(await editor.edit([picture.selectable], page: 0, .removeBackground(mask: [true]))))
        #expect(editor.refusal == Copy.refusal(.pictureNotPrepared))
        let size = picture.box.rect.integral.size
        let all = [Bool](repeating: true, count: Int(size.width) * Int(size.height))
        #expect(!(await editor.edit([picture.selectable], page: 0, .removeBackground(mask: all))))
        #expect(editor.pending.isEmpty)
    }

    /// Replace Image (#358): the new file fills the image's frame, which stays as it was: a file of
    /// the frame's aspect is sent whole, one of another aspect cut to that aspect around its
    /// middle, never stretched; Undo names the change.
    @Test func aReplacedImageKeepsItsFrame() async throws {
        let picture = try picture()
        let frame = picture.box.rect
        let half = PictureEdit(
            width: Int(frame.width / 2), height: Int(frame.height / 2),
            pixels: [UInt8](repeating: MantaGreys.levels[3], count: Int(frame.width / 2) * Int(frame.height / 2)))
        let tall = PictureEdit(
            width: 50, height: 400, pixels: [UInt8](repeating: MantaGreys.levels[5], count: 50 * 400))
        for (name, image) in [("same", half), ("tall", tall)] {
            let (editor, folder) = try pictureEditor("replaced-pictures-\(name)")
            defer { try? FileManager.default.removeItem(at: folder) }
            tablet.sent.removeAll()
            #expect(await editor.edit([picture.selectable], page: 0, .replace(image)))
            #expect(editor.history.undoKind.map(Copy.name(of:)) == Copy.name(of: .replace(image)))
            await settle(editor)
            let sent = try #require(tablet.sent.first { $0["op"] as? String == "modifyElements" })
            #expect(sent["num"] as? Int == picture.record + 1)
            let rect = try #require(sent["rect"] as? [String: Int])
            let placed = CGRect(
                x: rect["left"] ?? 0, y: rect["top"] ?? 0, width: (rect["right"] ?? 0) - (rect["left"] ?? 0),
                height: (rect["bottom"] ?? 0) - (rect["top"] ?? 0))
            #expect(abs(placed.minX - frame.minX) <= 1 && abs(placed.maxX - frame.maxX) <= 1, "\(name)")
            #expect(abs(placed.minY - frame.minY) <= 1 && abs(placed.maxY - frame.maxY) <= 1, "\(name)")
            let file = try PictureImport.image(at: URL(filePath: try #require(sent["file"] as? String)))
            let filled = image.filling(aspectOf: frame)
            #expect(file.width == filled.width && file.height == filled.height, "\(name)")
            let aspects = (CGFloat(file.width) / CGFloat(file.height), frame.width / frame.height)
            #expect(abs(aspects.0 - aspects.1) < 0.02, "\(name): the frame's aspect")
        }
        // A file of the frame's aspect is sent whole; a tall one keeps its full width, cut in height.
        #expect(half.filling(aspectOf: frame) == half)
        let cut = tall.filling(aspectOf: CGRect(x: 0, y: 0, width: 200, height: 100))
        #expect(cut.width == 50 && cut.height == 25)
        #expect(cut.pixels == Array(tall.pixels[(187 * 50)..<(212 * 50)]))
    }

    /// A picture's pixels are its own PNG, as the note stores it (#447): ink drawn over the picture
    /// stays on the page, the pixels fill the picture's box one per page pixel, and a record that
    /// is no picture fails.
    @Test func aPicturesPixelsAreItsOwnPNGNotTheInkOverIt() async throws {
        let plain = try NoteFile(data: original)
        let picture = try picture()
        let box = picture.box
        let inked = try NoteFile(
            bytes: try NoteWriter.drawText(
                plain, page: 0, text: "Ink over the image",
                in: PageRect(x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top),
                fontSize: 60))
        let own = try await PictureImport.pixels(plain, page: 0, record: picture.record, box: box, matrix: .identity)
        let underInk = try await PictureImport.pixels(
            inked, page: 0, record: picture.record, box: box, matrix: .identity)
        #expect(underInk == own, "the ink over the picture does not travel with it")
        #expect(own.width == box.right - box.left && own.height == box.bottom - box.top)
        // The page as drawn under the ink differs: the picture alone is what moves.
        let drawn = try #require(try inked.render(page: 0, template: false).cgImage()?.cropping(to: box.rect))
        #expect(try PictureImport.greys(of: drawn) != own)
        let stroke = try #require(try plain.elements(page: 0).first { $0.kind != .picture })
        await #expect(throws: PictureImport.Failure.noPicture) {
            _ = try await PictureImport.pixels(plain, page: 0, record: stroke.record, box: box, matrix: .identity)
        }
        // An edit of a record that holds no picture says the image cannot be read, never «Try again».
        let (editor, folder) = try pictureEditor("no-picture")
        defer { try? FileManager.default.removeItem(at: folder) }
        let posing = MovedElement(record: stroke.record, box: box, points: [], isArea: true, isPicture: true)
        #expect(!(await editor.edit([posing.selectable], page: 0, .invert)))
        #expect(editor.refusal == Copy.refusal(.imageNotRead))
        #expect(editor.pending.isEmpty)
    }

    @Test func aTrimOfAnImageWithNoMarginIsRefusedWithItsMessage() async throws {
        let (editor, folder) = try pictureEditor("trimmed-pictures")
        defer { try? FileManager.default.removeItem(at: folder) }
        // Two images at once: Trim Margins takes one.
        let picture = try picture()
        #expect(!(await editor.edit([picture.selectable, picture.selectable], page: 0, .trimMargins)))
        let trimmed = await editor.edit([picture.selectable], page: 0, .trimMargins)
        // The fixture's picture either has a margin, trimmed, or has none, refused with its message.
        #expect(trimmed || editor.refusal == Copy.refusal(.noMargins))
    }
}

/// Remove Background and Straighten of an image (#357): the pure pixel operations.
@Suite struct PictureEditPixelTests {
    static let white = MantaGreys.levels[15]
    static let grey = MantaGreys.levels[4]

    @Test func maskedKeepsTheSubjectAndWhitensTheRest() {
        let image = PictureEdit(width: 3, height: 2, pixels: [0, 34, 68, 102, 136, 170])
        let mask = [true, false, true, false, false, true]
        let masked = image.masked(by: mask)
        #expect(masked?.pixels == [0, Self.white, 68, Self.white, Self.white, 170])
        #expect(masked?.width == 3 && masked?.height == 2)
    }

    @Test func aMaskOfTheWrongSizeIsRefused() {
        let image = PictureEdit(width: 2, height: 2, pixels: [0, 0, 0, 0])
        #expect(image.masked(by: [true, false, true]) == nil)
    }

    /// The corners of a skewed grey quadrilateral drawn on white.
    static let corners = [
        CGPoint(x: 20, y: 10), CGPoint(x: 80, y: 16), CGPoint(x: 74, y: 70), CGPoint(x: 14, y: 60),
    ]

    /// A 100 x 80 white image with `corners`' quadrilateral filled in `grey`.
    static func drawn() -> PictureEdit {
        var pixels = [UInt8](repeating: white, count: 100 * 80)
        for row in 0..<80 {
            for column in 0..<100 where inside(CGPoint(x: Double(column) + 0.5, y: Double(row) + 0.5)) {
                pixels[row * 100 + column] = grey
            }
        }
        return PictureEdit(width: 100, height: 80, pixels: pixels)
    }

    static func inside(_ point: CGPoint) -> Bool {
        corners.indices.allSatisfy { index in
            let (a, b) = (corners[index], corners[(index + 1) % 4])
            return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) >= 0
        }
    }

    @Test func straightenedMapsTheCornersToTheRectangle() throws {
        let upright = try #require(Self.drawn().straightened(corners: Self.corners))
        // As wide as the longer of the top and bottom sides, as tall as the longer of the others.
        #expect(upright.width == 61 && upright.height == 54)
        // Every pixel is the grey, the rim too, where the sampling meets the white around: it
        // takes its inner neighbour's grey, so no stippled edge is left (#357).
        for row in 0..<upright.height {
            for column in 0..<upright.width {
                #expect(upright.pixels[row * upright.width + column] == Self.grey, "(\(column), \(row))")
            }
        }
    }

    @Test func crossingCornersAreRefused() {
        let crossed = [Self.corners[0], Self.corners[2], Self.corners[1], Self.corners[3]]
        #expect(Self.drawn().straightened(corners: crossed) == nil)
        let outside = [CGPoint(x: -5, y: 0)] + Self.corners.dropFirst()
        #expect(Self.drawn().straightened(corners: outside) == nil)
        let tiny = [CGPoint(x: 0, y: 0), CGPoint(x: 5, y: 0), CGPoint(x: 5, y: 5), CGPoint(x: 0, y: 5)]
        #expect(Self.drawn().straightened(corners: tiny) == nil)
    }

    @Test func everyOutputIsAMantaGrey() throws {
        // A ramp of every grey, so the sampling falls between greys.
        let ramp = PictureEdit(
            width: 64, height: 64, pixels: (0..<(64 * 64)).map { UInt8(($0 % 64) * 4) })
        let tilted = [CGPoint(x: 3, y: 2), CGPoint(x: 60, y: 6), CGPoint(x: 58, y: 61), CGPoint(x: 1, y: 57)]
        let upright = try #require(ramp.straightened(corners: tilted))
        #expect(upright.pixels.allSatisfy(MantaGreys.levels.contains))
    }

    @Test func aStraightenedPageIsPlacedInThePhotosBoxWithItsOwnAspect() {
        let upright = PictureEdit(width: 50, height: 100, pixels: [UInt8](repeating: 0, count: 5000))
        let placed = upright.box(fittedIn: CGRect(x: 100, y: 200, width: 400, height: 300))
        #expect(placed == CGRect(x: 225, y: 200, width: 150, height: 300))
    }
}

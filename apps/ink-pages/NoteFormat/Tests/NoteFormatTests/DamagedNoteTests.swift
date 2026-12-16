import Foundation
import Testing

@testable import NoteFormat

#if canImport(ImageIO)
    import ImageIO
#endif

/// A value from a file that no page can hold fails with a `NoteFormatError` that names the page; it
/// never stops the app, which would close every open note (#895). Each test damages one value of a
/// synthetic note or of a test note the tablet wrote.
@Suite struct DamagedNoteTests {
    /// The largest address, length or coordinate a decimal field of the file can name.
    static let extreme = String(Int.max)

    /// The sentence a failed read shows; nil when nothing failed, or not with a `NoteFormatError`.
    static func failure(_ read: () throws -> some Any) -> String? {
        do {
            _ = try read()
            return nil
        } catch {
            return (error as? NoteFormatError)?.description
        }
    }

    /// `file` with its footer's pairs changed, not checked by a parse as `NoteWriter.withFooter` does.
    static func withFooter(
        _ file: NoteFile, adding blocks: [UInt8] = [], _ change: ([Metadata.Pair]) -> [Metadata.Pair]
    ) -> [UInt8] {
        var bytes = Array(file.bytes[..<NoteWriter.footerAddress(file)]) + blocks
        let address = bytes.count
        bytes += NoteWriter.lengthPrefixed(NoteWriter.text(change(file.footer.pairs)))
        bytes += NoteWriter.tailMarker
        bytes += NoteWriter.word(address)
        return bytes
    }

    /// `content.note` with one more footer key, whose block holds `block`.
    static func note(footerKey key: String, block: String) throws -> NoteFile {
        let file = try ElementTests.note("content")
        let address = NoteWriter.footerAddress(file)
        let bytes = withFooter(file, adding: NoteWriter.lengthPrefixed(Array(block.utf8))) {
            $0 + [Metadata.Pair(key: key, value: String(address))]
        }
        return try NoteFile(bytes: bytes)
    }

    /// A one-page note whose page and ink layer hold the given pairs beside the usual ones.
    static func note(page: [(String, String)] = [], bitmapAddress: String) -> [UInt8] {
        var builder = NoteBuilder()
        let header = builder.metadata([("FILE_TYPE", "NOTE")])
        let layer = builder.metadata([
            ("LAYERNAME", "MAINLAYER"), ("LAYERPROTOCOL", "RATTA_RLE"), ("LAYERBITMAP", bitmapAddress),
        ])
        let first = builder.metadata([("MAINLAYER", String(layer)), ("LAYERSEQ", "MAINLAYER")] + page)
        return builder.finish(header: header, pages: [first])
    }

    // MARK: - Addresses

    @Test func aPageAtAnExtremeAddressFailsAndIsNamed() throws {
        let file = try ElementTests.note("content")
        let bytes = Self.withFooter(file) { pairs in
            pairs.map { $0.key == "PAGE3" ? Metadata.Pair(key: $0.key, value: Self.extreme) : $0 }
        }
        let failure = try #require(Self.failure { try NoteFile(bytes: bytes) })
        #expect(failure.hasPrefix("Page 3: The note is damaged or truncated"), "\(failure)")
    }

    /// A page whose address is no number was left out with no message.
    @Test func aPageWithoutAReadableAddressFailsAndIsNamed() throws {
        let file = try ElementTests.note("content")
        let bytes = Self.withFooter(file) { pairs in
            pairs.map { $0.key == "PAGE2" ? Metadata.Pair(key: $0.key, value: "none") : $0 }
        }
        let failure = try #require(Self.failure { try NoteFile(bytes: bytes) })
        #expect(failure.contains("page 2 "), "\(failure)")
    }

    @Test func aLayerAtAnExtremeAddressFailsOnlyItsPage() throws {
        let note = try NoteFile(bytes: Self.note(bitmapAddress: Self.extreme))
        let failure = try #require(Self.failure { try note.render(page: 0) })
        #expect(failure.hasPrefix("Page 1: The note is damaged or truncated"), "\(failure)")
    }

    @Test(arguments: ["TOTALPATH", "RECOGNTEXT"])
    func aPageBlockAtAnExtremeAddressFailsAndNamesThePage(key: String) throws {
        let pairs = [(key, Self.extreme), ("RECOGNSTATUS", "1")]
        let note = try NoteFile(bytes: Self.note(page: pairs, bitmapAddress: "0"))
        let failure = Self.failure {
            key == "TOTALPATH" ? try note.elements(page: 0).count : try note.recognizedWords(page: 0).count
        }
        #expect(failure?.hasPrefix("Page 1: ") == true, "\(failure ?? "read")")
    }

    @Test(arguments: ["TITLE_000200010001", "KEYWORD_00020001"])
    func aFooterBlockAtAnExtremeAddressFailsAndNamesThePage(key: String) throws {
        let file = try ElementTests.note("content")
        let note = try NoteFile(
            bytes: Self.withFooter(file) { $0 + [Metadata.Pair(key: key, value: Self.extreme)] })
        let failure = Self.failure {
            key.hasPrefix("TITLE") ? try note.headings().count : try note.keywords().count
        }
        #expect(failure?.hasPrefix("Page 2: ") == true, "\(failure ?? "read")")
    }

    // MARK: - Boxes of the footer and of the recognized words

    /// A Heading's picture has one byte per pixel of its box, so the box gives the memory it takes.
    @Test(arguments: [
        "0,0,4294967296,4294967296", "0,0,100000,100000", "\(extreme),0,10,10", "0,-\(extreme),10,10",
    ])
    func aHeadingLargerThanItsPageFailsAndNamesThePage(box: String) throws {
        let style = try #require(Registry.NotefileFormatVersions.headingStyles.first)
        let note = try Self.note(
            footerKey: "TITLE_000200010001",
            block: "<TITLERECT:\(box)><TITLEBITMAP:24><TITLEPROTOCOL:RATTA_RLE><TITLESTYLE:\(style)>")
        let failure = Self.failure { try note.headings().map { try note.image(of: $0) } }
        #expect(failure?.hasPrefix("Page 2: A Heading cannot be read") == true, "\(failure ?? "read")")
    }

    @Test func aBitmapOfMorePixelsThanAnIntegerHoldsFails() {
        #expect(Self.failure { try RattaRLE.decode([0x61, 0x00], width: .max, height: 2, greyscale: false) } != nil)
        #expect(Self.failure { try RattaRLE.decode([0x61, 0x00], width: -1, height: 2, greyscale: false) } != nil)
    }

    @Test(arguments: ["\(extreme),1,10,10", "1,1,\(extreme),\(extreme)"])
    func aKeywordFarOutsideItsPageFailsAndNamesThePage(box: String) throws {
        let note = try Self.note(footerKey: "KEYWORD_00020001", block: "<KEYWORDRECT:\(box)><KEYWORDSITE:24>")
        let failure = Self.failure { try note.keywords() }
        #expect(failure?.hasPrefix("Page 2: A keyword cannot be read") == true, "\(failure ?? "read")")
    }

    @Test(arguments: [("1e300", "1"), ("1", "-1e300"), ("1e17", "1")])
    func aRecognizedWordFarOutsideItsPageFailsAndNamesThePage(x: String, height: String) throws {
        let box = "{\"x\":\(x),\"y\":1,\"width\":1,\"height\":\(height)}"
        let json = "{\"elements\":[{\"type\":\"Text\",\"words\":[{\"label\":\"casa\",\"bounding-box\":\(box)}]}]}"
        let note = try RecognitionTests.note(recognition: Array(Data(json.utf8).base64EncodedData()), page: 2)
        let failure = try #require(Self.failure { try note.recognizedWords(page: 2) })
        #expect(failure.contains("page 3"), "\(failure)")
    }

    // MARK: - Element records

    /// `elements-tablet.note` with the little-endian word at `offset` of its first record, a
    /// stroke's, replaced.
    static func note(strokeWord offset: Int, _ value: Int) throws -> NoteFile {
        var bytes = try ElementTests.bytes("elements-tablet")
        let record = ElementTests.records(bytes, from: try ElementTests.block(bytes))[0]
        bytes.replaceSubrange((record + offset)..<(record + offset + 4), with: NoteWriter.word(value))
        return try NoteFile(bytes: bytes)
    }

    /// The first point's two words follow the empty list of disabled areas and the point count.
    static let firstPoint = ElementRecord.disabledAreas + 2 * ElementRecord.word

    @Test(arguments: [ElementRecord.box, ElementRecord.box + 16, firstPoint, firstPoint + 4])
    func aStrokeFarOutsideItsPageFailsAndNamesThePage(offset: Int) throws {
        let note = try Self.note(strokeWord: offset, 0x7fff_0000)
        let failure = try #require(Self.failure { try note.elements(page: 0) })
        #expect(failure.contains("page 1"), "\(failure)")
    }

    /// A page height of one unit makes every point of the record 2,560 times as far away.
    @Test func aPageHeightNoTabletHasFailsAndNamesThePage() throws {
        let note = try Self.note(strokeWord: ElementRecord.physicalHeight, 1)
        #expect(Self.failure { try note.elements(page: 0) }?.contains("page 1") == true)
    }

    /// Ink at the very edge has a box that starts a few pixels outside the page: a signed word,
    /// which read as 4,294,967,293 pixels to the right.
    @Test func aStrokeThatStartsJustOutsideThePageReadsThere() throws {
        let note = try Self.note(strokeWord: ElementRecord.box, -3)
        #expect(try note.elements(page: 0).first?.bounds.minX == -3)
    }

    /// An outline that is no outline is left out, as one that does not fit its record is; the
    /// stroke keeps its points, which draw it.
    @Test(arguments: [Float.nan, .infinity, 1e30])
    func anOutlineOfNoPlaceIsLeftOut(value: Float) throws {
        let before = try #require(try ElementTests.note("elements-tablet").elements(page: 0).first)
        let point = try #require(before.outline?.first?.first)
        var bytes = try ElementTests.bytes("elements-tablet")
        let record = ElementTests.records(bytes, from: try ElementTests.block(bytes))[0]
        let stored = StrokeRecord.word(Float(point.x)) + StrokeRecord.word(Float(point.y))
        let at = try #require(
            (record..<(record + NoteFile.word(bytes, at: record))).first { Array(bytes[$0..<($0 + 8)]) == stored })
        bytes.replaceSubrange(at..<(at + 4), with: StrokeRecord.word(value))
        let stroke = try #require(try NoteFile(bytes: bytes).elements(page: 0).first)
        #expect(stroke.outline == nil && stroke.points == before.points)
    }

    @Test(arguments: ["+infinity", "1.000e+99", "99999.000"])
    func aTextBoxInAnImpossibleFontSizeFailsAndNamesThePage(size: String) throws {
        var bytes = try ElementTests.bytes("content")
        let stored = Array(Data("40.000000".utf8).base64EncodedString().utf8)
        let block = try ElementTests.block(bytes)
        let at = try #require((block..<bytes.count).first { bytes[$0...].starts(with: stored) })
        bytes.replaceSubrange(at..<(at + stored.count), with: Array(Data(size.utf8).base64EncodedString().utf8))
        let note = try NoteFile(bytes: bytes)
        let failure = try #require(Self.failure { try note.elements(page: 0) })
        #expect(failure.contains("page 1") && failure.contains("font size"), "\(failure)")
        #expect(throws: Never.self, "one damaged page fails no other") { try note.elements(page: 1) }
    }

    // MARK: - Pictures

    #if canImport(ImageIO)
        /// A small file can hold a picture of more pixels than the memory should: its size is read
        /// first. This one has one bit per pixel and 280 million of them.
        @Test func aPictureOfTooManyPixelsIsRefused() throws {
            let (width, height) = (20_000, 14_000)
            let provider = try #require(CGDataProvider(data: Data(count: width / 8 * height) as CFData))
            let image = try #require(
                CGImage(
                    width: width, height: height, bitsPerComponent: 1, bitsPerPixel: 1, bytesPerRow: width / 8,
                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: 0),
                    provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent))
            let data = NSMutableData()
            let file = try #require(CGImageDestinationCreateWithData(data, "public.png" as CFString, 1, nil))
            CGImageDestinationAddImage(file, image, nil)
            #expect(CGImageDestinationFinalize(file))
            #expect(throws: NoteFormatError.badPicture("the given image")) {
                _ = try PageBitmap(imageData: data as Data)
            }
        }
    #endif

    // MARK: - The writer

    /// `DIRTY` counts the page saves, and each edit adds one.
    @Test func aSaveCountThatCannotGrowFailsTheEdit() throws {
        let file = try ElementTests.note("content")
        let full = try NoteFile(
            bytes: Self.withFooter(file) {
                $0.filter { $0.key != NoteWriter.dirtyKey }
                    + [Metadata.Pair(key: NoteWriter.dirtyKey, value: Self.extreme)]
            })
        #expect(Self.failure { try NoteWriter.replaceMainLayer(full, page: 0) { _, _ in } } != nil)
        #expect(Self.failure { try NoteWriter.changeStyle(full, pages: [0], like: 1) } != nil)
    }
}

import Foundation
import Testing

@testable import NoteFormat

/// The portable drawing of Linux and WebAssembly (#973), tested on every system: on Apple's,
/// `PageDrawing` keeps Core Graphics, so these call the portable code by name.
@Suite struct PortableDrawingTests {
    /// A PNG made in the test: the signature, a header, the given scanlines compressed, and an end.
    static func png(
        width: Int, height: Int, depth: Int, colour: Int, interlaced: Bool = false, lines: [UInt8],
        before data: [(String, [UInt8])] = []
    ) -> [UInt8] {
        func word(_ value: Int) -> [UInt8] { [24, 16, 8, 0].map { UInt8(value >> $0 & 0xff) } }
        func chunk(_ type: String, _ content: [UInt8]) -> [UInt8] {
            let typed = Array(type.utf8) + content
            return word(content.count) + typed + word(Int(Deflate.crc32(typed)))
        }
        let header = word(width) + word(height) + [UInt8(depth), UInt8(colour), 0, 0, interlaced ? 1 : 0]
        return PortablePNG.signature + chunk("IHDR", header) + data.flatMap { chunk($0.0, $0.1) }
            + chunk("IDAT", Deflate.deflate(lines)) + chunk("IEND", [])
    }

    static func decode(_ bytes: [UInt8]) throws -> PageBitmap {
        try PortablePNG.decode(bytes, name: "test")
    }

    // MARK: - zlib

    @Test(arguments: [0, 1, 2, 3, 258, 259, 40_000, 100_000])
    func whatIsWrittenReadsBack(count: Int) throws {
        // Runs, a repeating pattern and bytes that rarely repeat, so literals, short and long matches
        // and distances past 32 KB are all written.
        let data = (0..<count).map { index -> UInt8 in
            switch index / 997 % 3 {
            case 0: UInt8(index % 7)
            case 1: 255
            default: UInt8(truncatingIfNeeded: (index &* 2_654_435_761) >> 13)
            }
        }
        let stream = Deflate.deflate(data)
        #expect(try Deflate.inflate(stream, expected: count) == data)
    }

    @Test func runsShrink() {
        #expect(Deflate.deflate([UInt8](repeating: 255, count: 1_000_000)).count < 8_000)
    }

    @Test func aStoredBlockReads() throws {
        let data: [UInt8] = [1, 2, 3, 4, 5]
        let sum = Deflate.adler32(data)
        let stream: [UInt8] =
            [0x78, 0x01, 0x01, 5, 0, 0xfa, 0xff] + data
            + [UInt8(sum >> 24), UInt8(sum >> 16 & 0xff), UInt8(sum >> 8 & 0xff), UInt8(sum & 0xff)]
        #expect(try Deflate.inflate(stream, expected: 5) == data)
        var damaged = stream
        damaged[5] = 0
        #expect(throws: Deflate.Failure.self) { try Deflate.inflate(damaged, expected: 5) }
    }

    /// A stream that gives more than its picture declares stops at the declared size (#973).
    @Test func aStreamThatRunsPastItsSizeIsRefused() throws {
        let stream = Deflate.deflate([UInt8](repeating: 0, count: 100_000))
        #expect(throws: Deflate.Failure(reason: "the data runs past the picture")) {
            try Deflate.inflate(stream, expected: 1000)
        }
        #expect(throws: Deflate.Failure(reason: "the data ends before the picture does")) {
            try Deflate.inflate(stream, expected: 200_000)
        }
    }

    @Test func aDamagedStreamIsRefusedNeverACrash() throws {
        let data = (0..<3000).map { UInt8($0 % 251) }
        let stream = Deflate.deflate(data)
        // A damaged copy is refused, or gives the same bytes when only the last byte's unused bits
        // changed: the checksum stops every other.
        for at in stream.indices {
            for flip: UInt8 in [0x01, 0x80, 0xff] {
                var damaged = stream
                damaged[at] ^= flip
                if let read = try? Deflate.inflate(damaged, expected: data.count) { #expect(read == data) }
            }
        }
        for length in 0..<stream.count {
            #expect(throws: Deflate.Failure.self) {
                try Deflate.inflate(Array(stream.prefix(length)), expected: data.count)
            }
        }
    }

    // MARK: - PNG

    /// The tablet's own pictures and templates, one of each colour kind, against the greys and the
    /// dark pixels that Python's zlib and the same weights give.
    @Test(arguments: [
        ("picture-tablet-p1.png", 1_221_097_200, 150_000),
        ("custom-template-p1.png", 1_149_828_630, 236_510),
        ("custom-template-background.png", 1_163_700_630, 156_510),
        ("colour.png", 1121, 4),
    ])
    func theTabletsPicturesRead(name: String, sum: Int, dark: Int) throws {
        let picture = try Self.decode([UInt8](try FixtureTests.fixture(name)))
        #expect(picture.pixels.reduce(0) { $0 + Int($1) } == sum)
        #expect(picture.pixels.filter { $0 < 128 }.count == dark)
    }

    @Test func aGreyPictureReadsBackAsItWasWritten() throws {
        let pixels = (0..<(300 * 7)).map { UInt8($0 * 37 % 256) }
        let bitmap = PageBitmap(width: 300, height: 7, pixels: pixels)
        #expect(try Self.decode(try PortablePNG.encode(bitmap)) == bitmap)
        #expect(throws: NoteFormatError.badBitmapLength(expected: 4, got: 3)) {
            try PortablePNG.encode(PageBitmap(width: 2, height: 2, pixels: [0, 0, 0]))
        }
    }

    @Test func everyDepthAndColourReads() throws {
        // Each scanline starts with its filter byte, 0 here. Grey of 1 bit: 1 0 1.
        #expect(
            try Self.decode(Self.png(width: 3, height: 1, depth: 1, colour: 0, lines: [0, 0b1010_0000])).pixels == [
                255, 0, 255,
            ])
        #expect(
            try Self.decode(Self.png(width: 2, height: 1, depth: 4, colour: 0, lines: [0, 0x0f])).pixels == [0, 255])
        #expect(
            try Self.decode(Self.png(width: 2, height: 1, depth: 16, colour: 0, lines: [0, 0x80, 0x00, 0xff, 0xff]))
                .pixels
                == [128, 255])
        // RGB: pure green weighs 0.7152.
        #expect(
            try Self.decode(Self.png(width: 1, height: 1, depth: 8, colour: 2, lines: [0, 0, 255, 0])).pixels == [182])
        // A palette of 2 bits, its second colour transparent: on white.
        let palette = [("PLTE", [UInt8]([0, 0, 0, 10, 10, 10, 255, 255, 255])), ("tRNS", [UInt8]([255, 0]))]
        #expect(
            try Self.decode(
                Self.png(width: 3, height: 1, depth: 2, colour: 3, lines: [0, 0b0001_1000], before: palette)
            )
            .pixels == [0, 255, 255])
        // Grey and alpha: black at half alpha is a middle grey.
        #expect(
            try Self.decode(Self.png(width: 1, height: 1, depth: 8, colour: 4, lines: [0, 0, 128])).pixels == [127])
        // RGBA of 16 bits, transparent: white.
        #expect(
            try Self.decode(
                Self.png(width: 1, height: 1, depth: 16, colour: 6, lines: [0] + [UInt8](repeating: 0, count: 8))
            )
            .pixels == [255])
    }

    @Test func everyFilterIsUndone() throws {
        // Three rows of 2 grey pixels, 10 20 / 30 40 / 50 60, under the filters Sub, Up, then Paeth.
        let lines: [UInt8] = [1, 10, 10, 2, 20, 20, 4, 20, 10]
        #expect(
            try Self.decode(Self.png(width: 2, height: 3, depth: 8, colour: 0, lines: lines)).pixels == [
                10, 20, 30, 40, 50, 60,
            ])
        // Average: each byte adds half the sum of the one on its left and the one above: 10, then 15 + 5.
        let average: [UInt8] = [3, 10, 15]
        #expect(try Self.decode(Self.png(width: 2, height: 1, depth: 8, colour: 0, lines: average)).pixels == [10, 20])
        #expect(throws: NoteFormatError.badPicture("test")) {
            try Self.decode(Self.png(width: 1, height: 1, depth: 8, colour: 0, lines: [5, 0]))
        }
    }

    /// A 3 by 3 grey picture interlaced: each pixel holds 10 times its row plus its column.
    @Test func anInterlacedPictureReads() throws {
        // The Adam7 passes of 3 by 3 that hold pixels: 1 (0,0), 4 (2,0), 5 (0,2) (2,2), 6 (1,0) (1,2),
        // 7 the middle row.
        let lines: [UInt8] = [0, 0, 0, 2, 0, 20, 22, 0, 1, 0, 21, 0, 10, 11, 12]
        let picture = try Self.decode(
            Self.png(width: 3, height: 3, depth: 8, colour: 0, interlaced: true, lines: lines))
        #expect(picture.pixels == [0, 1, 2, 10, 11, 12, 20, 21, 22])
    }

    /// A picture too large to read is refused by its header, before its data is inflated: the tiny
    /// data here would fail otherwise with another error (#973).
    @Test(arguments: [(8192, 8192, 8, 6), (1 << 15, 1 << 14, 1, 0), (1 << 30, 1, 8, 0)])
    func aPictureTooLargeIsRefusedBeforeItsData(width: Int, height: Int, depth: Int, colour: Int) throws {
        let bytes = Self.png(width: width, height: height, depth: depth, colour: colour, lines: [0])
        #expect(throws: NoteFormatError.badBitmapSize(width: width, height: height)) { try Self.decode(bytes) }
        #expect(throws: NoteFormatError.badBitmapSize(width: width, height: height)) {
            try PortablePNG.header(bytes, name: "test")
        }
    }

    /// A size past the specification's 31 bits is refused before it becomes an `Int`: in WebAssembly,
    /// where `Int` has 32 bits, it would stop the reader (#973).
    @Test(arguments: [(1 << 31, 1), (1, 1 << 31), (Int(UInt32.max), Int(UInt32.max))])
    func aSizePastThirtyOneBitsIsRefused(width: Int, height: Int) {
        let bytes = Self.png(width: width, height: height, depth: 8, colour: 0, lines: [0])
        #expect(throws: NoteFormatError.badPicture("test")) { try PortablePNG.header(bytes, name: "test") }
    }

    @Test func theLargestPictureTheLimitTakesIsRead() throws {
        // 4096 by 8191 in RGBA: 1 + 4 * 4096 bytes a row, just under 128 MB in all.
        let header = try PortablePNG.header(
            Self.png(width: 4096, height: 8191, depth: 8, colour: 6, lines: [0]), name: "test")
        #expect(header.dataBytes <= Int64(NoteLimits.pictureBytes))
    }

    @Test func aPictureWhoseDataRunsPastItsSizeIsRefused() throws {
        let lines = [UInt8](repeating: 0, count: 100_000)
        #expect(throws: NoteFormatError.badPicture("test")) {
            try Self.decode(Self.png(width: 2, height: 2, depth: 8, colour: 0, lines: lines))
        }
    }

    @Test func aDamagedPictureIsRefusedNeverACrash() throws {
        let png = [UInt8](try FixtureTests.fixture("colour.png"))
        let picture = try Self.decode(png)
        for at in png.indices {
            var damaged = png
            damaged[at] ^= 0x41
            // A byte of an ancillary chunk has no checksum the reader checks: such a copy may still read.
            if let read = try? Self.decode(damaged) { #expect(read.width == picture.width) }
        }
        for length in 0..<png.count where length < png.count - 12 {
            #expect(throws: NoteFormatError.self) { try Self.decode(Array(png.prefix(length))) }
        }
        #expect(throws: NoteFormatError.badPicture("test")) { try Self.decode([1, 2, 3]) }
    }

    /// A damaged transparency would change the pixels with no word: its checksum is read too (#973).
    @Test func aDamagedTransparencyIsRefused() throws {
        let clear: [(String, [UInt8])] = [("PLTE", [0, 0, 0]), ("tRNS", [0])]
        var png = Self.png(width: 1, height: 1, depth: 8, colour: 3, lines: [0, 0], before: clear)
        #expect(try Self.decode(png).pixels == [255])
        let type = try #require(png.indices.first { png[$0...].starts(with: Array("tRNS".utf8)) })
        png[type + 4] = 255
        #expect(throws: NoteFormatError.badPicture("test")) { try Self.decode(png) }
    }

    // MARK: - Strokes and scaling

    @Test func aStrokeCoversThePixelsWithinHalfItsWidth() throws {
        let stroke = PenStroke(points: [CGPoint(x: 10, y: 10), CGPoint(x: 30, y: 10)], thickness: 400)
        let pixels = try PortableDrawing.strokeCoverage(stroke, width: 40, height: 20)
        let covered = { (x: Int, y: Int) in pixels[y * 40 + x] == 255 }
        // Rows 8 to 11 hold the centres 8.5 to 11.5, within 2 pixels of row 10.
        #expect((8...11).allSatisfy { covered(20, $0) })
        #expect(!covered(20, 7) && !covered(20, 12))
        // The ends are round: past the end on the line, not at its corner.
        #expect(covered(31, 10) && !covered(32, 8))
        #expect(pixels.allSatisfy { $0 == 0 || $0 == 255 })
        #expect(pixels.filter { $0 == 255 }.count == 92)
    }

    @Test func aDotIsARoundSpotAndAThinStrokeOnePixel() throws {
        let dot = try PortableDrawing.strokeCoverage(
            PenStroke(points: [CGPoint(x: 5, y: 5)], thickness: 600), width: 10, height: 10)
        #expect(dot.filter { $0 == 255 }.count == 32)
        let thin = try PortableDrawing.strokeCoverage(
            PenStroke(points: [CGPoint(x: 0, y: 2.5), CGPoint(x: 10, y: 2.5)], thickness: 10), width: 10, height: 5)
        #expect(thin.filter { $0 == 255 }.count == 10)
    }

    @Test func aStrokeFarOffThePageIsRefused() {
        for point in [CGPoint(x: Double.nan, y: 1), CGPoint(x: 1, y: Double.infinity), CGPoint(x: 1e12, y: 1)] {
            #expect(throws: NoteFormatError.self) {
                try PortableDrawing.strokeCoverage(PenStroke(points: [point]), width: 10, height: 10)
            }
        }
        #expect(throws: NoteFormatError.badBitmapSize(width: 0, height: 10)) {
            try PortableDrawing.strokeCoverage(PenStroke(points: [CGPoint(x: 1, y: 1)]), width: 0, height: 10)
        }
    }

    @Test func aScaledPictureWeighsWhatEachPixelCovers() throws {
        let row = PageBitmap(width: 3, height: 1, pixels: [0, 90, 180])
        #expect(try PortableDrawing.scaled(row, toWidth: 2, height: 1).pixels == [30, 150])
        #expect(try PortableDrawing.scaled(row, toWidth: 3, height: 1) == row)
        let square = PageBitmap(width: 2, height: 2, pixels: [0, 100, 200, 255])
        #expect(try PortableDrawing.scaled(square, toWidth: 1, height: 1).pixels == [139])
        #expect(
            try PortableDrawing.scaled(square, toWidth: 4, height: 2).pixels == [0, 0, 100, 100, 200, 200, 255, 255])
        #expect(throws: NoteFormatError.badBitmapSize(width: 0, height: 3)) {
            try PortableDrawing.scaled(square, toWidth: 0, height: 3)
        }
        #expect(throws: NoteFormatError.badBitmapSize(width: 2, height: 2)) {
            try PortableDrawing.scaled(PageBitmap(width: 2, height: 2, pixels: [0]), toWidth: 1, height: 1)
        }
    }
}

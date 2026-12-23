import Foundation
import InkPagesKit
import NoteFormat
import Testing

#if canImport(CryptoKit)
    import CryptoKit
#endif

/// Image Editing's styles on the Mac (#356): the same ids as the registry and the same pixels as
/// the tablet's `Retouch`, over the twin fixtures both suites read.
@Suite struct ImageStylesTests {
    /// `plugins/lasso-actions/native-tests/fixtures/twin-styles.txt`, which `TwinStyles.java` checks too.
    static let twinFile = URL(filePath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appending(path: "../../plugins/lasso-actions/native-tests/fixtures/twin-styles.txt")
        .standardizedFileURL

    /// The two pictures, by the formulas of `TwinStyles.fixture`.
    static func fixture(_ name: String) -> ImagePixels {
        if name == "square24" {
            let size = 24
            var argb: [UInt32] = []
            for y in 0..<size {
                for x in 0..<size {
                    let square = x > size / 4 && x < 3 * size / 4 && y > size / 4 && y < 3 * size / 4
                    let alpha: UInt32 = x == 0 && y == 0 ? 0 : 0xFF
                    argb.append(
                        square
                            ? alpha << 24 | 0x203040
                            : alpha << 24 | UInt32(x * 9 % 256) << 16 | UInt32(y * 7 % 256) << 8 | 200)
                }
            }
            return ImagePixels(argb: argb, width: size, height: size)
        }
        let w = 80
        let h = 60
        var argb: [UInt32] = []
        for y in 0..<h {
            for x in 0..<w {
                let alpha = UInt32(y < 8 ? (x * 3) % 256 : 0xFF)
                let rgb: UInt32 =
                    abs(x - y * 4 / 3) < 2
                    ? 0x101010
                    : UInt32((x * 3 + y) % 256) << 16 | UInt32((y * 4) % 256) << 8 | UInt32(((x + y) * 2) % 256)
                argb.append(alpha << 24 | rgb)
            }
        }
        return ImagePixels(argb: argb, width: w, height: h)
    }

    /// One case of the twin file: `<fixture> style:<id>[+transparent][+thick]` or `<fixture> edit:<id>`.
    static func run(_ name: String, _ label: String) throws -> ImagePixels {
        var picture = fixture(name)
        let parts = label.split(separator: ":", maxSplits: 1).map(String.init)
        let words = parts[1].split(separator: "+").map(String.init)
        if parts[0] == "style" {
            try ImageStyles.style(
                words[0], &picture, transparent: words.contains("transparent"), thick: words.contains("thick"))
        } else {
            try ImageStyles.edit(words[0], &picture)
        }
        return picture
    }

    static func twinLines() throws -> [[String]] {
        try String(contentsOf: twinFile, encoding: .utf8)
            .split(separator: "\n").map { $0.split(separator: " ").map(String.init) }
    }

    @Test func theTwinFileCoversEveryStyleOptionAndEdit() throws {
        let labels = Set(try Self.twinLines().map { $0[1] })
        for style in Registry.ImageEditingStyles.styles {
            #expect(labels.contains("style:\(style)") && labels.contains("style:\(style)+transparent"))
        }
        #expect(labels.contains("style:\(ImageStyles.thickStyle)+transparent+thick"))
        for edit in ImageStyles.knownEdits { #expect(labels.contains("edit:\(edit)")) }
    }

    @Test func everyStyleOfTheRegistryIsPortedAndNoOther() {
        #expect(Set(Registry.ImageEditingStyles.styles) == ImageStyles.knownStyles)
        #expect(ImageStyles.knownEdits.isSubset(of: Set(Registry.ImageEditingStyles.edits)))
        #expect(Registry.ImageEditingStyles.options == ["transparent", "thick"])
    }

    /// Whether Apple's CryptoKit, whose hash the next test compares, is on this system.
    #if canImport(CryptoKit)
        static let hasCryptoKit = true
    #else
        static let hasCryptoKit = false
    #endif

    /// Skipped on Linux, where only Apple's CryptoKit hash is missing (#905).
    @Test(.enabled(if: ImageStylesTests.hasCryptoKit)) func everyCaseGivesTheTabletsPixels() throws {
        #if canImport(CryptoKit)
            for line in try Self.twinLines() {
                let bytes = try Self.run(line[0], line[1]).argb.flatMap {
                    [UInt8($0 >> 24), UInt8($0 >> 16 & 0xFF), UInt8($0 >> 8 & 0xFF), UInt8($0 & 0xFF)]
                }
                let hash = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
                #expect(hash == line[2], "\(line[0]) \(line[1])")
            }
        #endif
    }

    @Test func everyOutputIsAMantaGrey() throws {
        for line in try Self.twinLines() where !line[1].hasPrefix("edit:invert") {
            let picture = try Self.run(line[0], line[1])
            for pixel in picture.argb where pixel >> 24 != 0 {
                let grey = UInt8(pixel & 0xFF)
                #expect(UInt8(pixel >> 16 & 0xFF) == grey && UInt8(pixel >> 8 & 0xFF) == grey)
                #expect(MantaGreys.levels.contains(grey), "\(line[0]) \(line[1]): \(grey)")
            }
        }
    }

    @Test func anUnknownIdIsRefused() {
        var picture = Self.fixture("square24")
        #expect(throws: ImageStyleError.unknownStyle("sepia")) {
            try ImageStyles.style("sepia", &picture, transparent: false, thick: false)
        }
        #expect(throws: ImageStyleError.unknownEdit("rotate")) { try ImageStyles.edit("rotate", &picture) }
    }
}

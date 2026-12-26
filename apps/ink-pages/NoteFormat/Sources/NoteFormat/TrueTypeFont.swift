// The parts of a TrueType font the portable text drawing reads (#976): the metrics of `head`, `hhea` and
// `maxp`, the characters of `cmap` (format 4, the Basic Multilingual Plane), the advances of `hmtx` and the
// quadratic outlines of `glyf` through `loca`. Every address and length is checked before it is read, so a
// damaged font fails with `drawingUnavailable` and never stops the program.
// The layout of each table: https://learn.microsoft.com/en-us/typography/opentype/spec/otff
import PortableFoundation

struct TrueTypeFont: Sendable {
    /// One point of an outline in font units, y up, on the curve or the control point of a quadratic curve.
    struct Point: Sendable, Equatable {
        let x: Double
        let y: Double
        let onCurve: Bool
    }

    /// The tablet's text font, Roboto Regular (`FontData`); nil only if the copy in the core is damaged.
    static let roboto: TrueTypeFont? = Data(base64Encoded: FontData.roboto).flatMap {
        try? TrueTypeFont(bytes: [UInt8]($0))
    }

    let unitsPerEm: Int
    /// The top of the highest glyph and the bottom of the lowest, from `head`, in font units.
    let top: Int
    let bottom: Int
    /// The line's ascender and descender (below the baseline, positive here), from `hhea`.
    let ascender: Int
    let descender: Int
    let glyphCount: Int
    /// The most points a simple glyph has, as `maxp` declares; a glyph with more is damaged.
    private let pointLimit: Int

    private let bytes: [UInt8]
    private let glyf: Range<Int>
    private let loca: Range<Int>
    private let hmtx: Range<Int>
    private let longLoca: Bool
    private let metricCount: Int
    /// The character to glyph map, filled from the font's format 4 subtable.
    private let glyphs: [UInt32: Int]

    /// The glyph of a character the font lacks: a box with a cross in Roboto.
    static let missingGlyph = 0
    /// The most parts a composite glyph may nest.
    private static let nestingLimit = 4

    init(bytes: [UInt8]) throws {
        self.bytes = bytes
        let tables = try Self.tables(bytes)
        func table(_ tag: String, least: Int) throws -> Range<Int> {
            guard let range = tables[tag], range.count >= least else { throw NoteFormatError.drawingUnavailable }
            return range
        }
        let head = try table("head", least: 54)
        let hhea = try table("hhea", least: 36)
        let maxp = try table("maxp", least: 8)
        glyf = try table("glyf", least: 0)
        loca = try table("loca", least: 0)
        hmtx = try table("hmtx", least: 4)
        let cmap = try table("cmap", least: 4)
        unitsPerEm = Self.unsigned16(bytes, head.lowerBound + 18)
        top = Self.signed16(bytes, head.lowerBound + 42)
        bottom = Self.signed16(bytes, head.lowerBound + 38)
        longLoca = Self.signed16(bytes, head.lowerBound + 50) == 1
        ascender = Self.signed16(bytes, hhea.lowerBound + 4)
        descender = -Self.signed16(bytes, hhea.lowerBound + 6)
        metricCount = Self.unsigned16(bytes, hhea.lowerBound + 34)
        glyphCount = Self.unsigned16(bytes, maxp.lowerBound + 4)
        pointLimit = Self.unsigned16(bytes, maxp.lowerBound + 6)
        guard unitsPerEm > 0, metricCount > 0, glyphCount > 0, top > bottom,
            loca.count >= (glyphCount + 1) * (longLoca ? 4 : 2), hmtx.count >= metricCount * 4
        else { throw NoteFormatError.drawingUnavailable }
        glyphs = try Self.characterMap(bytes, cmap)
    }

    /// The glyph of `scalar`, or `missingGlyph` when the font has none.
    func glyph(_ scalar: Unicode.Scalar) -> Int {
        glyphs[scalar.value] ?? Self.missingGlyph
    }

    /// Whether the font draws `scalar` with a glyph of its own.
    func has(_ scalar: Unicode.Scalar) -> Bool {
        glyphs[scalar.value] != nil
    }

    /// How far the pen moves after `glyph`, in font units.
    func advance(_ glyph: Int) -> Int {
        let index = min(max(glyph, 0), metricCount - 1)
        return Self.unsigned16(bytes, hmtx.lowerBound + 4 * index)
    }

    /// The closed contours of `glyph` in font units, each a list of points; none for a glyph with no outline.
    func contours(_ glyph: Int) throws -> [[Point]] {
        try contours(glyph, depth: 0)
    }

    // MARK: - Reading

    private func contours(_ glyph: Int, depth: Int) throws -> [[Point]] {
        guard glyph >= 0, glyph < glyphCount, depth <= Self.nestingLimit else {
            throw NoteFormatError.drawingUnavailable
        }
        let start = location(glyph)
        let end = location(glyph + 1)
        guard start <= end, end <= glyf.count else { throw NoteFormatError.drawingUnavailable }
        guard end - start >= 10 else { return [] }
        let at = glyf.lowerBound + start
        let reader = Reader(bytes: bytes, range: at..<glyf.lowerBound + end)
        let count = Self.signed16(bytes, at)
        return count >= 0 ? try simple(reader, contours: count) : try composite(reader, depth: depth)
    }

    /// A glyph's offset in `glyf`.
    private func location(_ glyph: Int) -> Int {
        longLoca
            ? Int(Self.unsigned32(bytes, loca.lowerBound + 4 * glyph))
            : 2 * Self.unsigned16(bytes, loca.lowerBound + 2 * glyph)
    }

    private func simple(_ reader: Reader, contours count: Int) throws -> [[Point]] {
        var reader = reader
        reader.skip(10)
        var ends: [Int] = []
        for _ in 0..<count { ends.append(try reader.unsigned16()) }
        guard let last = ends.last else { return [] }
        let pointCount = last + 1
        guard pointCount <= pointLimit, zip(ends, ends.dropFirst()).allSatisfy({ $0 < $1 }) else {
            throw NoteFormatError.drawingUnavailable
        }
        reader.skip(try reader.unsigned16())
        // Flags: 1 on the curve, 2 and 4 a one-byte x and y, 8 repeated, 16 and 32 the sign of a short value or
        // the same value as before.
        var flags: [UInt8] = []
        while flags.count < pointCount {
            let flag = try reader.byte()
            flags.append(flag)
            if flag & 8 != 0 {
                let repeats = Int(try reader.byte())
                flags += [UInt8](repeating: flag, count: repeats)
            }
        }
        guard flags.count == pointCount else { throw NoteFormatError.drawingUnavailable }
        func coordinates(short: UInt8, same: UInt8) throws -> [Int] {
            var value = 0
            return try flags.map { flag in
                if flag & short != 0 {
                    let step = Int(try reader.byte())
                    value += flag & same != 0 ? step : -step
                } else if flag & same == 0 {
                    value += try reader.signed16()
                }
                return value
            }
        }
        let xs = try coordinates(short: 2, same: 16)
        let ys = try coordinates(short: 4, same: 32)
        var result: [[Point]] = []
        var first = 0
        for end in ends {
            result.append(
                (first...end).map { Point(x: Double(xs[$0]), y: Double(ys[$0]), onCurve: flags[$0] & 1 != 0) })
            first = end + 1
        }
        return result
    }

    private func composite(_ reader: Reader, depth: Int) throws -> [[Point]] {
        var reader = reader
        reader.skip(10)
        var result: [[Point]] = []
        // Flags: 1 word arguments, 2 the arguments are an offset, 8 one scale, 0x20 more parts, 0x40 an x and y
        // scale, 0x80 a 2 by 2 matrix.
        while true {
            let flags = try reader.unsigned16()
            let part = try reader.unsigned16()
            let (dx, dy) =
                flags & 1 != 0
                ? (try reader.signed16(), try reader.signed16())
                : (Int(Int8(bitPattern: try reader.byte())), Int(Int8(bitPattern: try reader.byte())))
            // A part placed by matching points is not used by Roboto and is refused, never drawn wrong.
            guard flags & 2 != 0 else { throw NoteFormatError.drawingUnavailable }
            var matrix = (a: 1.0, b: 0.0, c: 0.0, d: 1.0)
            if flags & 8 != 0 {
                let scale = try reader.fixed2Dot14()
                matrix = (scale, 0, 0, scale)
            } else if flags & 0x40 != 0 {
                matrix = (try reader.fixed2Dot14(), 0, 0, try reader.fixed2Dot14())
            } else if flags & 0x80 != 0 {
                let (a, b) = (try reader.fixed2Dot14(), try reader.fixed2Dot14())
                matrix = (a, b, try reader.fixed2Dot14(), try reader.fixed2Dot14())
            }
            for contour in try contours(part, depth: depth + 1) {
                result.append(
                    contour.map { point in
                        Point(
                            x: matrix.a * point.x + matrix.c * point.y + Double(dx),
                            y: matrix.b * point.x + matrix.d * point.y + Double(dy), onCurve: point.onCurve)
                    })
            }
            guard flags & 0x20 != 0 else { return result }
        }
    }

    /// The table directory: each table's bytes by its tag.
    private static func tables(_ bytes: [UInt8]) throws -> [String: Range<Int>] {
        guard bytes.count >= 12 else { throw NoteFormatError.drawingUnavailable }
        let count = unsigned16(bytes, 4)
        guard bytes.count >= 12 + 16 * count else { throw NoteFormatError.drawingUnavailable }
        var found: [String: Range<Int>] = [:]
        for index in 0..<count {
            let at = 12 + 16 * index
            let tag = String(decoding: bytes[at..<at + 4], as: UTF8.self)
            let offset = Int(unsigned32(bytes, at + 8))
            let length = Int(unsigned32(bytes, at + 12))
            guard offset <= bytes.count, length <= bytes.count - offset else {
                throw NoteFormatError.drawingUnavailable
            }
            found[tag] = offset..<offset + length
        }
        return found
    }

    /// The characters of the Windows Unicode subtable of format 4 and their glyphs.
    private static func characterMap(_ bytes: [UInt8], _ cmap: Range<Int>) throws -> [UInt32: Int] {
        let base = cmap.lowerBound
        let count = unsigned16(bytes, base + 2)
        guard cmap.count >= 4 + 8 * count else { throw NoteFormatError.drawingUnavailable }
        for index in 0..<count {
            let at = base + 4 + 8 * index
            let offset = Int(unsigned32(bytes, at + 4))
            guard unsigned16(bytes, at) == 3, unsigned16(bytes, at + 2) == 1, offset <= cmap.count - 14,
                unsigned16(bytes, base + offset) == 4
            else { continue }
            return try format4(bytes, at: base + offset, end: cmap.upperBound)
        }
        throw NoteFormatError.drawingUnavailable
    }

    private static func format4(_ bytes: [UInt8], at start: Int, end: Int) throws -> [UInt32: Int] {
        let segments = unsigned16(bytes, start + 6) / 2
        let ends = start + 14
        let starts = ends + 2 * segments + 2
        let deltas = starts + 2 * segments
        let offsets = deltas + 2 * segments
        guard offsets + 2 * segments <= end else { throw NoteFormatError.drawingUnavailable }
        var map: [UInt32: Int] = [:]
        for segment in 0..<segments {
            let first = unsigned16(bytes, starts + 2 * segment)
            let last = unsigned16(bytes, ends + 2 * segment)
            let delta = unsigned16(bytes, deltas + 2 * segment)
            let rangeOffset = unsigned16(bytes, offsets + 2 * segment)
            guard first <= last, last != 0xffff else { continue }
            for code in first...last {
                var glyph: Int
                if rangeOffset == 0 {
                    glyph = (code + delta) & 0xffff
                } else {
                    let at = offsets + 2 * segment + rangeOffset + 2 * (code - first)
                    guard at + 2 <= end else { throw NoteFormatError.drawingUnavailable }
                    glyph = unsigned16(bytes, at)
                    if glyph != 0 { glyph = (glyph + delta) & 0xffff }
                }
                if glyph != 0 { map[UInt32(code)] = glyph }
            }
        }
        return map
    }

    private static func unsigned16(_ bytes: [UInt8], _ at: Int) -> Int {
        Int(bytes[at]) << 8 | Int(bytes[at + 1])
    }

    private static func signed16(_ bytes: [UInt8], _ at: Int) -> Int {
        Int(Int16(bitPattern: UInt16(unsigned16(bytes, at))))
    }

    private static func unsigned32(_ bytes: [UInt8], _ at: Int) -> UInt32 {
        UInt32(unsigned16(bytes, at)) << 16 | UInt32(unsigned16(bytes, at + 2))
    }

    /// Reads one glyph's bytes in order, failing at its end.
    private struct Reader {
        let bytes: [UInt8]
        let range: Range<Int>
        private var at: Int

        init(bytes: [UInt8], range: Range<Int>) {
            self.bytes = bytes
            self.range = range
            at = range.lowerBound
        }

        mutating func skip(_ count: Int) { at += count }

        mutating func byte() throws -> UInt8 {
            guard at >= range.lowerBound, at < range.upperBound else { throw NoteFormatError.drawingUnavailable }
            defer { at += 1 }
            return bytes[at]
        }

        mutating func unsigned16() throws -> Int {
            Int(try byte()) << 8 | Int(try byte())
        }

        mutating func signed16() throws -> Int {
            Int(Int16(bitPattern: UInt16(try unsigned16())))
        }

        /// A signed 2.14 fixed number.
        mutating func fixed2Dot14() throws -> Double {
            Double(try signed16()) / 16384
        }
    }
}

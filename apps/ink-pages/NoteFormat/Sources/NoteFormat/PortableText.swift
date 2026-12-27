// The pixels of a text box's typed text, for the systems with no Core Text (#976): Roboto Regular, the
// tablet's font, read by `TrueTypeFont`, laid out by the tablet's rule as measured on the fixtures
// (`docs/supernote.md`, the typed text facts of #976), and filled by area coverage, anti-aliased. Only `+ - * /`, square roots
// and whole rounding in floating point, so Linux and WebAssembly give the same bytes.
import PortableFoundation

enum PortableText {
    /// Where the tablet puts the first letter's pen in its box, in font sizes from the frame's left edge; the
    /// right side keeps as much free, so a line holds the frame's width less twice this (measured, #976).
    static let inset = 0.48
    /// The character that starts a new line, and the one a line breaks after.
    private static let newline: Unicode.Scalar = "\n"
    private static let space: Unicode.Scalar = " "

    /// The lines `text` takes in a box `width` pixels wide at `fontSize`: broken after the last space that
    /// fits, a word longer than a line broken after its last character that fits, and at each new line.
    /// shortcut: a greedy break with no kerning or ligature; Android's own break strategy is not measured on
    /// a text of several words per line yet (`docs/supernote.md`, the typed text facts of #976).
    static func lines(_ text: String, width: Int, fontSize: Double, font: TrueTypeFont) -> [[Unicode.Scalar]] {
        let scale = fontSize / Double(font.unitsPerEm)
        let room = Double(width) - 2 * inset * fontSize
        func length(_ scalars: ArraySlice<Unicode.Scalar>) -> Double {
            scalars.reduce(0) { $0 + Double(font.advance(font.glyph($1))) * scale }
        }
        var result: [[Unicode.Scalar]] = []
        for paragraph in Array(text.unicodeScalars).split(separator: newline, omittingEmptySubsequences: false) {
            var rest = paragraph[...]
            repeat {
                var end = rest.endIndex
                if length(rest) > room {
                    // The last space whose text before it fits, else as many characters as fit, at least one.
                    let spaces = rest.indices.filter { rest[$0] == space && length(rest[rest.startIndex..<$0]) <= room }
                    if let last = spaces.last, last > rest.startIndex {
                        end = last
                    } else {
                        end = rest.index(after: rest.startIndex)
                        while end < rest.endIndex, length(rest[rest.startIndex...end]) <= room { end += 1 }
                    }
                }
                result.append(Array(rest[rest.startIndex..<end]))
                rest = rest[end...]
                while rest.first == space { rest = rest.dropFirst() }
            } while !rest.isEmpty
        }
        return result
    }

    /// The characters of `text` the font has no glyph for, each once, in order: each is drawn as the font's
    /// box for a missing character (#976).
    static func missing(in text: String, font: TrueTypeFont) -> [Character] {
        var seen: [Character] = []
        for character in text where character != "\n" {
            if character.unicodeScalars.contains(where: { !font.has($0) }), !seen.contains(character) {
                seen.append(character)
            }
        }
        return seen
    }

    /// How much of each pixel `text` covers, 0 to 255, in a `width * height` box: the lines of `lines`, each
    /// `lineHeight` below the one before. The first baseline sits the font's top (`head`'s highest point) below
    /// the frame's top, rounded up to a whole pixel as Android's integer font metrics are (measured, #976).
    /// What runs past the box is cut.
    /// shortcut: the tablet draws a wrapped line below its frame (#590); a box here holds only what fits.
    static func coverage(
        _ text: String, width: Int, height: Int, fontSize: Double, font: TrueTypeFont
    ) throws -> [UInt8] {
        guard width > 0, height > 0, let count = NoteLimits.pixelCount(width: width, height: height),
            fontSize > 0, fontSize <= Double(NoteLimits.fontSize)
        else { throw NoteFormatError.badBitmapSize(width: width, height: height) }
        var box = [Double](repeating: 0, count: count)
        let scale = fontSize / Double(font.unitsPerEm)
        var baseline = (Double(font.top) * scale).rounded(.up)
        for line in lines(text, width: width, fontSize: fontSize, font: font) {
            var pen = inset * fontSize
            for scalar in line {
                let glyph = font.glyph(scalar)
                try fill(try font.contours(glyph), at: (pen, baseline), scale: scale, into: &box, width: width)
                pen += Double(font.advance(glyph)) * scale
            }
            baseline += lineHeight(fontSize: fontSize, font: font)
        }
        return box.map { UInt8((min($0, 1) * 255).rounded()) }
    }

    /// The distance between two baselines: an ascender of 1900 and a descender of 500 units, each rounded to the
    /// nearest pixel as Android's integer font metrics are, 47 px at 40, the tablet's distance in
    /// `wrapped-text-tablet.note` (#976). The core's copy of Roboto 2 keeps 2146 and 555 in `hhea`, which give 53;
    /// 1900 and 500 are the line metrics Roboto's build for Android sets (an inference that fits the measurement).
    /// shortcut: measured at 40 px only; measure a wrapped box at another size when one is drawn.
    static func lineHeight(fontSize: Double, font: TrueTypeFont) -> Double {
        let scale = fontSize / Double(font.unitsPerEm)
        return (androidLine.ascender * scale).rounded() + (androidLine.descender * scale).rounded()
    }

    /// Roboto's line ascender and descender, in font units, as the tablet spaces lines (`lineHeight`).
    static let androidLine = (ascender: 1900.0, descender: 500.0)

    // MARK: - Filling

    /// A point in box pixels, y down.
    private typealias Spot = (x: Double, y: Double)

    /// Fills the glyph `contours` with its pen at `origin`, keeping in each pixel of `box` the larger cover.
    private static func fill(
        _ contours: [[TrueTypeFont.Point]], at origin: Spot, scale: Double, into box: inout [Double], width: Int
    ) throws {
        let height = box.count / width
        let paths = contours.map { contour in
            flattened(
                contour.map {
                    TrueTypeFont.Point(x: origin.x + $0.x * scale, y: origin.y - $0.y * scale, onCurve: $0.onCurve)
                })
        }
        let spots = paths.joined()
        guard let first = spots.first else { return }
        var (left, top, right, bottom) = (first.x, first.y, first.x, first.y)
        for spot in spots {
            (left, right) = (min(left, spot.x), max(right, spot.x))
            (top, bottom) = (min(top, spot.y), max(bottom, spot.y))
        }
        guard NoteLimits.isCoordinate(left), NoteLimits.isCoordinate(right), NoteLimits.isCoordinate(top),
            NoteLimits.isCoordinate(bottom)
        else { throw NoteFormatError.drawingUnavailable }
        let (column, row) = (Int(left.rounded(.down)), Int(top.rounded(.down)))
        let glyphWidth = Int(right.rounded(.up)) - column + 2
        let glyphHeight = Int(bottom.rounded(.up)) - row + 1
        guard column < width, row < height, column + glyphWidth > 0, row + glyphHeight > 0 else { return }
        var area = Accumulator(width: glyphWidth, height: glyphHeight)
        let shift = Spot(x: Double(column), y: Double(row))
        for path in paths {
            for (from, to) in zip(path, path.dropFirst()) {
                area.line(from: (from.x - shift.x, from.y - shift.y), to: (to.x - shift.x, to.y - shift.y))
            }
        }
        let cover = area.cover()
        for y in max(0, -row)..<min(glyphHeight, height - row) {
            for x in max(0, -column)..<min(glyphWidth, width - column) {
                let at = (row + y) * width + column + x
                box[at] = max(box[at], cover[y * glyphWidth + x])
            }
        }
    }

    /// The points of a closed `contour`, in box pixels, along its lines and quadratic curves, the first point repeated last.
    /// A curve's two off-curve points in a row have their midpoint on the curve, as TrueType defines.
    private static func flattened(_ contour: [TrueTypeFont.Point]) -> [Spot] {
        guard let firstOn = contour.firstIndex(where: \.onCurve) else {
            guard let first = contour.first, let last = contour.last else { return [] }
            let start = Spot(x: (first.x + last.x) / 2, y: (first.y + last.y) / 2)
            return walk(contour, from: start)
        }
        let turned = Array(contour[(firstOn + 1)...] + contour[..<firstOn])
        return walk(turned, from: Spot(x: contour[firstOn].x, y: contour[firstOn].y))
    }

    private static func walk(_ points: [TrueTypeFont.Point], from start: Spot) -> [Spot] {
        var result = [start]
        var current = start
        var control: Spot?
        func curve(to end: Spot, via middle: Spot) {
            // Enough straight pieces that each stays within a small part of a pixel of the curve.
            let (bendX, bendY) = (current.x - 2 * middle.x + end.x, current.y - 2 * middle.y + end.y)
            let pieces = 1 + Int((curveTolerance * (bendX * bendX + bendY * bendY)).squareRoot().squareRoot())
            for step in 1...pieces {
                let t = Double(step) / Double(pieces)
                let u = 1 - t
                result.append(
                    Spot(
                        x: u * u * current.x + 2 * u * t * middle.x + t * t * end.x,
                        y: u * u * current.y + 2 * u * t * middle.y + t * t * end.y))
            }
            current = end
        }
        for point in points + [TrueTypeFont.Point(x: start.x, y: start.y, onCurve: true)] {
            let spot = Spot(x: point.x, y: point.y)
            if point.onCurve {
                if let middle = control { curve(to: spot, via: middle) } else { result.append(spot) }
                current = spot
                control = nil
            } else if let middle = control {
                curve(to: Spot(x: (middle.x + spot.x) / 2, y: (middle.y + spot.y) / 2), via: middle)
                control = spot
            } else {
                control = spot
            }
        }
        return result
    }

    /// The factor of a curve's bend in pixels that gives its number of pieces (font-rs's rule).
    private static let curveTolerance = 3.0

    /// The signed area each line adds to the pixels it crosses; their running sum along a row is how much of
    /// each pixel the outline covers. The method of font-rs (Apache-2.0, Raph Levien):
    /// https://github.com/raphlinus/font-rs/blob/master/src/raster.rs
    private struct Accumulator {
        let width: Int
        let height: Int
        private var area: [Double]

        init(width: Int, height: Int) {
            self.width = width
            self.height = height
            area = [Double](repeating: 0, count: width * height + 2)
        }

        mutating func line(from start: (x: Double, y: Double), to end: (x: Double, y: Double)) {
            guard start.y != end.y else { return }
            let (direction, low, high) = start.y < end.y ? (1.0, start, end) : (-1.0, end, start)
            let slope = (high.x - low.x) / (high.y - low.y)
            var x = low.x
            let firstRow = max(0, Int(low.y.rounded(.down)))
            if low.y < 0 { x -= low.y * slope }
            let lastRow = min(height, Int(high.y.rounded(.up)))
            guard firstRow < lastRow else { return }
            for row in firstRow..<lastRow {
                let rowStart = row * width
                let dy = min(Double(row + 1), high.y) - max(Double(row), low.y)
                let next = x + slope * dy
                let weight = dy * direction
                let (x0, x1) = x < next ? (x, next) : (next, x)
                let x0Floor = x0.rounded(.down)
                let x1Ceiling = x1.rounded(.up)
                let (first, last) = (Int(x0Floor), Int(x1Ceiling))
                guard first >= 0, last < width else {
                    x = next
                    continue
                }
                if last <= first + 1 {
                    let middle = 0.5 * (x + next) - x0Floor
                    area[rowStart + first] += weight - weight * middle
                    area[rowStart + first + 1] += weight * middle
                } else {
                    let inverse = 1 / (x1 - x0)
                    let x0Part = x0 - x0Floor
                    let firstArea = 0.5 * inverse * (1 - x0Part) * (1 - x0Part)
                    let x1Part = x1 - x1Ceiling + 1
                    let lastArea = 0.5 * inverse * x1Part * x1Part
                    area[rowStart + first] += weight * firstArea
                    if last == first + 2 {
                        area[rowStart + first + 1] += weight * (1 - firstArea - lastArea)
                    } else {
                        let secondArea = inverse * (1.5 - x0Part)
                        area[rowStart + first + 1] += weight * (secondArea - firstArea)
                        for column in (first + 2)..<(last - 1) { area[rowStart + column] += weight * inverse }
                        let beforeLast = secondArea + Double(last - first - 3) * inverse
                        area[rowStart + last - 1] += weight * (1 - beforeLast - lastArea)
                    }
                    area[rowStart + last] += weight * lastArea
                }
                x = next
            }
        }

        /// How much of each pixel is covered, 0 to 1.
        func cover() -> [Double] {
            var sum = 0.0
            return (0..<width * height).map { index in
                sum += area[index]
                return min(abs(sum), 1)
            }
        }
    }
}

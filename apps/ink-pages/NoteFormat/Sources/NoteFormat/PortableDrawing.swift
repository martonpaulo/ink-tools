// The pixels of a stroke and a picture's scaling, for the systems with no Core Graphics (#973). Only
// `+ - * /` in floating point, and sums in 64-bit whole numbers, where `Int` has 32 bits in WebAssembly,
// so Linux and WebAssembly give the same bytes.
import PortableFoundation

enum PortableDrawing {
    /// A pixel's centre, from its top left corner; what a covered pixel holds.
    private static let pixelCentre = 0.5
    private static let covered = UInt8.max
    /// How much of each pixel of a `width * height` page `stroke` covers, 0 or 255: each pixel whose
    /// centre lies within half the stroke's width of its polyline. So the ends and the joins are
    /// round and nothing is smoothed, as Core Graphics fills with antialiasing off.
    static func strokeCoverage(_ stroke: PenStroke, width: Int, height: Int) throws -> [UInt8] {
        guard width > 0, height > 0, let count = NoteLimits.pixelCount(width: width, height: height) else {
            throw NoteFormatError.badBitmapSize(width: width, height: height)
        }
        let points = stroke.points.map { (x: Double($0.x), y: Double($0.y)) }
        guard points.allSatisfy({ NoteLimits.isCoordinate($0.x) && NoteLimits.isCoordinate($0.y) }) else {
            throw NoteFormatError.badStroke("a point lies far outside the page")
        }
        var pixels = [UInt8](repeating: 0, count: count)
        guard let first = points.first else { return pixels }
        let radius = StrokeRecord.drawnWidth(stroke) / 2
        let segments = points.count == 1 ? [(first, first)] : Array(zip(points, points.dropFirst()))
        /// The pixels from `low` to `high` on a side of `size` pixels, kept on the page.
        func pixelRange(_ low: Double, _ high: Double, _ size: Int) -> ClosedRange<Int>? {
            let (start, end) = (max(0, Int(low.rounded(.down))), min(size - 1, Int(high.rounded(.up))))
            return start <= end ? start...end : nil
        }
        for (from, to) in segments {
            guard
                let columns = pixelRange(min(from.x, to.x) - radius, max(from.x, to.x) + radius, width),
                let rows = pixelRange(min(from.y, to.y) - radius, max(from.y, to.y) + radius, height)
            else { continue }
            let (dx, dy) = (to.x - from.x, to.y - from.y)
            let length = dx * dx + dy * dy
            for row in rows {
                for column in columns {
                    let (x, y) = (Double(column) + pixelCentre - from.x, Double(row) + pixelCentre - from.y)
                    // The nearest point of the segment, as a share of its length from `from`.
                    let along = length == 0 ? 0 : min(max((x * dx + y * dy) / length, 0), 1)
                    let (offX, offY) = (x - along * dx, y - along * dy)
                    if offX * offX + offY * offY <= radius * radius { pixels[row * width + column] = covered }
                }
            }
        }
        return pixels
    }

    /// `picture` scaled to `width * height`: each new pixel is the mean of the pixels of `picture`
    /// it covers, each weighed by the part of it that is covered. A picture of the same size keeps its
    /// pixels.
    static func scaled(_ picture: PageBitmap, toWidth width: Int, height: Int) throws -> PageBitmap {
        let (sourceWidth, sourceHeight) = (picture.width, picture.height)
        guard sourceWidth > 0, sourceHeight > 0,
            NoteLimits.pixelCount(width: sourceWidth, height: sourceHeight) == picture.pixels.count
        else { throw NoteFormatError.badBitmapSize(width: sourceWidth, height: sourceHeight) }
        guard width > 0, height > 0, let count = NoteLimits.pixelCount(width: width, height: height) else {
            throw NoteFormatError.badBitmapSize(width: width, height: height)
        }
        // The weights of one new pixel add up to the source's width along a row and to its height down
        // a column, so all of them to its pixel count.
        let total = Int64(sourceWidth) * Int64(sourceHeight)
        var out = [UInt8](repeating: 0, count: count)
        var line = [Int64](repeating: 0, count: sourceWidth)
        for row in 0..<height {
            for column in 0..<sourceWidth { line[column] = 0 }
            span(row, source: sourceHeight, target: height) { sourceRow, weight in
                let start = sourceRow * sourceWidth
                for column in 0..<sourceWidth { line[column] += weight * Int64(picture.pixels[start + column]) }
            }
            for column in 0..<width {
                var sum: Int64 = 0
                span(column, source: sourceWidth, target: width) { sourceColumn, weight in
                    sum += weight * line[sourceColumn]
                }
                out[row * width + column] = UInt8((sum + total / 2) / total)
            }
        }
        return PageBitmap(width: width, height: height, pixels: out)
    }

    /// The source pixels new pixel `index` covers, of `target` new pixels over `source` old ones, with
    /// the part of each it covers: in units where an old pixel is `target` wide and a new one `source`.
    private static func span(_ index: Int, source: Int, target: Int, _ body: (Int, Int64) -> Void) {
        let (oldSize, newSize) = (Int64(target), Int64(source))
        let (start, end) = (Int64(index) * newSize, Int64(index + 1) * newSize)
        var old = start / oldSize
        while old * oldSize < end {
            body(Int(old), min(end, (old + 1) * oldSize) - max(start, old * oldSize))
            old += 1
        }
    }
}

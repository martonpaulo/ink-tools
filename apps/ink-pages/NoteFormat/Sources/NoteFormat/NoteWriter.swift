// The Mac route of writing a note back (#263): edits that keep every byte they do not change.
// A measurement tool, not the editor's writer: the route the editor uses is decided by #263.
import CoreGraphics
import CoreText
import Foundation

/// A rectangle on the page, in page pixels from the top left.
public struct PageRect: Sendable, Hashable {
    public let x: Int, y: Int, width: Int, height: Int

    public init(x: Int, y: Int, width: Int, height: Int) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }
}

/// Writes edited copies of a note. Each call returns the whole new file; the input stays as is.
public enum NoteWriter {
    static let tailMarker = Array(Registry.NotefileWriterByteEdit.tailMarker.utf8)
    /// Footer keys that start with a page number of four digits, counted from 1: a title, a
    /// keyword or a link on that page (supernotelib's footer keys).
    /// shortcut: read from supernotelib's key names, not measured on a note with a title; the
    /// device round of #263 checks it, a note with each kind would make it a fixture
    /// (registry item notefile.writer-byte-edit).
    static let pageKeyPrefixes = Registry.NotefileWriterByteEdit.pageKeyPrefixes
    static let pageNumberDigits = 4

    /// Moves page `from` to the place `to`, both counted from 0. Every page block keeps its bytes;
    /// only the footer changes: the page addresses in the new order, and the page number of each
    /// title, keyword and link key.
    public static func movePage(_ file: NoteFile, from: Int, to: Int) throws -> [UInt8] {
        let count = file.pages.count
        guard (0..<count).contains(from) else { throw NoteFormatError.badPage(from) }
        guard (0..<count).contains(to) else { throw NoteFormatError.badPage(to) }
        var order = Array(0..<count)
        order.insert(order.remove(at: from), at: to)
        // The new place of each old page, counted from 1 as the footer counts.
        var newNumber: [Int: Int] = [:]
        for (place, old) in order.enumerated() { newNumber[old + 1] = place + 1 }
        let addresses = try pageAddresses(file)
        var pairs: [Metadata.Pair] = []
        var pageWritten = false
        for pair in file.footer.pairs {
            if pageNumber(of: pair.key) != nil {
                // Every page pair is written once, in the new order, where the first one stood.
                guard !pageWritten else { continue }
                pageWritten = true
                pairs += order.enumerated().map {
                    Metadata.Pair(key: "PAGE\($0.offset + 1)", value: String(addresses[$0.element]))
                }
            } else if let (prefix, number) = pageKeyNumber(pair.key), let moved = newNumber[number] {
                let rest = pair.key.dropFirst(prefix.count + pageNumberDigits)
                let key = prefix + String(format: "%04d", moved) + rest
                pairs.append(Metadata.Pair(key: key, value: pair.value))
            } else {
                pairs.append(pair)
            }
        }
        return try withFooter(file, prefix: Array(file.bytes[..<footerAddress(file)]), pairs: pairs)
    }

    /// Draws a PNG or JPEG into the main layer of page `index` (from 0) at `rect`, over what is
    /// there. The picture is only pixels: no picture element is written, as that record is not
    /// decoded. The old blocks stay in the file; the page points at new ones.
    public static func drawPicture(
        _ file: NoteFile, page index: Int, imageData: Data, in rect: PageRect
    ) throws -> [UInt8] {
        let picture = try PageBitmap(imageData: imageData).scaled(to: rect)
        return try replaceMainLayer(file, page: index) { pixels, width in
            for row in 0..<rect.height {
                for column in 0..<rect.width {
                    let (x, y) = (rect.x + column, rect.y + row)
                    guard x >= 0, y >= 0, x < width, y < pixels.count / width else { continue }
                    pixels[y * width + x] = picture.pixels[row * rect.width + column]
                }
            }
        }
    }

    /// Draws one line of black text into the main layer of page `index` (from 0) at `rect`, with
    /// the system font at `fontSize` pixels. No text box element is written.
    /// shortcut: one line, no wrap; wrap when the editor needs a text box wider than a line.
    public static func drawText(
        _ file: NoteFile, page index: Int, text: String, in rect: PageRect, fontSize: Double
    ) throws -> [UInt8] {
        let coverage = textCoverage(text, width: rect.width, height: rect.height, fontSize: fontSize)
        return try replaceMainLayer(file, page: index) { pixels, width in
            for row in 0..<rect.height {
                for column in 0..<rect.width where coverage[row * rect.width + column] >= halfCoverage {
                    let (x, y) = (rect.x + column, rect.y + row)
                    guard x >= 0, y >= 0, x < width, y < pixels.count / width else { continue }
                    pixels[y * width + x] = RattaRLE.Grey.black
                }
            }
        }
    }

    static let halfCoverage: UInt8 = 128
    /// A page's recognition status, and its value for a page with no recognition (#440).
    static let recognitionStatusKey = "RECOGNSTATUS"
    static let recognitionNone = "0"
    static let dirtyKey = "DIRTY"

    /// Adds `strokes` to page `index` (from 0) as real stroke records, which the tablet lassos and
    /// erases (#648), after the page's own records, and draws them into their layer with the same
    /// geometry the records hold, so the tablet's first paint and its redraw agree (device round
    /// 13 of #362). Every old block keeps its bytes; the page points at a new element block, layer
    /// and page block.
    /// shortcut: a portrait Manta page only, where the record's screen units were measured; a
    /// landscape page or another model is refused until a device round measures it.
    public static func addStrokes(_ file: NoteFile, page index: Int, strokes: [PenStroke]) throws -> [UInt8] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let page = file.pages[index]
        let (width, height) = file.pageSize
        guard (width, height) == StrokeRecord.mantaPage, !page.isHorizontal else {
            throw NoteFormatError.badStroke("only a portrait page of a Manta note takes a stroke")
        }
        guard let layer = strokes.first?.layer else { throw NoteFormatError.badStroke("no stroke to add") }
        for stroke in strokes {
            guard Registry.NotefileWriterByteEdit.penTones.contains(stroke.tone) else {
                throw NoteFormatError.badTone(stroke.tone)
            }
            guard stroke.layer == layer else { throw NoteFormatError.badStroke("the strokes are on two layers") }
            guard StrokeRecord.layers.contains(stroke.layer) else {
                throw NoteFormatError.badStroke("no layer \(stroke.layer)")
            }
            guard stroke.thickness > 0 else { throw NoteFormatError.badStroke("a stroke has no width") }
            guard !stroke.points.isEmpty else { throw NoteFormatError.badStroke("a stroke has no point") }
            guard stroke.points.allSatisfy({ (0..<width).contains(Int($0.x)) && (0..<height).contains(Int($0.y)) })
            else { throw NoteFormatError.badStroke("a point lies outside the page") }
        }
        guard let elementsAddress = page.metadata.address(ElementRecord.key) else {
            throw NoteFormatError.badStroke("page \(index + 1) has no \(ElementRecord.key)")
        }
        let old = elementsAddress == 0 ? word(0) : Array(try file.block(at: elementsAddress))
        let first = try ElementRecord.highestNumber(old, page: index) + 1
        let records = strokes.enumerated().flatMap { offset, stroke in
            lengthPrefixed(StrokeRecord.bytes(stroke, page: index + 1, number: first + offset))
        }
        let count = NoteFile.word(old, at: 0) + strokes.count
        let elements = word(count) + old[NoteFile.wordSize...] + records
        let key = layer == 0 ? NoteFile.mainLayer : "LAYER\(layer)"
        return try replaceLayer(
            file, page: index, key: key,
            edit: { pixels, width in
                for stroke in strokes { StrokeRecord.draw(stroke, into: &pixels, width: width) }
            },
            append: { out in
                let address = out.count
                out += lengthPrefixed(elements)
                return [(ElementRecord.key, String(address))]
            })
    }

    // MARK: - Blocks

    static func footerAddress(_ file: NoteFile) -> Int {
        NoteFile.word(file.bytes, at: file.bytes.count - NoteFile.wordSize)
    }

    /// The page block addresses, page 1 first, as the reader ordered them.
    static func pageAddresses(_ file: NoteFile) throws -> [Int] {
        let numbered = file.footer.pairs.compactMap { pair -> (Int, Int)? in
            guard let number = pageNumber(of: pair.key), let address = Int(pair.value) else { return nil }
            return (number, address)
        }
        return numbered.sorted { $0.0 < $1.0 }.map(\.1)
    }

    static func pageNumber(of key: String) -> Int? {
        key.hasPrefix("PAGE") ? Int(key.dropFirst(4)) : nil
    }

    static func pageKeyNumber(_ key: String) -> (String, Int)? {
        for prefix in pageKeyPrefixes where key.hasPrefix(prefix) {
            let digits = key.dropFirst(prefix.count).prefix(pageNumberDigits)
            if digits.count == pageNumberDigits, let number = Int(digits) { return (prefix, number) }
        }
        return nil
    }

    static func lengthPrefixed(_ content: [UInt8]) -> [UInt8] {
        (0..<NoteFile.wordSize).map { UInt8((content.count >> (8 * $0)) & 0xff) } + content
    }

    static func word(_ value: Int) -> [UInt8] {
        (0..<NoteFile.wordSize).map { UInt8((value >> (8 * $0)) & 0xff) }
    }

    static func text(_ pairs: [Metadata.Pair]) -> [UInt8] {
        Array(pairs.map { "<\($0.key):\($0.value)>" }.joined().utf8)
    }

    /// `prefix`, then the footer block, `tail` and the footer's address.
    static func withFooter(_ file: NoteFile, prefix: [UInt8], pairs: [Metadata.Pair]) throws -> [UInt8] {
        let address = prefix.count
        let out = prefix + lengthPrefixed(text(pairs)) + tailMarker + word(address)
        _ = try NoteFile(bytes: out)
        return out
    }

    /// The raw text of a metadata block with one `<KEY:old>` token's value replaced.
    static func replacing(_ key: String, with value: Int, inBlockAt address: Int, of file: NoteFile) throws -> [UInt8] {
        try replacing(key, with: String(value), in: Array(try file.block(at: address)), block: address)
    }

    /// `text`, the raw text of the metadata block at `block`, with one `<KEY:old>` token's value replaced.
    static func replacing(_ key: String, with value: String, in text: [UInt8], block: Int) throws -> [UInt8] {
        let raw = String(decoding: text, as: UTF8.self)
        let pattern = "<\(key):"
        guard let start = raw.range(of: pattern),
            let end = raw[start.upperBound...].firstIndex(of: ">")
        else { throw NoteFormatError.badFooter("block \(block) has no \(key)") }
        return Array((raw[..<start.upperBound] + value + raw[end...]).utf8)
    }

    /// Decodes page `index`'s main layer, lets `edit` change its pixels, and appends the new
    /// bitmap, the layer and page blocks that point at it, and a footer pointing at the new page.
    static func replaceMainLayer(
        _ file: NoteFile, page index: Int, edit: (inout [UInt8], Int) -> Void
    ) throws -> [UInt8] {
        try replaceLayer(file, page: index, key: NoteFile.mainLayer, edit: edit)
    }

    /// Decodes the layer `key` of page `index`, lets `edit` change its pixels, and appends the new
    /// bitmap and layer block, then what `append` adds (each a page key and its new value, a new
    /// block's address or a value of its own), the page block that points at all of them, what
    /// `addFooter` adds (the footer pairs of the blocks it appends) and a footer pointing at the
    /// new page that holds those pairs too.
    static func replaceLayer(
        _ file: NoteFile, page index: Int, key: String, edit: (inout [UInt8], Int) -> Void,
        append: (inout [UInt8]) throws -> [(String, String)] = { _ in [] },
        addFooter: (inout [UInt8]) throws -> [Metadata.Pair] = { _ in [] }
    ) throws -> [UInt8] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let page = file.pages[index]
        // A second MAINLAYER is the background (`NoteFile.page`), so the main layer is found by name.
        guard
            let layer = page.layers.first(where: {
                key == NoteFile.mainLayer ? $0.name == NoteFile.mainLayer : $0.key == key
            }),
            let layerAddress = page.metadata.address(layer.key)
        else {
            throw key == NoteFile.mainLayer
                ? NoteFormatError.unknownProtocol("a page without a main layer")
                : NoteFormatError.badStroke("page \(index + 1) has no \(key)")
        }
        let (portraitWidth, portraitHeight) = file.pageSize
        let (width, height) =
            page.isHorizontal
            ? (portraitHeight, portraitWidth) : (portraitWidth, portraitHeight)
        var pixels =
            layer.bitmapAddress == 0
            ? [UInt8](repeating: RattaRLE.Grey.transparent, count: width * height)
            : try file.layerPixels(layer, of: page, width: width, height: height)
        edit(&pixels, width)

        var out = Array(file.bytes[..<footerAddress(file)])
        let bitmapAddress = out.count
        out += lengthPrefixed(RattaRLE.encode(pixels, greyscale: file.storesGreyscale))
        let newLayerAddress = out.count
        out += lengthPrefixed(try replacing("LAYERBITMAP", with: bitmapAddress, inBlockAt: layerAddress, of: file))
        let changes = [(layer.key, String(newLayerAddress))] + (try append(&out))
        let pageAddress = try pageAddresses(file)[index]
        var pageText = Array(try file.block(at: pageAddress))
        for (pageKey, address) in changes {
            pageText = try replacing(pageKey, with: address, in: pageText, block: pageAddress)
        }
        // The page's ink changed, so the tablet's recognised words may no longer be on it: the page
        // is marked as not recognised, as a new page is, and its old words are no longer read (#440).
        // shortcut: only `RECOGNSTATUS` changes, on the assumption that the tablet recognises a page
        // of status 0 again on its next open; the device round of #440 checks it.
        if let status = page.metadata[recognitionStatusKey], status != recognitionNone {
            pageText = try replacing(recognitionStatusKey, with: recognitionNone, in: pageText, block: pageAddress)
        }
        let newPageAddress = out.count
        out += lengthPrefixed(pageText)
        let added = try addFooter(&out)
        // `DIRTY` counts the page saves appended since the tablet last compacted the note; the
        // tablet adds one per page it appends, and so does the Mac
        // (`docs/research/2026-11-note-format.md` › Per feature).
        let pairs = file.footer.pairs.map { pair in
            if pageNumber(of: pair.key) == index + 1 {
                return Metadata.Pair(key: pair.key, value: String(newPageAddress))
            }
            if pair.key == dirtyKey, let count = Int(pair.value) {
                return Metadata.Pair(key: pair.key, value: String(count + 1))
            }
            return pair
        }
        return try withFooter(file, prefix: out, pairs: added.reduce(pairs, inserting))
    }

    /// Where the tablet draws a text box's text in its box, in page pixels: Helvetica's widths
    /// (Arial's metrics) and these insets match the tablet's own drawing of `elements-tablet.note`'s
    /// two boxes to 2 pixels; a box drawn otherwise moves once the tablet draws it again (#649).
    /// shortcut: measured at font size 40 only; measure another size on the tablet before trusting it.
    public static let textInset = (left: 20.0, top: 13.0)
    /// The font the tablet draws a text box's text in, by its widths (#649).
    public static let textFont = "Helvetica"

    /// How much of each pixel `text` covers, 0 to 255, one line from the top left of a
    /// `width * height` box.
    static func textCoverage(_ text: String, width: Int, height: Int, fontSize: Double) -> [UInt8] {
        var coverage = [UInt8](repeating: 0, count: width * height)
        coverage.withUnsafeMutableBytes { buffer in
            guard
                let context = CGContext(
                    data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
                    bitmapInfo: CGImageAlphaInfo.none.rawValue)
            else { return }
            context.setFillColor(gray: 1, alpha: 1)
            let font = CTFontCreateWithName(textFont as CFString, fontSize, nil)
            let attributes = [kCTFontAttributeName: font as Any, kCTForegroundColorFromContextAttributeName: true]
            let line = CTLineCreateWithAttributedString(
                NSAttributedString(string: text, attributes: attributes as [NSAttributedString.Key: Any]))
            // CoreGraphics counts y from the bottom: the capitals' top sits `textInset.top` below the box's top.
            context.textPosition = CGPoint(
                x: textInset.left, y: Double(height) - textInset.top - CTFontGetCapHeight(font))
            CTLineDraw(line, context)
        }
        return coverage
    }
}

/// One pen stroke for `NoteWriter.addStrokes` (#648): its points in page pixels from the top left,
/// its tone (one of the tablet's four pen tones), its width in hundredths of a pixel as the record
/// stores it, its pen (the needle pen, 10, by default) and its layer (0 the main layer, 1 to 3).
public struct PenStroke: Sendable, Equatable {
    /// The needle pen's usual width, 4 pixels.
    public static let defaultThickness = Registry.NotefileWriterByteEdit.needlePenThickness

    public let tone: Int
    public let thickness: Int
    public let points: [CGPoint]
    public let pen: Int
    public let layer: Int

    public init(
        points: [CGPoint], tone: Int = 0, thickness: Int = PenStroke.defaultThickness, pen: Int = 10,
        layer: Int = 0
    ) {
        self.points = points
        self.tone = tone
        self.thickness = thickness
        self.pen = pen
        self.layer = layer
    }
}

/// The bytes of one stroke record, as the study note of #362 wrote them and the tablet opened,
/// drew and lassoed (device round 13): `docs/research/2026-11-note-format.md` › Element records.
/// `ElementRecord` reads the same layout.
enum StrokeRecord {
    static let mantaPage = (1920, 2560)
    static let nameLength = ElementRecord.nameLength
    static let kind = "others"
    /// A record's page size, after the outline (section 4 of the format notes).
    static let recordPage = [1920, 2560]
    /// The trail status words after the five arrays: drawn, the copy count, the element number,
    /// then fixed values.
    static let trailTail = [0, 0, 0, 0, 1, 1, 0, 0, 1, 1]
    static let ringEnd = [UInt8](repeating: 0xff, count: 16)
    static let groupFields = 9
    /// The main layer, then Layers 1 to 3.
    static let layers = 0...3
    /// A width is stored in hundredths of a pixel.
    static let pixelsPerWidth = Double(Registry.NotefileWriterByteEdit.widthUnitsPerPixel)
    /// The record's last fields after its data: a word of 3, an empty array, then 5 zero bytes.
    static let endWord = 3
    static let endPadding = 5

    static func bytes(_ stroke: PenStroke, page: Int, number: Int) -> [UInt8] {
        let values = Registry.NotefileWriterByteEdit.self
        let (screenWidth, screenHeight) = (values.screenUnits[0], values.screenUnits[1])
        let (pageWidth, pageHeight) = mantaPage
        let box = bounds(stroke)
        var out: [UInt8] = []
        func int(_ value: Int) { out += NoteWriter.word(value) }
        func name(_ text: String) {
            let utf8 = Array(text.utf8)
            out += utf8 + [UInt8](repeating: 0, count: nameLength - utf8.count)
        }
        // The head: 208 bytes.
        for value in [stroke.pen, stroke.tone, stroke.thickness] + values.strokeHead + [page, 0, 0] { int(value) }
        int(values.strokeRecordClass)
        int(stroke.layer)
        name(kind)
        for value in [box.left, box.top, 0, 0, box.right, box.bottom, values.strokeBoxWord, screenHeight, screenWidth] {
            int(value)
        }
        name(Registry.NotefileFormatVersions.strokeDocument)
        for value in [1, 0, 0, 0, 0] { int(value) }
        // The arrays: no disabled area, the points down from the top and in from the right in
        // screen units, a pressure per point, no angle, a draw flag per point, no smoothed point.
        let count = stroke.points.count
        int(0)
        int(count)
        for point in stroke.points {
            int(Int((point.y * CGFloat(screenHeight) / CGFloat(pageHeight)).rounded()))
            int(Int((CGFloat(screenWidth) - point.x * CGFloat(screenWidth) / CGFloat(pageWidth)).rounded()))
        }
        int(count)
        for _ in 0..<count { out += [UInt8(values.storedPressure & 0xff), UInt8(values.storedPressure >> 8)] }
        int(0)
        int(count)
        out += [UInt8](repeating: 1, count: count)
        int(0)
        int(0)
        // The trail status, then the control numbers and the group fields.
        int(0)
        int(0)
        int(number)
        for value in trailTail { int(value) }
        int(0)
        out += [UInt8](repeating: 0, count: groupFields + 1)
        // The outline, one ring, which the lasso selects by.
        let ring = outline(stroke)
        int(1)
        int(ring.count)
        for point in ring {
            out += word(Float(point.x)) + word(Float(point.y))
        }
        int(1)
        out += ringEnd
        int(-1)
        out += withUnsafeBytes(of: Double(1).bitPattern.littleEndian, Array.init)
        out.append(0)
        int(0)
        int(0)
        for value in recordPage + [0] { int(value) }
        out.append(0)
        // The data: `none`, one more `none`, then the record's end.
        for text in ["none", "none"] {
            int(text.utf8.count)
            out += Array(text.utf8)
        }
        int(0)
        int(endWord)
        int(0)
        out += [UInt8](repeating: 0, count: endPadding)
        return out
    }

    static func word(_ value: Float) -> [UInt8] {
        withUnsafeBytes(of: value.bitPattern.littleEndian, Array.init)
    }

    /// Half the stroke's width, rounded up, in page pixels.
    static func half(_ stroke: PenStroke) -> Int {
        Int((Double(stroke.thickness) / pixelsPerWidth / 2).rounded(.up))
    }

    /// The record's box: the points' box grown by half the width, in page pixels.
    static func bounds(_ stroke: PenStroke) -> (left: Int, top: Int, right: Int, bottom: Int) {
        let xs = stroke.points.map(\.x)
        let ys = stroke.points.map(\.y)
        let grow = half(stroke)
        return (
            Int(xs.min() ?? 0) - grow, Int(ys.min() ?? 0) - grow,
            Int(xs.max() ?? 0) + grow, Int(ys.max() ?? 0) + grow
        )
    }

    /// A closed ring around the polyline: one side forward, the other back, half the width out.
    static func outline(_ stroke: PenStroke) -> [CGPoint] {
        let radius = CGFloat(Double(stroke.thickness) / pixelsPerWidth / 2)
        let points = stroke.points
        var left: [CGPoint] = []
        var right: [CGPoint] = []
        for (index, point) in points.enumerated() {
            let before = points[max(index - 1, 0)]
            let after = points[min(index + 1, points.count - 1)]
            let (dx, dy) = (after.x - before.x, after.y - before.y)
            let length = max(hypot(dx, dy), 1)
            let (nx, ny) = (-dy / length * radius, dx / length * radius)
            left.append(CGPoint(x: point.x + nx, y: point.y + ny))
            right.append(CGPoint(x: point.x - nx, y: point.y - ny))
        }
        return left + right.reversed() + [left[0]]
    }

    /// Draws the stroke into a layer's grey pixels in its tone: the polyline at its width with round
    /// ends, no smoothing, so each pixel is the tone or left as it was.
    static func draw(_ stroke: PenStroke, into pixels: inout [UInt8], width: Int) {
        let height = pixels.count / width
        var coverage = [UInt8](repeating: 0, count: width * height)
        coverage.withUnsafeMutableBytes { buffer in
            guard
                let context = CGContext(
                    data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
                    bitmapInfo: CGImageAlphaInfo.none.rawValue)
            else { return }
            // Page rows count from the top; CoreGraphics counts from the bottom.
            context.translateBy(x: 0, y: CGFloat(height))
            context.scaleBy(x: 1, y: -1)
            context.setShouldAntialias(false)
            context.setStrokeColor(gray: 1, alpha: 1)
            context.setLineWidth(max(CGFloat(Double(stroke.thickness) / pixelsPerWidth), 1))
            context.setLineCap(.round)
            context.setLineJoin(.round)
            context.addLines(between: stroke.points.count == 1 ? stroke.points + stroke.points : stroke.points)
            context.strokePath()
        }
        let tone = UInt8(stroke.tone)
        for index in coverage.indices where coverage[index] >= NoteWriter.halfCoverage {
            pixels[index] = tone
        }
    }
}

extension ElementRecord {
    /// The highest element number the records of `block` (a count, then length-prefixed records)
    /// store, erased and lasso-deleted ones too, so a new record never takes a used number; 0 with
    /// none.
    static func highestNumber(_ block: [UInt8], page: Int) throws -> Int {
        let reader = Reader(bytes: block, page: page)
        var offset = word
        var highest = 0
        for number in 0..<(try reader.word(at: 0)) {
            let length = try reader.word(at: offset)
            guard length <= block.count - offset - word else {
                throw reader.failure("element \(number + 1) runs past the block")
            }
            let record = Reader(bytes: Array(block[offset..<(offset + word + length)]), page: page)
            let areas = try record.word(at: disabledAreas)
            let pointsAt = disabledAreas + word + areas * disabledAreaLength
            let points = try record.word(at: pointsAt)
            highest = max(highest, try record.trail(after: pointsAt + word + points * pointLength).number)
            offset += word + length
        }
        return highest
    }
}

extension PageBitmap {
    /// This picture drawn into `rect`'s size, on white, as grey bytes.
    func scaled(to rect: PageRect) throws -> PageBitmap {
        guard let image = cgImage() else { throw NoteFormatError.badPicture("the inserted picture") }
        var pixels = [UInt8](repeating: RattaRLE.Grey.white, count: rect.width * rect.height)
        pixels.withUnsafeMutableBytes { buffer in
            let context = CGContext(
                data: buffer.baseAddress, width: rect.width, height: rect.height, bitsPerComponent: 8,
                bytesPerRow: rect.width, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue)
            context?.interpolationQuality = .high
            context?.draw(image, in: CGRect(x: 0, y: 0, width: rect.width, height: rect.height))
        }
        return PageBitmap(width: rect.width, height: rect.height, pixels: pixels)
    }
}

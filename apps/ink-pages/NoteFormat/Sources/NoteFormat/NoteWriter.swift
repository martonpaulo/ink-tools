// The Mac route of writing a note back (#263): edits that keep every byte they do not change.
// A measurement tool, not the editor's writer: the route the editor uses is decided by #263.
import PortableFoundation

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
        let coverage = try PageDrawing.textCoverage(text, width: rect.width, height: rect.height, fontSize: fontSize)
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
    /// The result is read back before it counts (`readBack`).
    /// shortcut: a Manta page, portrait or landscape of `measuredLandscape`, where the record's frame was
    /// measured; a page of 1270 or of another model is refused until a note that holds one measures it (#923).
    public static func addStrokes(_ file: NoteFile, page index: Int, strokes: [PenStroke]) throws -> [UInt8] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let page = file.pages[index]
        if let reason = unmeasured(.stroke, on: file, page: index) { throw NoteFormatError.badStroke(reason) }
        let (width, height) = drawnSize(file, page: index)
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
        let recordFrame = frame(file, page: index)
        let records = strokes.enumerated().flatMap { offset, stroke in
            lengthPrefixed(StrokeRecord.bytes(stroke, page: index + 1, number: first + offset, frame: recordFrame))
        }
        let count = NoteFile.word(old, at: 0) + strokes.count
        let elements = word(count) + old[NoteFile.wordSize...] + records
        let key = layer == 0 ? NoteFile.mainLayer : "LAYER\(layer)"
        let written = try replaceLayer(
            file, page: index, key: key,
            edit: { pixels, width in
                for stroke in strokes { try StrokeRecord.draw(stroke, into: &pixels, width: width) }
            },
            append: { out in
                let address = out.count
                out += lengthPrefixed(elements)
                return [(ElementRecord.key, String(address))]
            })
        return try readBack(
            written, from: file, page: index, named: [], added: strokes, refuse: NoteFormatError.badStroke)
    }

    // MARK: - Blocks

    static func footerAddress(_ file: NoteFile) -> Int {
        NoteFile.word(file.bytes, at: file.bytes.count - NoteFile.wordSize)
    }

    /// The page block addresses, page 1 first, as the reader ordered them.
    static func pageAddresses(_ file: NoteFile) throws -> [Int] {
        try NoteFile.pageAddresses(file.footer)
    }

    /// `pair`, the footer's `DIRTY`, with `saves` more page saves. The tablet counts with it, so a
    /// count no tablet reaches fails the edit before anything is written (#895).
    static func dirty(_ pair: Metadata.Pair, adding saves: Int) throws -> Metadata.Pair {
        guard let count = Metadata.address(text: pair.value) else { return pair }
        let (sum, overflow) = count.addingReportingOverflow(saves)
        guard !overflow else { throw NoteFormatError.badFooter("its count of page saves is \(count)") }
        return Metadata.Pair(key: pair.key, value: String(sum))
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
        _ file: NoteFile, page index: Int, edit: (inout [UInt8], Int) throws -> Void
    ) throws -> [UInt8] {
        try replaceLayer(file, page: index, key: NoteFile.mainLayer, edit: edit)
    }

    /// Decodes the layer `key` of page `index`, lets `edit` change its pixels, and appends the new
    /// bitmap and layer block, then what `append` adds (each a page key and its new value, a new
    /// block's address or a value of its own), the page block that points at all of them, what
    /// `addFooter` adds (the footer pairs of the blocks it appends) and a footer pointing at the
    /// new page that holds those pairs too. Inside a picture's or a text box's box, the old ones and
    /// `newPictures`, the layer is read and written with the picture codes, so every grey there
    /// stays as it was (#912).
    static func replaceLayer(
        _ file: NoteFile, page index: Int, key: String, newPictures: [CGRect] = [],
        edit: (inout [UInt8], Int) throws -> Void,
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
        // The background takes the ink table everywhere (`NoteFile.render`).
        let pictures = layer.name == NoteFile.backgroundLayer ? [] : file.pictureBoxes(page: index)
        var pixels =
            layer.bitmapAddress == 0
            ? [UInt8](repeating: RattaRLE.Grey.transparent, count: width * height)
            : try file.layerPixels(layer, of: page, width: width, height: height, pictures: pictures)
        try edit(&pixels, width)

        var out = Array(file.bytes[..<footerAddress(file)])
        let bitmapAddress = out.count
        out += lengthPrefixed(
            RattaRLE.encode(
                pixels, greyscale: file.storesGreyscale, width: width,
                pictures: pictures + (file.storesGreyscale ? newPictures : [])))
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
        let pairs = try file.footer.pairs.map { pair in
            if pageNumber(of: pair.key) == index + 1 {
                return Metadata.Pair(key: pair.key, value: String(newPageAddress))
            }
            return pair.key == dirtyKey ? try dirty(pair, adding: 1) : pair
        }
        return try withFooter(file, prefix: out, pairs: added.reduce(pairs, inserting))
    }

    /// Where the tablet draws a text box's text in its box, in page pixels: Helvetica's widths
    /// (Arial's metrics) and these insets match the tablet's own drawing of `elements-tablet.note`'s
    /// two boxes to 2 pixels; a box drawn otherwise moves once the tablet draws it again (#649).
    /// shortcut: measured at font size 40 only; measure another size on the tablet before trusting it.
    /// Apple's drawing only: the portable drawing places Roboto, the tablet's own font, by the rule measured at
    /// 40 and 84 px (`PortableText`, #976).
    public static let textInset = (left: 20.0, top: 13.0)
    /// The font the tablet draws a text box's text in, by its widths (#649).
    public static let textFont = "Helvetica"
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
    /// The page a record is written for, width first: its size in page pixels, which the record stores after
    /// its outline (section 4 of the format notes), and in screen units, which its points are in.
    struct Frame {
        let page: (width: Int, height: Int)
        let screen: (width: Int, height: Int)

        /// A portrait Manta page.
        static let manta = Frame(
            page: mantaPage,
            screen: (Registry.NotefileWriterByteEdit.screenUnits[0], Registry.NotefileWriterByteEdit.screenUnits[1]))

        /// The same page turned, as a landscape page of `ORIENTATION` 1090 stores it: both sizes swap (measured on
        /// `landscape-tablet.note` and the public sample `layout-n5-20230015-horizontal-1090.note`, #923).
        var turned: Frame { Frame(page: (page.height, page.width), screen: (screen.height, screen.width)) }
    }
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

    /// The record of `stroke`, or with `tool` the record of the tablet's eraser drawn along
    /// `stroke`'s points: the layout of the Manta's own on firmware 3.32.46 (#911, the head words
    /// and the ending measured on the public sample `erase-n5-20260016-all-mechanisms.note`, the
    /// rest on the owner's reference notes), with the tablet's head words, the box of its outline
    /// and the box's centre, an angle per point, the numbers of the elements it acted on, its
    /// outline and the tablet's ending.
    /// `frame` is the page the record is written for (#923): a portrait Manta page by default.
    static func bytes(
        _ stroke: PenStroke, page: Int, number: Int, tool: ToolMark? = nil, frame: Frame = .manta
    ) -> [UInt8] {
        let values = Registry.NotefileWriterByteEdit.self
        let (screenWidth, screenHeight) = frame.screen
        let (pageWidth, pageHeight) = frame.page
        let box = tool.map { ringBox($0.outline) } ?? bounds(stroke)
        var out: [UInt8] = []
        func int(_ value: Int) { out += NoteWriter.word(value) }
        func name(_ text: String) {
            let utf8 = Array(text.utf8)
            out += utf8 + [UInt8](repeating: 0, count: nameLength - utf8.count)
        }
        // The head: 208 bytes.
        let head = tool == nil ? values.strokeHead : values.toolHead
        for value in [stroke.pen, stroke.tone, stroke.thickness] + head + [page, 0, 0] { int(value) }
        int(tool?.role ?? values.strokeRecordClass)
        int(stroke.layer)
        name(kind)
        // The tablet stores the box's centre between its corners; the file API stores zeros.
        let centre = tool == nil ? [0, 0] : [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
        for value in [box.left, box.top] + centre + [
            box.right, box.bottom, values.strokeBoxWord, screenHeight, screenWidth,
        ] {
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
        // The tablet stores an angle per point; the file API none.
        int(tool == nil ? 0 : count)
        if tool != nil { out += [UInt8](repeating: 0, count: count * NoteFile.wordSize) }
        int(count)
        out += [UInt8](repeating: 1, count: count)
        int(0)
        int(0)
        // The trail status, the operation, the element number, then the control numbers, the
        // numbers of the elements a tool acted on and the group fields, whose last byte a tool sets.
        int(0)
        int(tool?.operation ?? 0)
        int(number)
        for value in trailTail { int(value) }
        let names = tool?.names ?? []
        int(names.count)
        for name in names { int(name) }
        out += [UInt8](repeating: 0, count: groupFields + 1)
        if let tool {
            // The eraser's outline: its rings, then the links between them.
            out += rings(tool.outline)
        } else {
            // The outline, one ring, which the lasso selects by.
            let ring = outline(stroke)
            int(1)
            int(ring.count)
            for point in ring {
                out += word(Float(point.x)) + word(Float(point.y))
            }
            int(1)
            out += ringEnd
        }
        int(-1)
        out += withUnsafeBytes(of: Double(1).bitPattern.littleEndian, Array.init)
        out.append(0)
        int(0)
        int(0)
        for value in [pageWidth, pageHeight, 0] { int(value) }
        out.append(0)
        // The data: `none`, one more `none`, then the record's end.
        for text in ["none", "none"] {
            int(text.utf8.count)
            out += Array(text.utf8)
        }
        if tool != nil {
            for value in values.toolRecordEnd { int(value) }
            return out + [UInt8](repeating: 0, count: values.eraserEndPadding)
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

    /// `rings` as a record stores them after the ten bytes: their count, each one's point count and
    /// float points, then the count again and four links per ring, as the tablet writes a traced
    /// outline: the next and the previous ring at its level, its first hole and its parent, or -1.
    /// The first ring is the outline, every other one a hole in it (measured with one and two
    /// holes, #911).
    static func rings(_ rings: [[CGPoint]]) -> [UInt8] {
        var out = NoteWriter.word(rings.count)
        for ring in rings {
            out += NoteWriter.word(ring.count)
            for point in ring { out += word(Float(point.x)) + word(Float(point.y)) }
        }
        out += NoteWriter.word(rings.count)
        let holes = rings.count - 1
        for index in rings.indices {
            let links =
                index == 0
                ? [-1, -1, holes > 0 ? 1 : -1, -1]
                : [index < holes ? index + 1 : -1, index > 1 ? index - 1 : -1, -1, 0]
            for link in links { out += NoteWriter.word(link) }
        }
        return out
    }

    /// The box of `rings` in page pixels, as a record stores it: each edge's pixel.
    static func ringBox(_ rings: [[CGPoint]]) -> (left: Int, top: Int, right: Int, bottom: Int) {
        let points = rings.joined()
        let xs = points.map(\.x)
        let ys = points.map(\.y)
        return (
            Int((xs.min() ?? 0).rounded(.down)), Int((ys.min() ?? 0).rounded(.down)),
            Int((xs.max() ?? 0).rounded(.down)), Int((ys.max() ?? 0).rounded(.down))
        )
    }

    /// How wide the stroke is drawn, in page pixels: its own width, at least one pixel.
    static func drawnWidth(_ stroke: PenStroke) -> Double {
        max(Double(stroke.thickness) / pixelsPerWidth, 1)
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
    static func draw(_ stroke: PenStroke, into pixels: inout [UInt8], width: Int) throws {
        let coverage = try PageDrawing.strokeCoverage(stroke, width: width, height: pixels.count / width)
        let tone = UInt8(stroke.tone)
        for index in coverage.indices where coverage[index] >= NoteWriter.halfCoverage {
            pixels[index] = tone
        }
    }
}

extension ElementRecord {
    /// Each record of `block` (a count, then length-prefixed records), erased, lasso-deleted and
    /// the tools' own too: its bytes' place in the block, its stored element number and the place
    /// in the block of its trail status.
    static func trails(_ block: [UInt8], page: Int) throws -> [(range: Range<Int>, number: Int, statusAt: Int)] {
        let reader = Reader(bytes: block, page: page)
        var offset = word
        return try (0..<(try reader.word(at: 0))).map { number in
            let length = try reader.word(at: offset)
            guard length <= block.count - offset - word else {
                throw reader.failure("element \(number + 1) runs past the block")
            }
            let range = offset..<(offset + word + length)
            let record = Reader(bytes: Array(block[range]), page: page)
            let pointsAt = try record.pointsStart(number: number)
            let points = try record.word(at: pointsAt)
            let trail = try record.trail(after: pointsAt + word + points * pointLength)
            offset = range.upperBound
            return (range, trail.number, range.lowerBound + trail.at)
        }
    }

    /// The highest element number the records of `block` store, erased and lasso-deleted ones too,
    /// so a new record never takes a used number; 0 with none.
    static func highestNumber(_ block: [UInt8], page: Int) throws -> Int {
        try trails(block, page: page).map(\.number).max() ?? 0
    }
}

// MARK: - Where each write is measured (#923)

extension NoteWriter {
    /// What a write stores on a page: a new stroke; a new text box, picture, Heading or keyword; whole strokes
    /// taken out; a partial erase; a move; a new page, added or a copy (#922).
    enum Write {
        case stroke, area, removal, cut, move, page
    }

    /// The one landscape turn whose records are measured: `ORIENTATION` 1090, on `landscape-tablet.note` and the
    /// public sample `layout-n5-20230015-horizontal-1090.note`. No note here holds an element on a page of 1270.
    static let measuredLandscape = "1090"

    /// Why the writer does not make `write` on page `index` of `file`, naming what is missing; nil when it does.
    /// A portrait Manta page takes every write. A Manta page of `measuredLandscape` takes a stroke, whose record
    /// stores the page turned (`StrokeRecord.Frame.turned`), and whole strokes taken out, which store no place.
    /// A note of another model, the Nomad first, takes only whole strokes taken out, and only as a copy
    /// (`writesOnlyACopy`).
    static func unmeasured(_ write: Write, on file: NoteFile, page index: Int) -> String? {
        let page = file.pages[index]
        let manta = file.pageSize == StrokeRecord.mantaPage
        if page.isHorizontal {
            let turn = page.metadata["ORIENTATION"] ?? ""
            guard turn == measuredLandscape else {
                return "a landscape page of ORIENTATION \(turn) is not measured: no note here holds an element on one"
            }
            guard manta else { return "a landscape page of a note of another model than the Manta is not measured" }
            switch write {
            case .stroke, .removal: return nil
            case .area:
                return
                    "a text box, a picture, a Heading or a keyword on a landscape page is not measured: no note here holds one"
            case .cut:
                return
                    "a partial erase on a landscape page is not measured: no note here holds the eraser's record on one"
            case .move: return "a move on a landscape page is not measured: no note here holds a text box on one"
            case .page:
                return "a new page like a landscape page is not measured: no note here holds one the computer added"
            }
        }
        guard manta || write == .removal else {
            return
                "a note of another model than the Manta is measured only for a whole erase or a lasso Delete, in a copy"
        }
        return nil
    }

    /// The frame of a new record of page `index`: the Manta's, turned on a landscape page.
    static func frame(_ file: NoteFile, page index: Int) -> StrokeRecord.Frame {
        file.pages[index].isHorizontal ? StrokeRecord.Frame.manta.turned : .manta
    }

    /// The size page `index` is drawn at: a landscape page is wide.
    static func drawnSize(_ file: NoteFile, page index: Int) -> (width: Int, height: Int) {
        let (width, height) = file.pageSize
        return file.pages[index].isHorizontal ? (height, width) : (width, height)
    }

    /// Whether the writer's result for `file` may go only to a copy, never over the note: a note of any model
    /// but the Manta, the one tablet the writer is measured on. The owner decided on 2026-12-15 that an edit of
    /// a Nomad note goes to a copy until an owner of a Nomad confirms the result (#923).
    public static func writesOnlyACopy(_ file: NoteFile) -> Bool {
        file.pageSize != StrokeRecord.mantaPage
    }

    /// How far a new stroke's point may read back from where it was written: half a pixel, more than the
    /// rounding to screen units, 8.45 to a pixel.
    static let readBackReach: CGFloat = 0.5

    /// `written`, once it is read back (#923): every element of page `index` that `file` holds and the write did
    /// not name, by `PageElement.record`, is in it at the same place and in the same direction
    /// (`NoteCheck.misplaced`), each one `removed` is gone, and the elements it adds are `added`'s strokes, in
    /// order, along their points. With `added` nil, the new elements are not compared: the pieces of a partial
    /// erase. A write that fails is refused with `refuse`, so it never counts.
    static func readBack(
        _ written: [UInt8], from file: NoteFile, page index: Int, named: Set<Int>, removed: Set<Int> = [],
        added: [PenStroke]? = [], refuse: (String) -> NoteFormatError
    ) throws -> [UInt8] {
        let after = try NoteFile(bytes: written)
        let address = file.pages[index].metadata.address(ElementRecord.key) ?? 0
        let highest =
            address == 0 ? 0 : try ElementRecord.highestNumber(Array(try file.block(at: address)), page: index)
        let elements = try after.elements(page: index)
        // A new record takes a number past every one the page stored, so its `record` is `highest` or more.
        let fresh = elements.filter { $0.record >= highest && !named.contains($0.record) }
        if let number = try NoteCheck.misplaced(file, after, page: index, except: named.union(fresh.map(\.record))) {
            throw refuse("element \(number) did not read back where it was")
        }
        if let gone = elements.first(where: { removed.contains($0.record) }) {
            throw refuse("element \(gone.record + 1) is still on the page")
        }
        if let added {
            let readsBack =
                fresh.count == added.count
                && zip(fresh, added).allSatisfy { element, stroke in
                    element.points.count == stroke.points.count
                        && zip(element.points, stroke.points).allSatisfy {
                            abs($0.x - $1.x) <= readBackReach && abs($0.y - $1.y) <= readBackReach
                        }
                }
            guard readsBack else { throw refuse("a new stroke did not read back along its points") }
        }
        return written
    }
}

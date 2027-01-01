// A page turned between portrait and landscape (#341, route B): the page keeps its `PAGEID` and every element in
// its place, in page pixels from the top left, as Goodnotes keeps a page's content when its size changes; only the
// page's frame turns. Measured on the Manta's own notes (`docs/supernote.md` › Note file format):
// - a portrait page is of `ORIENTATION` 1000, a landscape one of 1090 (`landscape-tablet.note`, the public sample
//   `layout-n5-20230015-horizontal-1090.note`); its layers store the page as it is drawn, wide;
// - a stroke's record on a page of 1090 differs from one on a portrait page only in its screen size at bytes 132
//   and 136, its page size in section 4 and its box and points (#923); a point is stored in from the right edge, so
//   the same place is that many screen units further in on a wider page;
// - the white template of a landscape page, `style_h_white_a5x2`, stores the same 600-byte background block as the
//   portrait `style_white_a5x2` (`landscape-tablet.note`, `blank.note`).
import PortableFoundation

/// Why a page cannot be turned (#341); the writer refuses before it writes anything.
public enum PageTurnRefusal: String, Sendable, Equatable, CaseIterable {
    /// A note of another model than the Manta, or a page of an orientation no note here measures (1270).
    case unmeasured
    /// A template other than white: no other landscape template's background is measured.
    case template
    /// A Heading, a keyword, a link, a text box or a layer part on the page: none is measured on a turned page.
    case pageParts
    /// A record other than a pen stroke: a picture, a text box, a shape, or an eraser's or the lasso's own.
    case elements
    /// Ink that would leave the page: `turnHides` names the elements.
    case hidesContent
}

extension NoteWriter {
    /// The orientations a Manta page turns between, portrait first (#341).
    static let portraitOrientation = "1000"
    /// The white template's name on a portrait page and on a landscape one, whose background block is the same.
    static let turnedStyles = (portrait: "style_white_a5x2", landscape: "style_h_white_a5x2")
    /// The page block keys a turn writes anew, beside the layers it turns.
    static let turnKeys: Set = ["ORIENTATION", "PAGESTYLE", ElementRecord.key, recognitionStatusKey]

    /// Why page `index` (from 0) of `file` cannot be turned; nil when it can.
    /// shortcut: a white Manta page of pen strokes only, the one kind whose record is measured on both turns; a text
    /// box, a picture, a shape, a Heading, a keyword or a link on a landscape page waits for a note that holds one.
    public static func turnRefusal(_ file: NoteFile, page index: Int) throws -> PageTurnRefusal? {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let page = file.pages[index]
        let orientation = page.metadata["ORIENTATION"]
        guard file.pageSize == StrokeRecord.mantaPage,
            orientation == portraitOrientation || orientation == measuredLandscape
        else { return .unmeasured }
        guard page.style == (page.isHorizontal ? turnedStyles.landscape : turnedStyles.portrait),
            page.metadata["PAGESTYLEMD5"] == "0", try isWhiteBackground(file, page: index)
        else { return .template }
        if try hasPageParts(file, page: index) { return .pageParts }
        guard let address = page.metadata.address(ElementRecord.key) else { return .pageParts }
        if address != 0 {
            let block = Array(try file.block(at: address))
            guard (try? turnedRecords(block, page: index, from: frame(file, page: index))) != nil else {
                return .elements
            }
        }
        return try turnHides(file, page: index).isEmpty ? nil : .hidesContent
    }

    /// The elements of page `index`, by their numbers from 1 as `PageElement.record` + 1, that are on the page now
    /// and would leave it once it is turned. An element already off the page is not the turn's doing.
    public static func turnHides(_ file: NoteFile, page index: Int) throws -> [Int] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let (width, height) = drawnSize(file, page: index)
        func fits(_ box: CGRect, _ width: Int, _ height: Int) -> Bool {
            box.minX >= 0 && box.minY >= 0 && box.maxX <= CGFloat(width) && box.maxY <= CGFloat(height)
        }
        return try file.elements(page: index).filter {
            fits($0.bounds, width, height) && !fits($0.bounds, height, width)
        }.map { $0.record + 1 }
    }

    /// `file` with page `index` (from 0) turned: portrait to landscape or back. The page keeps its `PAGEID`, its
    /// template's background block, its elements' numbers and their places in page pixels; its layers are stored at
    /// the turned size, each stroke record in the turned frame (`StrokeRecord.Frame.turned`). Every other block keeps
    /// its bytes, and the result is read back before it counts: every other page as it was (`NoteCheck.proved`),
    /// every element of the page where it was (`NoteCheck.misplaced`), and every layer's ink. Refuses with
    /// `turnRefused` what `turnRefusal` names. Turning the page again gives back the page as it was drawn.
    /// shortcut: the page is not yet opened on the tablet after a turn, nor written with the pen there; the device
    /// check of #341 tells whether the tablet takes it, its Headings and its links. A stroke's angle per point is
    /// kept as it is, as no note holds the same stroke on both turns.
    public static func turnPage(_ file: NoteFile, page index: Int) throws -> [UInt8] {
        if let refusal = try turnRefusal(file, page: index) { throw NoteFormatError.turnRefused(refusal) }
        try NoteCheck.requireKept(file)
        let page = file.pages[index]
        let (width, height) = drawnSize(file, page: index)
        let newWidth = height
        let pageAddress = try pageAddresses(file)[index]
        var out = Array(file.bytes[..<footerAddress(file)])
        var pageText = Array(try file.block(at: pageAddress))
        var turnedLayers: [String: [UInt8]] = [:]
        for key in NoteFile.layerKeys where key != NoteFile.backgroundLayer {
            guard let layer = page.layers.first(where: { $0.key == key }), layer.bitmapAddress != 0,
                let layerAddress = page.metadata.address(key)
            else { continue }
            let pixels = try file.layerPixels(layer, of: page, width: width, height: height)
            let turned = try turnedPixels(pixels, width: width, height: height, page: index)
            let bitmap = out.count
            out += lengthPrefixed(RattaRLE.encode(turned, greyscale: file.storesGreyscale, width: newWidth))
            let newLayer = out.count
            out += lengthPrefixed(try replacing("LAYERBITMAP", with: bitmap, inBlockAt: layerAddress, of: file))
            pageText = try replacing(key, with: String(newLayer), in: pageText, block: pageAddress)
            turnedLayers[key] = turned
        }
        if let address = page.metadata.address(ElementRecord.key), address != 0 {
            let records = try turnedRecords(
                Array(try file.block(at: address)), page: index, from: frame(file, page: index))
            let elements = out.count
            out += lengthPrefixed(records)
            pageText = try replacing(ElementRecord.key, with: String(elements), in: pageText, block: pageAddress)
        }
        let style = page.isHorizontal ? turnedStyles.portrait : turnedStyles.landscape
        let orientation = page.isHorizontal ? portraitOrientation : measuredLandscape
        pageText = try replacing("ORIENTATION", with: orientation, in: pageText, block: pageAddress)
        pageText = try replacing("PAGESTYLE", with: style, in: pageText, block: pageAddress)
        // The tablet's recognized words were placed on the page before the turn (#440), as after every write.
        if let status = page.metadata[recognitionStatusKey], status != recognitionNone {
            pageText = try replacing(recognitionStatusKey, with: recognitionNone, in: pageText, block: pageAddress)
        }
        let newPage = out.count
        out += lengthPrefixed(pageText)
        var pairs = try file.footer.pairs.map { pair in
            if pageNumber(of: pair.key) == index + 1 { return Metadata.Pair(key: pair.key, value: String(newPage)) }
            return pair.key == dirtyKey ? try dirty(pair, adding: 1) : pair
        }
        // The turned template's background is the page's own block; the footer names it once.
        // shortcut: the footer keeps the other template's key too, as `changeStyle` keeps it; whether the tablet
        // drops an unused one is not measured.
        let styleKey = "STYLE_" + style
        if file.footer.address(styleKey) == nil, let background = page.layers.first(where: isBackground) {
            let pair = Metadata.Pair(key: styleKey, value: String(background.bitmapAddress))
            let place = pairs.firstIndex { $0.key.hasPrefix("STYLE_") && $0.key > styleKey } ?? pairs.count
            pairs.insert(pair, at: place)
        }
        var order: [Int?] = Array(file.pages.indices)
        order[index] = nil
        let written = try NoteCheck.proved(try withFooter(file, prefix: out, pairs: pairs), from: file, order: order)
        try proveTurn(written, from: file, page: index, layers: turnedLayers, style: style, orientation: orientation)
        return written
    }

    /// Whether page `index`'s background is the white template's one block, drawn the same on either turn.
    static func isWhiteBackground(_ file: NoteFile, page index: Int) throws -> Bool {
        let page = file.pages[index]
        guard let background = page.layers.first(where: isBackground), background.bitmapAddress != 0,
            background.encoding == NoteFile.rleEncoding
        else { return false }
        let (width, height) = drawnSize(file, page: index)
        let pixels = try file.layerPixels(background, of: page, width: width, height: height)
        return pixels.allSatisfy { $0 == pixels.first }
    }

    static func isBackground(_ layer: Layer) -> Bool { layer.key == NoteFile.backgroundLayer }

    /// Whether page `index` holds a part whose place on a turned page no note measures: a Heading, a keyword or a
    /// link in the footer, links from other notes, a text box, or a layer's path, vector or recognition block.
    static func hasPageParts(_ file: NoteFile, page index: Int) throws -> Bool {
        let page = file.pages[index].metadata
        if file.footer.pairs.contains(where: { pageKeyNumber($0.key)?.1 == index + 1 }) { return true }
        if let links = page.address(externalLinksKey), links != 0 { return true }
        if let boxes = page["PAGETEXTBOX"], boxes != "0" { return true }
        if let areas = page["DISABLE"], areas != "none" { return true }
        for key in NoteFile.layerKeys {
            guard let address = page.address(key), address != 0 else { continue }
            let layer = try NoteFile.metadata(file.bytes, at: address)
            for part in ["LAYERPATH", "LAYERVECTORGRAPH", "LAYERRECOGN"] {
                if let value = layer.address(part), value != 0 { return true }
            }
        }
        return false
    }

    /// `pixels`, a layer of `width` by `height`, at the turned size: each pixel keeps its place from the top left,
    /// and the part the turned page does not reach must be empty.
    static func turnedPixels(_ pixels: [UInt8], width: Int, height: Int, page index: Int) throws -> [UInt8] {
        let (newWidth, newHeight) = (height, width)
        var turned = [UInt8](repeating: RattaRLE.Grey.transparent, count: newWidth * newHeight)
        for row in 0..<height {
            for column in 0..<width {
                let pixel = pixels[row * width + column]
                guard column < newWidth, row < newHeight else {
                    guard pixel == RattaRLE.Grey.transparent else {
                        throw NoteFormatError.turnRefused(.hidesContent)
                    }
                    continue
                }
                turned[row * newWidth + column] = pixel
            }
        }
        return turned
    }

    /// `block`, a page's element records, with each record in the frame turned from `old`: its screen size and its
    /// page size swapped and each point the same distance further in from the wider right edge. Throws for a record
    /// that is no pen stroke or is not in `old`'s frame.
    static func turnedRecords(_ block: [UInt8], page index: Int, from old: StrokeRecord.Frame) throws -> [UInt8] {
        let new = old.turned
        let values = Registry.NotefileFormatVersions.self
        let shift = new.screen.width - old.screen.width
        var out = block
        for trail in try ElementRecord.trails(block, page: index) {
            let record = Array(block[trail.range])
            let reader = ElementRecord.Reader(bytes: record, page: index)
            let layout = try RecordLayout(record, page: index)
            let start = trail.range.lowerBound
            func set(_ at: Int, _ value: Int) {
                let bytes = withUnsafeBytes(of: Int32(value).littleEndian, Array.init)
                out.replaceSubrange((start + at)..<(start + at + NoteFile.wordSize), with: bytes)
            }
            guard try reader.word(at: ElementRecord.colour) != values.eraserColour,
                try reader.place(at: ElementRecord.role) == Registry.NotefileWriterByteEdit.strokeRecordClass,
                try reader.word(at: ElementRecord.pen) != values.lassoPen,
                try reader.name(at: ElementRecord.kindName) == StrokeRecord.kind,
                try reader.name(at: ElementRecord.documentKind) == values.strokeDocument,
                try reader.word(at: ElementRecord.physicalHeight) == old.screen.height,
                try reader.word(at: ElementRecord.physicalWidth) == old.screen.width,
                try reader.word(at: layout.tail) == old.page.width,
                try reader.word(at: layout.tail + NoteFile.wordSize) == old.page.height
            else { throw NoteFormatError.turnRefused(.elements) }
            set(ElementRecord.physicalHeight, new.screen.height)
            set(ElementRecord.physicalWidth, new.screen.width)
            set(layout.tail, new.page.width)
            set(layout.tail + NoteFile.wordSize, new.page.height)
            for point in 0..<(try reader.word(at: layout.points)) {
                let inFromRight =
                    layout.points + NoteFile.wordSize + point * ElementRecord.pointLength + NoteFile.wordSize
                set(inFromRight, try reader.place(at: inFromRight) + shift)
            }
        }
        return out
    }

    /// Throws unless the turned page of `written` holds page `index` of `file` turned: its metadata but the keys a
    /// turn writes, with `style` and `orientation`; each element where it was, in page pixels; each layer's pixels.
    static func proveTurn(
        _ written: [UInt8], from file: NoteFile, page index: Int, layers: [String: [UInt8]], style: String,
        orientation: String
    ) throws {
        let after = try NoteFile(bytes: written)
        let (old, new) = (file.pages[index], after.pages[index])
        func failure(_ reason: String) -> NoteFormatError { .badChange(page: index, reason: reason) }
        let rewritten = turnKeys.union(layers.keys)
        guard
            new.metadata.pairs.filter({ !rewritten.contains($0.key) })
                == old.metadata.pairs.filter({ !rewritten.contains($0.key) }),
            new.style == style, new.metadata["ORIENTATION"] == orientation
        else { throw failure("the turned page did not keep its metadata") }
        if let number = try NoteCheck.misplaced(file, after, page: index, except: []) {
            throw failure("element \(number) did not read back where it was")
        }
        let (width, height) = drawnSize(after, page: index)
        for (key, pixels) in layers {
            guard let layer = new.layers.first(where: { $0.key == key }),
                try after.layerPixels(layer, of: new, width: width, height: height) == pixels
            else { throw failure("the ink of \(key) did not read back") }
        }
    }
}

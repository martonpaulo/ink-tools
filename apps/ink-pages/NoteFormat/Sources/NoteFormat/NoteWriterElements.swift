// The area elements the Mac adds to a page as real records (#649): a text box, a picture, a
// Heading and a keyword, which the tablet lassoes, moves and deletes like its own.
import PortableFoundation

/// One element for `NoteWriter.addElements`, its rectangle in page pixels from the top left.
public enum NewElement: Sendable, Equatable {
    /// Typed text, black, at `fontSize` page pixels, drawn by `PageDrawing.textCoverage`: on Linux and in
    /// WebAssembly in Roboto, its lines broken at the box's width as the tablet breaks them (#976).
    case textBox(rect: PageRect, text: String, fontSize: Double)
    /// A PNG or JPEG drawn into `rect`, rounded to the 16 greys first.
    case picture(rect: PageRect, png: Data)
    /// A Heading band over the handwriting in `rect`, in one of the tablet's four styles
    /// (`Registry.NotefileFormatVersions.headingStyles`).
    case heading(rect: PageRect, style: String)
    /// A keyword, made from the ink in `rect`, or typed when `rect` is nil.
    case keyword(rect: PageRect?, text: String)
}

extension NoteWriter {
    static let textBoxKey = "PAGETEXTBOX"
    static let disabledKey = "DISABLE"
    static let noValue = "none"
    /// A Heading band's style holds its band tone and its ink tone as `1BBBIII`; a band whose two
    /// tones are equal is hatched with lines of that tone (measured on `headings-tablet.note`).
    static let styleBase = 1000
    /// The hatch: lines 3 pixels wide every 15 pixels, down to the left from the band's top left,
    /// none in the band's first column (measured on the hatched band of `headings-tablet.note`).
    /// shortcut: the phase is measured on one band, where the band's corner and the page's give the
    /// same lines; a second band on the device round tells which one the tablet counts from.
    static let hatchPeriod = 15
    static let hatchWidth = 3

    /// The tones of a Heading of `level` 1 to 4 as the tablet draws its band: the band's grey, its
    /// ink's grey, and whether the band is hatched (#404); nil for another level.
    public static func headingBand(level: Int) -> (band: UInt8, ink: UInt8, hatched: Bool)? {
        let styles = Registry.NotefileFormatVersions.headingStyles
        guard styles.indices.contains(level - 1), let style = Int(styles[level - 1]) else { return nil }
        let band = UInt8(style / styleBase % styleBase)
        let ink = UInt8(style % styleBase)
        return (band, ink, band == ink)
    }

    /// Whether a hatched band's line covers the pixel at `row` and `column` of the band.
    public static func hatchCovers(row: Int, column: Int) -> Bool {
        column > 0 && (row + column) % hatchPeriod < hatchWidth
    }

    /// Adds `elements` to page `index` (from 0) as real records after the page's own, and draws
    /// them into the main layer: a text box's text, a picture in the 16 greys, a Heading's band
    /// with its ink in the style's tones. A text box sets `PAGETEXTBOX` and adds its rectangle to
    /// `DISABLE`; a Heading adds its `TITLE_` footer key and block with the picture of the ink it
    /// covers; a keyword adds its `KEYWORD_` footer key, block and text and no record. Every old
    /// block keeps its bytes.
    /// shortcut: a portrait Manta page only: no note here holds one of these on a landscape page (#923); a text
    /// box holds only the lines its frame fits, where the tablet draws a wrapped line below it (#976).
    public static func addElements(
        _ file: NoteFile, page index: Int, elements: [NewElement], now: Date = Date()
    ) throws -> [UInt8] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let page = file.pages[index]
        let (width, height) = file.pageSize
        if let reason = unmeasured(.area, on: file, page: index) {
            throw NoteFormatError.badElement(page: index, reason: reason)
        }
        guard !elements.isEmpty else { throw NoteFormatError.badElement(page: index, reason: "no element to add") }
        let strokes = try file.elements(page: index).filter { $0.kind == .stroke && $0.layer == 0 }
        let stamp = creationStamp(now)
        var areas: [AreaElement] = []
        for element in elements {
            if let area = try area(element, page: index, size: (width, height), strokes: strokes, stamp: stamp) {
                areas.append(area)
            }
        }
        guard let elementsAddress = page.metadata.address(ElementRecord.key) else {
            throw NoteFormatError.badElement(page: index, reason: "the page has no \(ElementRecord.key)")
        }
        let old = elementsAddress == 0 ? word(0) : Array(try file.block(at: elementsAddress))
        let first = try ElementRecord.highestNumber(old, page: index) + 1
        let records = areas.enumerated().flatMap { offset, area in
            lengthPrefixed(AreaRecord.bytes(area, page: index + 1, number: first + offset))
        }
        let block = word(NoteFile.word(old, at: 0) + areas.count) + old[NoteFile.wordSize...] + records
        let boxes = areas.compactMap { area -> PageRect? in
            if case .textBox = area.content { return area.rect }
            return nil
        }
        var inks: [[UInt8]] = []
        let newPictures = areas.compactMap { area -> CGRect? in
            switch area.content {
            case .textBox, .picture:
                return CGRect(x: area.rect.x, y: area.rect.y, width: area.rect.width, height: area.rect.height)
            case .heading: return nil
            }
        }
        return try replaceLayer(
            file, page: index, key: NoteFile.mainLayer, newPictures: newPictures,
            edit: { pixels, width in
                for area in areas { inks += try draw(area, into: &pixels, width: width) }
            },
            append: { out in
                var changes: [(String, String)] = []
                if !areas.isEmpty {
                    changes.append((ElementRecord.key, String(out.count)))
                    out += lengthPrefixed(block)
                }
                if !boxes.isEmpty {
                    let disabled = page.metadata[disabledKey].flatMap { $0 == noValue ? nil : $0 } ?? ""
                    let added = boxes.map { "\($0.x),\($0.y),\($0.width),\($0.height)|" }.joined()
                    changes += [(textBoxKey, "1"), (disabledKey, disabled + added)]
                }
                return changes
            },
            addFooter: { out in
                try footerPairs(elements, page: index, inks: inks, greyscale: file.storesGreyscale, out: &out)
            })
    }

    /// The record of `element`, checked against the page; nil for a keyword, which has none.
    static func area(
        _ element: NewElement, page index: Int, size: (Int, Int), strokes: [PageElement], stamp: String
    ) throws -> AreaElement? {
        func inside(_ rect: PageRect) throws {
            guard rect.width > 0, rect.height > 0, rect.x >= 0, rect.y >= 0,
                rect.x + rect.width <= size.0, rect.y + rect.height <= size.1
            else { throw NoteFormatError.badElement(page: index, reason: "an element runs past the page") }
        }
        switch element {
        case .textBox(let rect, let text, let fontSize):
            try inside(rect)
            guard !text.isEmpty, fontSize > 0 else {
                throw NoteFormatError.badElement(page: index, reason: "a text box has no text or font size")
            }
            return AreaElement(content: .textBox(text: text, fontSize: fontSize, created: stamp), rect: rect)
        case .picture(let rect, let png):
            try inside(rect)
            let picture = try mantaGreys(PageBitmap(imageData: png).scaled(to: rect))
            return AreaElement(content: .picture(png: try picture.pngData()), rect: rect)
        case .heading(let rect, let style):
            try inside(rect)
            guard Registry.NotefileFormatVersions.headingStyles.contains(style), let value = Int(style) else {
                throw NoteFormatError.badHeading("the style \(style) is none of the tablet's")
            }
            let box = CGRect(x: rect.x, y: rect.y, width: rect.width, height: rect.height)
            let covers = strokes.filter { $0.bounds.intersects(box) }.map { $0.record + 1 }
            return AreaElement(content: .heading(style: value, covers: covers), rect: rect)
        case .keyword(let rect, let text):
            if let rect { try inside(rect) }
            guard !text.isEmpty else { throw NoteFormatError.badKeyword("a keyword has no text") }
            return nil
        }
    }

    /// The tablet's creation stamp: the local time to the microsecond, `yyyyMMddHHmmss` and six digits.
    static func creationStamp(_ date: Date, in timeZone: TimeZone = .current) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let parts = calendar.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
        let digits = [parts.month, parts.day, parts.hour, parts.minute, parts.second]
            .map { String(format: "%02d", $0 ?? 0) }.joined()
        let micro = Int64((date.timeIntervalSince1970 * 1_000_000).rounded(.down)) % 1_000_000
        return String(format: "%04d", parts.year ?? 0) + digits + String(format: "%06d", Int(micro))
    }

    /// `picture` with each grey rounded to the nearest of the screen's 16, evenly spaced from black
    /// to white (`docs/supernote.md` › Grays and colors).
    static func mantaGreys(_ picture: PageBitmap) -> PageBitmap {
        let step = 17
        let pixels = picture.pixels.map { UInt8((Int($0) + step / 2) / step * step) }
        return PageBitmap(width: picture.width, height: picture.height, pixels: pixels)
    }

    /// Draws `area` into the main layer. For a Heading, returns the ink under its band before the
    /// band is drawn, as large as its box, `Grey.transparent` where there is none.
    static func draw(_ area: AreaElement, into pixels: inout [UInt8], width: Int) throws -> [[UInt8]] {
        let rect = area.rect
        func each(_ body: (Int, Int, Int) -> Void) {
            for row in 0..<rect.height {
                for column in 0..<rect.width { body(row, column, (rect.y + row) * width + rect.x + column) }
            }
        }
        switch area.content {
        case .textBox(let text, let fontSize, _):
            let coverage = try PageDrawing.textCoverage(
                text, width: rect.width, height: rect.height, fontSize: fontSize)
            each { row, column, at in
                if coverage[row * rect.width + column] >= halfCoverage { pixels[at] = RattaRLE.Grey.black }
            }
            return []
        case .picture(let png):
            let picture = try PageBitmap(imageData: png)
            each { row, column, at in pixels[at] = picture.pixels[row * rect.width + column] }
            return []
        case .heading(let style, _):
            var ink = [UInt8](repeating: RattaRLE.Grey.transparent, count: rect.width * rect.height)
            let band = UInt8(style / styleBase % styleBase)
            let inkTone = UInt8(style % styleBase)
            each { row, column, at in
                if pixels[at] != RattaRLE.Grey.transparent {
                    ink[row * rect.width + column] = pixels[at]
                    pixels[at] = inkTone
                } else if band != inkTone || hatchCovers(row: row, column: column) {
                    pixels[at] = band
                }
            }
            return [ink]
        }
    }

    /// The footer pairs of the Headings and keywords of `elements`, after appending each one's
    /// blocks to `out`: a Heading's picture of its ink and its block, a keyword's text and its block.
    static func footerPairs(
        _ elements: [NewElement], page index: Int, inks: [[UInt8]], greyscale: Bool, out: inout [UInt8]
    ) throws -> [Metadata.Pair] {
        var pairs: [Metadata.Pair] = []
        var nextInk = inks.makeIterator()
        let pageDigits = String(format: "%04d", index + 1)
        func digits(_ value: Int) -> String { String(format: "%04d", value) }
        for element in elements {
            switch element {
            case .heading(let rect, let style):
                guard let ink = nextInk.next() else { throw NoteFormatError.badHeading("a Heading has no ink picture") }
                let bitmap = out.count
                out += lengthPrefixed(RattaRLE.encode(ink, greyscale: greyscale))
                let box = "\(rect.x),\(rect.y),\(rect.width),\(rect.height)"
                let block = [
                    ("TITLESEQNO", "0"), ("TITLELEVEL", "1"), ("TITLERECT", box), ("TITLERECTORI", box),
                    ("TITLEBITMAP", String(bitmap)), ("TITLEPROTOCOL", NoteFile.rleEncoding), ("TITLESTYLE", style),
                ]
                let key =
                    NoteFile.headingKeyPrefix + pageDigits
                    + [rect.y, rect.x, rect.height, rect.width].map(digits).joined()
                pairs.append(Metadata.Pair(key: key, value: String(out.count)))
                out += lengthPrefixed(text(block.map { Metadata.Pair(key: $0.0, value: $0.1) }))
            case .keyword(let rect, let label):
                let site = out.count
                out += lengthPrefixed(Array(label.utf8))
                let box = rect.map { "\($0.x),\($0.y),\($0.width),\($0.height)" } ?? "0,0,0,0"
                let block = [
                    ("KEYWORDPAGE", "0"), ("KEYWORDSEQNO", "0"), ("KEYWORDRECT", box), ("KEYWORDRECTORI", box),
                    ("KEYWORDSITE", String(site)),
                ]
                let key = NoteFile.keywordKeyPrefix + pageDigits + digits(rect?.y ?? 0)
                pairs.append(Metadata.Pair(key: key, value: String(out.count)))
                out += lengthPrefixed(text(block.map { Metadata.Pair(key: $0.0, value: $0.1) }))
            case .textBox, .picture:
                continue
            }
        }
        return pairs
    }

    /// `pairs` with `pair` after the last pair of its prefix whose key sorts before it, else after
    /// the page pairs, as the tablet orders its footer (measured on `headings-tablet.note` and
    /// `keywords-tablet.note`).
    static func inserting(_ pairs: [Metadata.Pair], _ pair: Metadata.Pair) -> [Metadata.Pair] {
        let prefix = pageKeyNumber(pair.key)?.0
        let place =
            pairs.lastIndex { pageKeyNumber($0.key)?.0 == prefix && $0.key <= pair.key }
            ?? pairs.lastIndex { pageNumber(of: $0.key) != nil || pageKeyNumber($0.key) != nil }
        var result = pairs
        result.insert(pair, at: place.map { $0 + 1 } ?? result.count)
        return result
    }
}

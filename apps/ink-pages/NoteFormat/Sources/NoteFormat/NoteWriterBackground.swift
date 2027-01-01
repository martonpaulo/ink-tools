// New pages with a picture as their background (#340, route B): a PDF page or an image the extension
// read, fitted to the page with its proportions, in the Manta's grays, stored as the tablet stores a
// custom template. Measured on `custom-template-tablet.note`, a page the tablet made from a plugin's
// PNG: `PAGESTYLE` `user_<name>`, `PAGESTYLEMD5` `<md5>_<number>`, the background layer's
// `LAYERBITMAP` a grayscale PNG of the page's size whose MD5 is `<md5>`, and the footer key
// `STYLE_user_<name><md5>_<number>` at that PNG (`docs/supernote.md` › Note file format).
import PortableFoundation

/// A picture to become the background of a new page, and the name its template takes.
public struct PageBackground: Sendable, Equatable {
    /// The name after `user_`: letters, digits, `-` and `_` only, as the tablet's template names.
    public let name: String
    /// Any size of gray picture: the writer fits it to the page.
    public let picture: PageBitmap

    public init(name: String, picture: PageBitmap) {
        self.name = name
        self.picture = picture
    }

    /// The longest name a background takes.
    public static let longestName = 64
    static let nameCharacters = Set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")

    /// `picture` fitted to a page of `width` x `height` pixels: as large as the page lets it be, its
    /// proportions kept, centered on white, each gray rounded to the nearest of the screen's 16.
    public static func fitted(_ picture: PageBitmap, width: Int, height: Int) throws -> PageBitmap {
        guard picture.width > 0, picture.height > 0,
            NoteLimits.pixelCount(width: picture.width, height: picture.height) == picture.pixels.count
        else { throw NoteFormatError.badBitmapSize(width: picture.width, height: picture.height) }
        guard width > 0, height > 0, let count = NoteLimits.pixelCount(width: width, height: height) else {
            throw NoteFormatError.badBitmapSize(width: width, height: height)
        }
        // The side that meets the page's edge first sets the scale; the other is rounded, at least 1.
        let byWidth = width * picture.height <= height * picture.width
        let fitWidth =
            byWidth ? width : max(1, min(width, (picture.width * height + picture.height / 2) / picture.height))
        let fitHeight =
            byWidth ? max(1, min(height, (picture.height * width + picture.width / 2) / picture.width)) : height
        let scaled = try PortableDrawing.scaled(picture, toWidth: fitWidth, height: fitHeight)
        let (left, top) = ((width - fitWidth) / 2, (height - fitHeight) / 2)
        var pixels = [UInt8](repeating: RattaRLE.Grey.transparent, count: count)
        for row in 0..<fitHeight {
            let start = (top + row) * width + left
            pixels.replaceSubrange(
                start..<(start + fitWidth), with: scaled.pixels[(row * fitWidth)..<((row + 1) * fitWidth)])
        }
        return NoteWriter.mantaGreys(PageBitmap(width: width, height: height, pixels: pixels))
    }

    /// `picture` fitted to a page of `width` x `height` (`fitted`), as the PNG the note stores: 8-bit gray.
    public static func fittedPNG(_ picture: PageBitmap, width: Int, height: Int) throws -> [UInt8] {
        try PortablePNG.encode(try fitted(picture, width: width, height: height))
    }

    /// The template name a background of the file named `fileName` takes: the name without its last extension, each
    /// run of other characters than `nameCharacters` one `_`, none at either end, at most `longestName` long; a
    /// name left empty is `background`.
    public static func templateName(_ fileName: String) -> String {
        let stem = fileName.split(separator: ".", omittingEmptySubsequences: false).dropLast().joined(separator: ".")
        var name = ""
        for character in stem.isEmpty ? fileName : stem {
            if nameCharacters.contains(character) {
                name.append(character)
            } else if name.last != "_" {
                name.append("_")
            }
        }
        var trimmed = String(name.drop { $0 == "_" }.prefix(longestName))
        while trimmed.last == "_" { trimmed.removeLast() }
        return trimmed.isEmpty ? defaultName : trimmed
    }

    /// The name of a background whose file name leaves none.
    static let defaultName = "background"

    /// A background already fitted to the page, as the note stores it: its template name and its PNG. The browser
    /// extension keeps these between the preview and the write, so a Cancel leaves the note as it was (#340).
    public struct Fitted: Sendable, Equatable {
        public let name: String
        public let png: [UInt8]
        /// The page size the picture was fitted to, in pixels.
        public let width: Int
        public let height: Int

        /// `png` as the background of a page of `width` x `height` pixels, checked: an 8-bit gray PNG of that
        /// size that reads whole, each pixel one of the screen's 16 grays, as `fittedPNG` writes it. Another
        /// picture is refused with `badPicture`, never stored.
        public init(name: String, png: [UInt8], width: Int, height: Int) throws {
            let header = try PortablePNG.header(png, name: name)
            guard header.width == width, header.height == height, header.colour == 0, header.depth == Self.depth,
                !header.interlaced
            else { throw NoteFormatError.badPicture(name) }
            let levels = Set((0...Int(UInt8.max) / Self.levelStep).map { UInt8($0 * Self.levelStep) })
            guard try PortablePNG.decode(png, name: name).pixels.allSatisfy(levels.contains) else {
                throw NoteFormatError.badPicture(name)
            }
            self.init(checked: name, png: png, width: width, height: height)
        }

        init(checked name: String, png: [UInt8], width: Int, height: Int) {
            (self.name, self.png, self.width, self.height) = (name, png, width, height)
        }

        /// The bits of a gray sample the note stores, and the step between the screen's 16 grays.
        static let depth = 8
        static let levelStep = 17
    }
}

extension NoteWriter {
    /// Why new pages like page `source` (from 0) of `file` cannot take a background, as `addPages` refuses them:
    /// `unmeasured` for a landscape page or a note of another model than the Manta; nil when they can.
    public static func backgroundRefusal(_ file: NoteFile, like source: Int) -> PageTransferRefusal? {
        guard file.pages.indices.contains(source) else { return nil }
        return unmeasured(.page, on: file, page: source) == nil ? nil : .unmeasured
    }

    /// The note with one new page of no ink for each of `backgrounds`, in order, from `index` (from 0, up
    /// to the page count), each like page `source` but for its template: its background picture fitted
    /// to the page (`PageBackground.fitted`), stored once per picture as the tablet stores a custom
    /// template. Page `n` takes id `pageIDs[n]` (`NoteIDs.page`). Headings, keywords and links of the
    /// pages from `index` on keep their pages. A landscape page or a note of another model than the
    /// Manta is refused by name, as `addPage` refuses one.
    public static func addPages(
        _ file: NoteFile, at index: Int, like source: Int, backgrounds: [PageBackground], pageIDs: [String]
    ) throws -> [UInt8] {
        let (width, height) = file.pageSize
        let fitted = try backgrounds.map { background in
            PageBackground.Fitted(
                checked: background.name,
                png: try PageBackground.fittedPNG(background.picture, width: width, height: height),
                width: width, height: height)
        }
        return try addPages(file, at: index, like: source, fitted: fitted, pageIDs: pageIDs)
    }

    /// `addPages` of pictures already fitted to the page (`PageBackground.Fitted`), each PNG stored as it is.
    /// shortcut: the number after the MD5 in `PAGESTYLEMD5` is the PNG's byte count here; the tablet's one
    /// fixture holds 24184 for a PNG of 58718 bytes, perhaps the size of the file it was made from. The
    /// device check of #340 tells whether the tablet reads it; until then the page is drawn by its picture.
    public static func addPages(
        _ file: NoteFile, at index: Int, like source: Int, fitted backgrounds: [PageBackground.Fitted],
        pageIDs: [String]
    ) throws -> [UInt8] {
        guard (0...file.pages.count).contains(index) else { throw NoteFormatError.badPage(index) }
        guard file.pages.indices.contains(source) else { throw NoteFormatError.badPage(source) }
        if let reason = unmeasured(.page, on: file, page: source) { throw NoteFormatError.badPageList(reason) }
        guard !backgrounds.isEmpty else { throw NoteFormatError.badPageList("no picture was given") }
        guard pageIDs.count == backgrounds.count, Set(pageIDs).count == pageIDs.count else {
            throw NoteFormatError.badPageList("each new page needs an id of its own")
        }
        for background in backgrounds {
            guard (background.width, background.height) == file.pageSize else {
                throw NoteFormatError.badPicture(background.name)
            }
            guard (1...PageBackground.longestName).contains(background.name.count),
                background.name.allSatisfy(PageBackground.nameCharacters.contains)
            else {
                throw NoteFormatError.badPageList("the template name \"\(background.name)\" is not letters and digits")
            }
        }
        guard let layerAddress = file.pages[source].metadata.address(NoteFile.backgroundLayer), layerAddress != 0 else {
            throw NoteFormatError.badPageList("page \(source + 1) has no background layer to copy")
        }
        let layer = try NoteFile.metadata(file.bytes, at: layerAddress)
        var out = Array(file.bytes[..<footerAddress(file)])
        var stored: [String: Int] = [:]
        var styles: [Metadata.Pair] = []
        var added: [Int] = []
        for (background, pageID) in zip(backgrounds, pageIDs) {
            let png = background.png
            let style = NoteFile.customStylePrefix + background.name
            let md5 = MD5.hex(png) + "_\(png.count)"
            let key = "STYLE_" + style + md5
            let picture: Int
            if let known = stored[key] ?? file.footer.address(key) {
                picture = known
            } else {
                picture = out.count
                out += lengthPrefixed(png)
                stored[key] = picture
                styles.append(Metadata.Pair(key: key, value: String(picture)))
            }
            let backgroundLayer = out.count
            out += lengthPrefixed(
                text(
                    layer.pairs.map {
                        $0.key == "LAYERBITMAP" ? Metadata.Pair(key: $0.key, value: String(picture)) : $0
                    }))
            added.append(
                try blankPage(
                    file, like: source, pageID: pageID, background: backgroundLayer, style: (style, md5), into: &out))
        }
        var addresses = try pageAddresses(file)
        addresses.insert(contentsOf: added, at: index)
        let pairs = try pageListPairs(file, addresses: addresses) { pair, number in
            [renumbered(pair, to: number > index ? number + added.count : number)]
        }
        let written = try withFooter(file, prefix: out, pairs: pairs + styles)
        var order: [Int?] = Array(file.pages.indices)
        order.insert(contentsOf: [Int?](repeating: nil, count: added.count), at: index)
        return try NoteCheck.proved(written, from: file, order: order)
    }
}

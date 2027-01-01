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
}

extension NoteWriter {
    /// The note with one new page of no ink for each of `backgrounds`, in order, from `index` (from 0, up
    /// to the page count), each like page `source` but for its template: its background picture fitted
    /// to the page (`PageBackground.fitted`), stored once per picture as the tablet stores a custom
    /// template. Page `n` takes id `pageIDs[n]` (`NoteIDs.page`). Headings, keywords and links of the
    /// pages from `index` on keep their pages. A landscape page or a note of another model than the
    /// Manta is refused by name, as `addPage` refuses one.
    /// shortcut: the number after the MD5 in `PAGESTYLEMD5` is the PNG's byte count here; the tablet's one
    /// fixture holds 24184 for a PNG of 58718 bytes, perhaps the size of the file it was made from. The
    /// device check of #340 tells whether the tablet reads it; until then the page is drawn by its picture.
    public static func addPages(
        _ file: NoteFile, at index: Int, like source: Int, backgrounds: [PageBackground], pageIDs: [String]
    ) throws -> [UInt8] {
        guard (0...file.pages.count).contains(index) else { throw NoteFormatError.badPage(index) }
        guard file.pages.indices.contains(source) else { throw NoteFormatError.badPage(source) }
        if let reason = unmeasured(.page, on: file, page: source) { throw NoteFormatError.badPageList(reason) }
        guard !backgrounds.isEmpty else { throw NoteFormatError.badPageList("no picture was given") }
        guard pageIDs.count == backgrounds.count, Set(pageIDs).count == pageIDs.count else {
            throw NoteFormatError.badPageList("each new page needs an id of its own")
        }
        for background in backgrounds {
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
        let (width, height) = file.pageSize
        var out = Array(file.bytes[..<footerAddress(file)])
        var stored: [String: Int] = [:]
        var styles: [Metadata.Pair] = []
        var added: [Int] = []
        for (background, pageID) in zip(backgrounds, pageIDs) {
            let png = try PortablePNG.encode(
                try PageBackground.fitted(background.picture, width: width, height: height))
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

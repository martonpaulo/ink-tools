// The note's Headings, made with the tablet's lasso (#331).
import PortableFoundation

/// One Heading: its page, its level, and its box in page pixels from the top left.
public struct Heading: Sendable, Equatable {
    public let page: Int
    /// 1 is the top level, from the Heading's style.
    public let level: Int
    public let box: PageRect
    /// The address of the picture of the handwriting the Heading covers.
    let bitmapAddress: Int
    let encoding: String?

    public init(page: Int, level: Int, box: PageRect, bitmapAddress: Int, encoding: String?) {
        self.page = page
        self.level = level
        self.box = box
        self.bitmapAddress = bitmapAddress
        self.encoding = encoding
    }
}

extension NoteFile {
    /// The footer names each Heading `TITLE_` with its page number of four digits, counted from 1,
    /// and its place on the page; the value is the address of its block.
    static let headingKeyPrefix = "TITLE_"

    /// Every Heading, by page, then from the top of the page. A Heading block that cannot be read
    /// throws `badHeading`, never a missing Heading.
    /// The tablet writes `TITLELEVEL` 1 for every style, so the level is the style's place in
    /// Lasso Actions' map, «Heading 1» to «Heading 4» (#252): black, dark grey, light grey, shadow
    /// (the order of #1029; the styles are measured on `headings-tablet.note`, #331). A note made
    /// before that change is read by its band, as the tablet draws it, so an old Heading 2 (the
    /// hatch) reads as level 4.
    public func headings() throws -> [Heading] {
        try footer.pairs.compactMap { pair -> Heading? in
            guard pair.key.hasPrefix(Self.headingKeyPrefix) else { return nil }
            let digits = pair.key.dropFirst(Self.headingKeyPrefix.count).prefix(NoteWriter.pageNumberDigits)
            guard let number = Int(digits), number >= 1, let address = Metadata.address(text: pair.value) else {
                throw NoteFormatError.badHeading("its footer key \(pair.key) names no page")
            }
            return try NoteFormatError.naming(page: number - 1) { try heading(page: number - 1, at: address) }
        }
        .sorted { ($0.page, $0.box.y, $0.box.x) < ($1.page, $1.box.y, $1.box.x) }
    }

    /// The Heading of page `index` (from 0) whose block is at `address`.
    func heading(page index: Int, at address: Int) throws -> Heading {
        let block = try Self.metadata(bytes, at: address)
        let rect = (block["TITLERECTORI"] ?? block["TITLERECT"])?.split(separator: ",").compactMap { Int($0) }
        guard let style = block["TITLESTYLE"], let rect, rect.count == 4,
            rect[2] > 0, rect[3] > 0, let bitmap = block.address("TITLEBITMAP")
        else { throw NoteFormatError.badHeading("the block at byte \(address) lacks its style, box or picture") }
        guard let style = Registry.NotefileFormatVersions.headingStyles.firstIndex(of: style) else {
            throw NoteFormatError.badHeading("the block at byte \(address) has an unknown style \(style)")
        }
        guard pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let box = PageRect(x: rect[0], y: rect[1], width: rect[2], height: rect[3])
        // Its picture has one byte per pixel of the box, so the box cannot be larger than a page (#895).
        let longest = max(pageSize.width, pageSize.height)
        guard box.isNearAPage, box.width <= longest, box.height <= longest else {
            throw NoteFormatError.badHeading("the block at byte \(address) has a box larger than its page")
        }
        return Heading(
            page: index, level: style + 1, box: box, bitmapAddress: bitmap, encoding: block["TITLEPROTOCOL"])
    }

    /// The picture of the handwriting under `heading`, as large as its box; what no ink covers is
    /// `Grey.transparent`, which draws as the page's white.
    public func image(of heading: Heading) throws -> PageBitmap {
        try NoteFormatError.naming(page: heading.page) {
            guard heading.encoding == Self.rleEncoding else {
                throw NoteFormatError.unknownProtocol(heading.encoding ?? "none")
            }
            let pixels = try RattaRLE.decode(
                try block(at: heading.bitmapAddress), width: heading.box.width, height: heading.box.height,
                greyscale: storesGreyscale)
            return PageBitmap(width: heading.box.width, height: heading.box.height, pixels: pixels)
        }
    }
}

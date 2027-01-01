// A note's page list changed by the computer (#922, route B): a page added, duplicated or deleted,
// and a new empty note. Each writer appends blocks and a new footer, as every other writer does, so
// every old block keeps its bytes and a page the call does not name keeps its page block. The
// result is proved before it counts (`NoteCheck.proved`).
import PortableFoundation

/// A link on page `page` (from 0) of a note, in its box in page pixels, that leads to another page.
public struct PageLink: Sendable, Equatable {
    public let page: Int
    public let box: PageRect
}

extension NoteWriter {
    /// The footer key of a link that starts on its page; its block names the page it leads to.
    static let linkOutPrefix = "LINKO_"
    /// The footer key of a link that leads into its page from another note.
    static let linkInPrefix = "LINKI_"
    /// `LINKTYPE` of a link to a page of the same note.
    static let linkToPage = "0"
    /// The numbers of a link's `LINKRECT`: x, y, width and height.
    static let linkBoxFields = 4
    /// The layer block keys a new page's main layer starts without: its picture, its strokes and its recognition.
    static let layerContentKeys: Set = ["LAYERBITMAP", "LAYERPATH", "LAYERVECTORGRAPH", "LAYERRECOGN"]
    /// The page block keys a new page starts without, beyond its layers and `NoteDiff.pageBlocks`: its
    /// recognition and the links it leads from.
    static let pageContentKeys: Set = ["RECOGNSTATUS", "RECOGNFILESTATUS", "EXTERNALLINKINFO", "IDTABLE"]
    /// The page value of the stars on a page; a new page has none.
    static let starsKey = "FIVESTAR"

    /// The note without page `index` (from 0). Its Headings, keywords and links go with it, and the
    /// later pages' keep their pages; a link of another page into it stays, so the page names
    /// `linksInto` first. Only the footer changes, as `movePage`'s does. The last page is never
    /// removed: `NoteFormatError.lastPage`.
    public static func removePage(_ file: NoteFile, at index: Int) throws -> [UInt8] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        guard file.pages.count > 1 else { throw NoteFormatError.lastPage }
        var addresses = try pageAddresses(file)
        addresses.remove(at: index)
        let prefix = Array(file.bytes[..<footerAddress(file)])
        let written = try pageListFooter(file, prefix: prefix, addresses: addresses) { pair, number in
            number == index + 1 ? [] : [renumbered(pair, to: number > index + 1 ? number - 1 : number)]
        }
        var order = Array(file.pages.indices)
        order.remove(at: index)
        return try NoteCheck.proved(written, from: file, order: order)
    }

    /// Each link of another page of `file` that leads to page `index` (from 0), by the page's `PAGEID`:
    /// what a delete of that page leaves leading nowhere.
    /// shortcut: the tablet's own delete is not measured on a link into the page; the agent-driven device
    /// check of #922 tells whether it follows `PAGEID` or `OBJPAGE`, which no writer changes, as `movePage`.
    public static func linksInto(_ file: NoteFile, page index: Int) throws -> [PageLink] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        guard let id = file.pages[index].metadata["PAGEID"] else { return [] }
        return try file.footer.pairs.compactMap { pair -> PageLink? in
            guard let (prefix, number) = pageKeyNumber(pair.key), prefix == linkOutPrefix, number != index + 1,
                let address = Metadata.address(text: pair.value)
            else { return nil }
            let link = try NoteFile.metadata(file.bytes, at: address)
            guard link["LINKTYPE"] == linkToPage, link["PAGEID"] == id else { return nil }
            let rect = (link["LINKRECTORI"] ?? link["LINKRECT"])?.split(separator: ",").compactMap { Int($0) }
            guard let rect, rect.count == linkBoxFields else {
                throw NoteFormatError.badFooter("the link at byte \(address) has no box")
            }
            return PageLink(page: number - 1, box: PageRect(x: rect[0], y: rect[1], width: rect[2], height: rect[3]))
        }
    }

    /// The note with a page of no ink at `index` (from 0, up to the page count), on the template of
    /// page `source`: its `PAGESTYLE` and its background, and none of its ink, elements, stars,
    /// recognition or links. Its layers are the blank page's of the tablet, and its id is `pageID`
    /// (`NoteIDs.page`). Headings, keywords and links of the pages from `index` on keep their pages.
    public static func addPage(_ file: NoteFile, at index: Int, like source: Int, pageID: String) throws -> [UInt8] {
        guard file.pages.indices.contains(source) else { throw NoteFormatError.badPage(source) }
        if let reason = unmeasured(.page, on: file, page: source) { throw NoteFormatError.badPageList(reason) }
        return try addPage(file, at: index, like: source, pageID: pageID, keepsTemplate: true)
    }

    /// `addPage`, where `keepsTemplate` false gives the page a background of no picture: the drawing
    /// `NotePreview` makes while the tablet adds a page of a template no page of the note has (#451).
    static func addPage(
        _ file: NoteFile, at index: Int, like source: Int, pageID: String, keepsTemplate: Bool
    ) throws -> [UInt8] {
        guard (0...file.pages.count).contains(index) else { throw NoteFormatError.badPage(index) }
        guard file.pages.indices.contains(source) else { throw NoteFormatError.badPage(source) }
        var out = Array(file.bytes[..<footerAddress(file)])
        var background: Int?
        if !keepsTemplate, let address = file.pages[source].metadata.address(NoteFile.backgroundLayer), address != 0 {
            let layer = try NoteFile.metadata(file.bytes, at: address).pairs.map {
                $0.key == "LAYERBITMAP" ? Metadata.Pair(key: $0.key, value: "0") : $0
            }
            background = out.count
            out += lengthPrefixed(text(layer))
        }
        let address = try blankPage(file, like: source, pageID: pageID, background: background, into: &out)
        var addresses = try pageAddresses(file)
        addresses.insert(address, at: index)
        let written = try pageListFooter(file, prefix: out, addresses: addresses) { pair, number in
            [renumbered(pair, to: number > index ? number + 1 : number)]
        }
        var order: [Int?] = Array(file.pages.indices)
        order.insert(nil, at: index)
        return try NoteCheck.proved(written, from: file, order: order)
    }

    /// The note with a copy of page `index` (from 0) after it, of id `pageID`: its ink, its elements and
    /// its stars, and its Headings, keywords and links to other pages, each a copy of its block. The
    /// copy's page block points at the page's own layer and element blocks: the tablet appends new ones
    /// at the next save of either page, as at any edit.
    /// shortcut: each element record keeps the page number it was written with, as the tablet's own page
    /// move leaves it (#263); the agent-driven device check of #922 tells whether the tablet needs it renumbered.
    public static func duplicatePage(_ file: NoteFile, at index: Int, pageID: String) throws -> [UInt8] {
        guard file.pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        if let reason = unmeasured(.page, on: file, page: index) { throw NoteFormatError.badPageList(reason) }
        var addresses = try pageAddresses(file)
        var out = Array(file.bytes[..<footerAddress(file)])
        let copy = out.count
        let block = Array(try file.block(at: addresses[index]))
        out += lengthPrefixed(try replacing("PAGEID", with: pageID, in: block, block: addresses[index]))
        addresses.insert(copy, at: index + 1)
        // A link into the page from another note leads to the page, not to its copy.
        var copies: [Int: Int] = [:]
        for pair in file.footer.pairs where !pair.key.hasPrefix(linkInPrefix) {
            guard let (_, number) = pageKeyNumber(pair.key), number == index + 1,
                let address = Metadata.address(text: pair.value), copies[address] == nil
            else { continue }
            copies[address] = out.count
            out += lengthPrefixed(Array(try file.block(at: address)))
        }
        let written = try pageListFooter(file, prefix: out, addresses: addresses) { pair, number in
            guard number == index + 1 else { return [renumbered(pair, to: number > index + 1 ? number + 1 : number)] }
            guard let address = Metadata.address(text: pair.value), let copy = copies[address] else { return [pair] }
            return [pair, renumbered(Metadata.Pair(key: pair.key, value: String(copy)), to: number + 1)]
        }
        var order: [Int?] = Array(file.pages.indices)
        order.insert(nil, at: index + 1)
        return try NoteCheck.proved(written, from: file, order: order)
    }

    /// A new note of one blank page on the template of the first page of `like`, with `like`'s header but
    /// its id, `fileID` (`NoteIDs.file`), and its page's id, `pageID`. It holds no byte of `like`'s pages
    /// but the template's picture.
    public static func emptyNote(like file: NoteFile, fileID: String, pageID: String) throws -> [UInt8] {
        if let reason = unmeasured(.page, on: file, page: 0) { throw NoteFormatError.badPageList(reason) }
        let header = file.header.pairs.map { pair -> Metadata.Pair in
            switch pair.key {
            case "FILE_ID": Metadata.Pair(key: pair.key, value: fileID)
            case "FINALOPERATION_PAGE", "FINALOPERATION_LAYER": Metadata.Pair(key: pair.key, value: "1")
            default: pair
            }
        }
        let signatureEnd = NoteFile.fileTypeLength + NoteFile.signaturePrefix.count + NoteFile.versionDigits
        var out = Array(file.bytes.prefix(signatureEnd))
        let headerAddress = out.count
        out += lengthPrefixed(text(header))
        // The template's picture, the one block of `like` the new note holds, under its own `STYLE_` key.
        let page = file.pages[0]
        var style: Metadata.Pair?
        var background = 0
        if let layerAddress = page.metadata.address(NoteFile.backgroundLayer), layerAddress != 0 {
            let layer = try NoteFile.metadata(file.bytes, at: layerAddress)
            var pairs = layer.pairs
            if let bitmap = layer.address("LAYERBITMAP"), bitmap != 0 {
                let copy = out.count
                out += lengthPrefixed(Array(try file.block(at: bitmap)))
                style = file.footer.pairs.first { $0.key.hasPrefix("STYLE_") && $0.value == String(bitmap) }
                    .map { Metadata.Pair(key: $0.key, value: String(copy)) }
                pairs = pairs.map { $0.key == "LAYERBITMAP" ? Metadata.Pair(key: $0.key, value: String(copy)) : $0 }
            }
            background = out.count
            out += lengthPrefixed(text(pairs))
        }
        let pageAddress = try blankPage(file, like: 0, pageID: pageID, background: background, into: &out)
        let footer =
            [Metadata.Pair(key: "PAGE1", value: String(pageAddress))]
            + [
                Metadata.Pair(key: dirtyKey, value: "0"),
                Metadata.Pair(key: "FILE_FEATURE", value: String(headerAddress)),
            ]
            + [style].compactMap { $0 }
        let written = try withFooter(file, prefix: out, pairs: footer)
        if let found = NoteCheck.problem(in: try NoteFile(bytes: written)) {
            throw NoteFormatError.badPageList("the new note does not read back: \(found)")
        }
        return written
    }

    /// Appends to `out` a page of no ink on the template of page `source` of `file`, of id `pageID`: a blank
    /// main layer, the tablet's blank layer list, and the background `background` names, or `source`'s;
    /// returns its page block's address. `style`, when given, is the page's `PAGESTYLE` and `PAGESTYLEMD5`
    /// in place of `source`'s (#340).
    static func blankPage(
        _ file: NoteFile, like source: Int, pageID: String, background: Int?,
        style: (name: String, md5: String)? = nil, into out: inout [UInt8]
    ) throws -> Int {
        let page = file.pages[source]
        // A page with no main layer block, as a test note's, gives one with none.
        var mainLayer = 0
        if let mainAddress = page.metadata.address(NoteFile.mainLayer), mainAddress != 0 {
            let (portraitWidth, portraitHeight) = file.pageSize
            let (width, height) = page.isHorizontal ? (portraitHeight, portraitWidth) : (portraitWidth, portraitHeight)
            let bitmap = out.count
            out += lengthPrefixed(
                RattaRLE.encode(
                    [UInt8](repeating: RattaRLE.Grey.transparent, count: width * height),
                    greyscale: file.storesGreyscale, width: width))
            let layer = try NoteFile.metadata(file.bytes, at: mainAddress).pairs.map { pair -> Metadata.Pair in
                guard layerContentKeys.contains(pair.key) else { return pair }
                return Metadata.Pair(key: pair.key, value: pair.key == "LAYERBITMAP" ? String(bitmap) : "0")
            }
            mainLayer = out.count
            out += lengthPrefixed(text(layer))
        }
        let values = Registry.NotefileWriterByteEdit.self
        let pairs = page.metadata.pairs.compactMap { pair -> Metadata.Pair? in
            let value: String
            switch pair.key {
            case starsKey: return nil
            case "PAGEID": value = pageID
            case "PAGESTYLE" where style != nil: value = style?.name ?? pair.value
            case "PAGESTYLEMD5" where style != nil: value = style?.md5 ?? pair.value
            case "LAYERSEQ": value = values.blankPageLayerSequence
            case "LAYERINFO": value = values.blankPageLayerInfo
            case NoteFile.mainLayer: value = String(mainLayer)
            case NoteFile.backgroundLayer: value = background.map { String($0) } ?? pair.value
            case _
            where NoteFile.layerKeys.contains(pair.key) || NoteDiff.pageBlocks.contains(pair.key)
                || pageContentKeys.contains(pair.key):
                value = "0"
            default: return pair
            }
            return Metadata.Pair(key: pair.key, value: value)
        }
        let address = out.count
        out += lengthPrefixed(text(pairs))
        return address
    }

    /// `pair`, a footer key of a page from 1, moved to page `number`.
    static func renumbered(_ pair: Metadata.Pair, to number: Int) -> Metadata.Pair {
        guard let (prefix, _) = pageKeyNumber(pair.key) else { return pair }
        let rest = pair.key.dropFirst(prefix.count + pageNumberDigits)
        return Metadata.Pair(key: prefix + String(format: "%04d", number) + rest, value: pair.value)
    }

    /// `prefix`, then a footer listing `addresses` as the pages, in order, where the first page pair
    /// stood. Each Heading, keyword and link becomes the pairs `pageKey` gives for it and its page number
    /// from 1: none drops it. `DIRTY` counts the page blocks the call appended, one per new address.
    static func pageListFooter(
        _ file: NoteFile, prefix: [UInt8], addresses: [Int],
        pageKey: (Metadata.Pair, Int) throws -> [Metadata.Pair]
    ) throws -> [UInt8] {
        try withFooter(file, prefix: prefix, pairs: try pageListPairs(file, addresses: addresses, pageKey: pageKey))
    }

    /// The pairs of the footer `pageListFooter` writes.
    static func pageListPairs(
        _ file: NoteFile, addresses: [Int], pageKey: (Metadata.Pair, Int) throws -> [Metadata.Pair]
    ) throws -> [Metadata.Pair] {
        let added = Set(addresses).subtracting(try pageAddresses(file)).count
        var pairs: [Metadata.Pair] = []
        var pagesWritten = false
        for pair in file.footer.pairs {
            if pageNumber(of: pair.key) != nil {
                guard !pagesWritten else { continue }
                pagesWritten = true
                pairs += addresses.enumerated().map {
                    Metadata.Pair(key: "PAGE\($0.offset + 1)", value: String($0.element))
                }
            } else if let (_, number) = pageKeyNumber(pair.key) {
                pairs += try pageKey(pair, number)
            } else {
                pairs.append(pair.key == dirtyKey ? try dirty(pair, adding: added) : pair)
            }
        }
        return pairs
    }
}

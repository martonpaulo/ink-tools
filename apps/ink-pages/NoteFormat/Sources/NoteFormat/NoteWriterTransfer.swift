// Pages of one note copied into another (#338, route B): the join of two notes first. Each copied page
// brings every block it names, written again at the end of the other note: its layers and their pictures,
// its elements, its recognition and its template's picture, and its Headings, keywords and links, each
// with its page number in the new note. The other note's own blocks keep their bytes, as with every
// writer, and the result is proved before it counts (`NoteCheck.proved`, then `copyUnproved`).
import PortableFoundation

/// Why the pages of one note cannot go into another (#338); the writer refuses before it writes anything.
public enum PageTransferRefusal: String, Sendable, Equatable, CaseIterable {
    /// The notes' pages are of two sizes: every page of a note has the size of its tablet model.
    case pageSize
    /// The notes store their pages' pictures in two ways, as firmware of two versions writes them.
    case storage
    /// A page of one note has the id of a page of the other, as a note and its own copy have.
    case samePages
    /// A page the writer has no measurement for: on a landscape page or of another model than the Manta,
    /// or one that a link of another note leads to.
    case unmeasured
}

extension NoteWriter {
    /// The layer block keys whose value is the address of a raw block.
    static let layerBlockKeys = ["LAYERBITMAP", "LAYERPATH", "LAYERVECTORGRAPH", "LAYERRECOGN"]
    /// The page block keys whose value is the address of a raw block, beside its layers.
    static let pageRawBlockKeys = ["TOTALPATH", "RECOGNTEXT", "RECOGNFILE", "IDTABLE"]
    /// The page block key of links from other notes into the page, not measured on any note here.
    static let externalLinksKey = "EXTERNALLINKINFO"
    /// The key of the raw block each footer block of a page names: a Heading's picture, a keyword's text, a
    /// link's picture.
    static let footerBlockKeys = ["TITLE_": "TITLEBITMAP", "KEYWORD_": "KEYWORDSITE", "LINKO_": "LINKBITMAP"]
    /// A link's fields that name the note and the page it leads to.
    static let linkTargetKeys: Set = ["LINKFILEID", "OBJPAGE"]

    /// Why pages `pages` (from 0) of `source` cannot go into `target`; nil when they can.
    /// With `newIDs`, one for each page, the copies take those ids, so a page of another copy of the same note can go in.
    public static func transferRefusal(
        from source: NoteFile, pages: [Int], into target: NoteFile, newIDs: [String]? = nil
    ) -> PageTransferRefusal? {
        guard source.pageSize == target.pageSize else { return .pageSize }
        guard source.storesGreyscale == target.storesGreyscale else { return .storage }
        let ids = Set(target.pages.compactMap { $0.metadata["PAGEID"] })
        if let newIDs, newIDs.contains(where: ids.contains) { return .samePages }
        for index in pages where source.pages.indices.contains(index) {
            let page = source.pages[index].metadata
            if newIDs == nil, let id = page["PAGEID"], ids.contains(id) { return .samePages }
            if unmeasured(.page, on: source, page: index) != nil { return .unmeasured }
            if let address = page.address(externalLinksKey), address != 0 { return .unmeasured }
        }
        if target.pages.indices.contains(where: { unmeasured(.page, on: target, page: $0) != nil }) {
            return .unmeasured
        }
        return nil
    }

    /// `target` with pages `pages` (from 0, in their order) of `source` at `index` (from 0, up to its page
    /// count): each with its ink, elements, stars, recognition and template, and its Headings, keywords and
    /// links, as `source` holds them. A page keeps its `PAGEID`, so a link between two copied pages leads to
    /// the copy, in `target`, at its new page number; a link to a page left in `source` stays as it was, and
    /// `linksLeaving` names it first. Links from other notes into a page stay with `source`. Headings, keywords
    /// and links of `target`'s pages from `index` on keep their pages. Refuses with `transferRefused`
    /// anything `transferRefusal` names.
    /// shortcut: a copied link keeps `LINKFILE`, the path of `source` on the tablet, as the computer does not
    /// know `target`'s; and each element record keeps the page number it was written with, as `duplicatePage`'s.
    /// The agent-driven device check of #338 tells whether the tablet follows `LINKFILEID` and `OBJPAGE`.
    public static func copyPages(
        _ source: NoteFile, pages: [Int], into target: NoteFile, at index: Int
    ) throws -> [UInt8] {
        try copyPages(source, pages: pages, into: target, at: index, newIDs: nil)
    }

    /// `target` with page `page` (from 0) of `source` at `index` as a new page of id `pageID` (`NoteIDs.page`), as
    /// `copyPages` writes it: a page of the other copy of a note changed on both sides, taken into this one (#909).
    /// Every page `target` holds keeps its bytes. The page's links stay as `source` holds them, so a link keeps
    /// leading to the page its `PAGEID` names; `linksLeaving` names those first.
    public static func copyPage(
        _ source: NoteFile, page: Int, into target: NoteFile, at index: Int, pageID: String
    ) throws -> [UInt8] {
        try copyPages(source, pages: [page], into: target, at: index, newIDs: [pageID])
    }

    static func copyPages(
        _ source: NoteFile, pages: [Int], into target: NoteFile, at index: Int, newIDs: [String]?
    ) throws -> [UInt8] {
        guard (0...target.pages.count).contains(index) else { throw NoteFormatError.badPage(index) }
        guard !pages.isEmpty else { throw NoteFormatError.badPageList("no page to copy") }
        if let page = pages.first(where: { !source.pages.indices.contains($0) }) { throw NoteFormatError.badPage(page) }
        guard Set(pages).count == pages.count else { throw NoteFormatError.badPageList("a page is named twice") }
        if let newIDs, newIDs.count != pages.count || Set(newIDs).count != newIDs.count {
            throw NoteFormatError.badPageList("each page needs its own new id")
        }
        if let refusal = transferRefusal(from: source, pages: pages, into: target, newIDs: newIDs) {
            throw NoteFormatError.transferRefused(refusal)
        }
        try NoteCheck.requireKept(source)
        var copier = BlockCopier(source: source, out: Array(target.bytes[..<footerAddress(target)]))
        let sourceAddresses = try pageAddresses(source)
        // The new page number, from 1, of each copied page's `PAGEID`; a page with a new id takes no link along.
        var moved: [String: Int] = [:]
        for (offset, page) in pages.enumerated() where newIDs == nil {
            if let id = source.pages[page].metadata["PAGEID"] { moved[id] = index + offset + 1 }
        }
        var added: [Int] = []
        for (offset, page) in pages.enumerated() {
            let id = newIDs.map { ["PAGEID": $0[offset]] } ?? [:]
            added.append(try copier.page(at: sourceAddresses[page], replacing: id))
        }
        let copied = try copiedPairs(source, pages: pages, into: target, at: index, moved: moved, copier: &copier)
        var addresses = try pageAddresses(target)
        addresses.insert(contentsOf: added, at: index)
        var pairs = try pageListPairs(target, addresses: addresses) { pair, number in
            [renumbered(pair, to: number > index ? number + pages.count : number)]
        }
        for pair in copied { pairs = inserting(pairs, pair) }
        // A template's picture under its `STYLE_` key, where `target` has none of that name.
        for pair in source.footer.pairs where pair.key.hasPrefix("STYLE_") && target.footer[pair.key] == nil {
            guard let address = Metadata.address(text: pair.value), let copy = copier.copied[address] else { continue }
            pairs.append(Metadata.Pair(key: pair.key, value: String(copy)))
        }
        let written = try withFooter(target, prefix: copier.out, pairs: pairs)
        return try transferProved(written, from: source, pages: pages, into: target, at: index, newIDs: newIDs)
    }

    /// The footer pairs of the Headings, keywords and links of `pages` of `source`, each block copied by `copier`,
    /// at their pages from `index` on; a link between two of them leads to the copy (`linkTarget`).
    static func copiedPairs(
        _ source: NoteFile, pages: [Int], into target: NoteFile, at index: Int, moved: [String: Int],
        copier: inout BlockCopier
    ) throws -> [Metadata.Pair] {
        var copied: [Metadata.Pair] = []
        for (offset, page) in pages.enumerated() {
            for pair in source.footer.pairs {
                guard let found = pageKeyNumber(pair.key), found.1 == page + 1, found.0 != linkInPrefix,
                    let inner = footerBlockKeys[found.0], let address = Metadata.address(text: pair.value)
                else { continue }
                var link: [String: String] = [:]
                if found.0 == linkOutPrefix {
                    link = try linkTarget(source, at: address, moved: moved, into: target) ?? [:]
                }
                let block = try copier.metadata(at: address, blocks: [inner], replacing: link)
                copied.append(renumbered(Metadata.Pair(key: pair.key, value: String(block)), to: index + offset + 1))
            }
        }
        return copied
    }

    /// `written`, once it holds `target` whole, with each of `pages` of `source` at `index` on, the same but for
    /// the addresses of its blocks and the new id `newIDs` gives it, and reads back.
    static func transferProved(
        _ written: [UInt8], from source: NoteFile, pages: [Int], into target: NoteFile, at index: Int,
        newIDs: [String]? = nil
    ) throws -> [UInt8] {
        var order: [Int?] = Array(target.pages.indices)
        order.insert(contentsOf: [Int?](repeating: nil, count: pages.count), at: index)
        let proved = try NoteCheck.proved(written, from: target, order: order)
        let after = try NoteFile(bytes: proved)
        let unproved = try pages.indices.first { offset in
            if let newIDs, after.pages[index + offset].metadata["PAGEID"] != newIDs[offset] { return true }
            return try copyUnproved(source, page: pages[offset], after, page: index + offset, newID: newIDs != nil)
        }
        if let offset = unproved {
            throw NoteFormatError.badPageList("page \(pages[offset] + 1) does not read back the same in the new note")
        }
        if let found = NoteCheck.problem(in: after) {
            throw NoteFormatError.badPageList("the new note does not read back: \(found)")
        }
        return proved
    }

    /// The links of `file` with one end on pages `pages` (from 0) and the other on a page of `file` that is
    /// not: what a copy or a move of those pages alone leaves leading to a page in the other note.
    public static func linksLeaving(_ file: NoteFile, pages: Set<Int>) throws -> [PageLink] {
        let ids = Dictionary(
            file.pages.enumerated().compactMap { page in page.element.metadata["PAGEID"].map { ($0, page.offset) } },
            uniquingKeysWith: { first, _ in first })
        return try file.footer.pairs.compactMap { pair -> PageLink? in
            guard let (prefix, number) = pageKeyNumber(pair.key), prefix == linkOutPrefix,
                let address = Metadata.address(text: pair.value)
            else { return nil }
            let link = try NoteFile.metadata(file.bytes, at: address)
            guard link["LINKTYPE"] == linkToPage, let id = link["PAGEID"], let leads = ids[id],
                pages.contains(number - 1) != pages.contains(leads)
            else { return nil }
            return PageLink(page: number - 1, box: try linkBox(link, at: address))
        }
    }

    static func linkBox(_ link: Metadata, at address: Int) throws -> PageRect {
        let rect = (link["LINKRECTORI"] ?? link["LINKRECT"])?.split(separator: ",").compactMap { Int($0) }
        guard let rect, rect.count == linkBoxFields else {
            throw NoteFormatError.badFooter("the link at byte \(address) has no box")
        }
        return PageRect(x: rect[0], y: rect[1], width: rect[2], height: rect[3])
    }

    /// The new fields of the link at `address` of `source` when it leads to a page the copy takes along: the note
    /// is `target` and the page its new number. Nil for a link that leads elsewhere, which stays as it is.
    static func linkTarget(
        _ source: NoteFile, at address: Int, moved: [String: Int], into target: NoteFile
    ) throws -> [String: String]? {
        let link = try NoteFile.metadata(source.bytes, at: address)
        guard link["LINKTYPE"] == linkToPage, link["LINKFILEID"] == source.header["FILE_ID"],
            let id = link["PAGEID"], let number = moved[id], let file = target.header["FILE_ID"]
        else { return nil }
        return ["LINKFILEID": file, "OBJPAGE": String(number)]
    }

    /// Whether page `copy` of `after` differs from page `page` of `source` in anything but the addresses of its
    /// blocks: every block it names, its layers' pictures, its elements, its Headings' and keywords' blocks and
    /// pictures, and its links but the note and page they lead to (`linkTargetKeys`).
    /// With `newID`, the page's `PAGEID` may differ too.
    static func copyUnproved(
        _ source: NoteFile, page: Int, _ after: NoteFile, page copy: Int, newID: Bool = false
    ) throws -> Bool {
        let (old, new) = (source.pages[page].metadata, after.pages[copy].metadata)
        guard
            try sameBlocks(
                old, in: source, new, in: after, raw: pageRawBlockKeys, nested: NoteFile.layerKeys,
                except: newID ? ["PAGEID"] : [])
        else { return true }
        guard try source.elements(page: page) == after.elements(page: copy) else { return true }
        let keyed = { (file: NoteFile, number: Int) in
            file.footer.pairs.filter { pageKeyNumber($0.key)?.1 == number && pageKeyNumber($0.key)?.0 != linkInPrefix }
        }
        let (was, now) = (keyed(source, page + 1), keyed(after, copy + 1))
        guard was.count == now.count else { return true }
        for (one, other) in zip(was, now) {
            guard let (prefix, _) = pageKeyNumber(one.key), let inner = footerBlockKeys[prefix],
                one.key.dropFirst(prefix.count + pageNumberDigits)
                    == other.key.dropFirst(prefix.count + pageNumberDigits),
                let a = Metadata.address(text: one.value), let b = Metadata.address(text: other.value)
            else { return true }
            let except = prefix == linkOutPrefix ? linkTargetKeys : []
            guard
                try sameBlocks(
                    NoteFile.metadata(source.bytes, at: a), in: source, NoteFile.metadata(after.bytes, at: b),
                    in: after,
                    raw: [inner], nested: [], except: except)
            else { return true }
        }
        return false
    }

    /// Whether two metadata blocks hold the same pairs, where the raw blocks `raw` name hold the same bytes and the
    /// metadata blocks `nested` name hold the same layer: only the addresses differ, and the values `except` names.
    static func sameBlocks(
        _ one: Metadata, in first: NoteFile, _ other: Metadata, in second: NoteFile, raw: [String], nested: [String],
        except: Set<String> = []
    ) throws -> Bool {
        guard one.pairs.map(\.key) == other.pairs.map(\.key) else { return false }
        for (a, b) in zip(one.pairs, other.pairs) where !except.contains(a.key) {
            let isRaw = raw.contains(a.key)
            guard isRaw || nested.contains(a.key) else {
                guard a.value == b.value else { return false }
                continue
            }
            let (x, y) = (Metadata.address(text: a.value) ?? 0, Metadata.address(text: b.value) ?? 0)
            guard (x == 0) == (y == 0) else { return false }
            guard x != 0 else { continue }
            if isRaw {
                guard try first.block(at: x) == second.block(at: y) else { return false }
            } else {
                guard
                    try sameBlocks(
                        NoteFile.metadata(first.bytes, at: x), in: first, NoteFile.metadata(second.bytes, at: y),
                        in: second, raw: layerBlockKeys, nested: [])
                else { return false }
            }
        }
        return true
    }
}

/// Copies blocks of `source` to the end of `out`, each once: a block two pages share stays one block.
struct BlockCopier {
    let source: NoteFile
    var out: [UInt8]
    /// The new address of each block of `source` copied so far, by its old one.
    var copied: [Int: Int] = [:]

    /// The raw block at `address`, copied; 0 stays 0.
    mutating func raw(at address: Int) throws -> Int {
        guard address != 0 else { return 0 }
        if let done = copied[address] { return done }
        let block = Array(try source.block(at: address))
        let new = out.count
        out += NoteWriter.lengthPrefixed(block)
        copied[address] = new
        return new
    }

    /// The metadata block at `address`, copied after the raw blocks `blocks` names and the layers `layers` names,
    /// each value of `replacing` in place of its key's.
    mutating func metadata(
        at address: Int, blocks: [String], layers: [String] = [], replacing: [String: String] = [:]
    ) throws -> Int {
        guard address != 0 else { return 0 }
        if replacing.isEmpty, let done = copied[address] { return done }
        var pairs: [Metadata.Pair] = []
        for pair in try NoteFile.metadata(source.bytes, at: address).pairs {
            if let value = replacing[pair.key] {
                pairs.append(Metadata.Pair(key: pair.key, value: value))
            } else if blocks.contains(pair.key), let inner = Metadata.address(text: pair.value), inner != 0 {
                pairs.append(Metadata.Pair(key: pair.key, value: String(try raw(at: inner))))
            } else if layers.contains(pair.key), let inner = Metadata.address(text: pair.value), inner != 0 {
                let layer = try metadata(at: inner, blocks: NoteWriter.layerBlockKeys)
                pairs.append(Metadata.Pair(key: pair.key, value: String(layer)))
            } else {
                pairs.append(pair)
            }
        }
        let new = out.count
        out += NoteWriter.lengthPrefixed(NoteWriter.text(pairs))
        if replacing.isEmpty { copied[address] = new }
        return new
    }

    /// The page block at `address`, copied after its layers and the blocks it names.
    mutating func page(at address: Int, replacing: [String: String] = [:]) throws -> Int {
        try metadata(at: address, blocks: NoteWriter.pageRawBlockKeys, layers: NoteFile.layerKeys, replacing: replacing)
    }
}

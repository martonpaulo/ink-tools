// A page's template changed by the Mac (#337, route B): the page block's `PAGESTYLE`,
// `PAGESTYLEMD5` and `BGLAYER` point at another page's stored background. Measured on the Manta
// on 2026-11-27 (`docs/supernote.md` › Note file format): the page keeps its `PAGEID`, its layers
// and its elements byte-equal, and opens with the new template.

extension NoteWriter {
    /// The page block keys that name a page's template and its background.
    static let styleKeys = ["PAGESTYLE", "PAGESTYLEMD5", "BGLAYER"]

    /// Points each of `pages` (from 0) at the template of page `source`: a new page block per page
    /// with `source`'s `PAGESTYLE`, `PAGESTYLEMD5` and `BGLAYER`, every other byte kept. With
    /// `droppingSource`, `source` must be the last page, a scratch page the tablet added to store
    /// the template's background, and it leaves the footer; its blocks stay in the file unread,
    /// as a replaced page's do.
    public static func changeStyle(
        _ file: NoteFile, pages: [Int], like source: Int, droppingSource: Bool = false
    ) throws -> [UInt8] {
        guard file.pages.indices.contains(source) else { throw NoteFormatError.badPage(source) }
        if let page = pages.first(where: { !file.pages.indices.contains($0) || $0 == source }) {
            throw NoteFormatError.badPage(page)
        }
        guard !droppingSource || source == file.pages.count - 1 else { throw NoteFormatError.badPage(source) }
        let values = try styleKeys.map { key in
            guard let value = file.pages[source].metadata[key] else {
                throw NoteFormatError.badFooter("page \(source + 1) has no \(key)")
            }
            return (key, value)
        }
        let addresses = try pageAddresses(file)
        var out = Array(file.bytes[..<footerAddress(file)])
        var moved: [Int: Int] = [:]
        for index in Set(pages).sorted() {
            var text = Array(try file.block(at: addresses[index]))
            for (key, value) in values {
                text = try replacing(key, with: value, in: text, block: addresses[index])
            }
            moved[index + 1] = out.count
            out += lengthPrefixed(text)
        }
        let pairs = file.footer.pairs.compactMap { pair -> Metadata.Pair? in
            guard let number = pageNumber(of: pair.key) else { return pair }
            if droppingSource, number == source + 1 { return nil }
            return moved[number].map { Metadata.Pair(key: pair.key, value: String($0)) } ?? pair
        }.map { pair in
            // `DIRTY` counts the page saves appended since the tablet last compacted the note, one
            // per page, as `replaceLayer` counts them.
            guard pair.key == dirtyKey, let count = Int(pair.value) else { return pair }
            return Metadata.Pair(key: pair.key, value: String(count + moved.count))
        }
        return try withFooter(file, prefix: out, pairs: pairs)
    }
}

// The pages that differ between two copies of one note, changed on both sides (#909), each with the kinds
// of its change, so a person sees what differs before choosing a copy.
import PortableFoundation

/// What differs on one page between two copies of a note.
public struct PageDifference: Sendable, Equatable {
    /// A kind of change, in the order a person reads them.
    public enum Kind: String, Sendable, Equatable, CaseIterable {
        /// The page is in the first copy only.
        case onlyFirst
        /// The page is in the second copy only.
        case onlySecond
        /// The page is in both, in another place among the pages both hold.
        case moved
        /// Its ink, pictures or shapes: a layer's picture or the page's elements.
        case ink
        /// Its typed text boxes.
        case text
        /// Its Headings, keywords or links.
        case marks
        /// Its template.
        case template
        /// Its orientation, portrait or landscape.
        case orientation
        /// The handwriting the tablet recognized, when nothing else changed.
        case words
    }

    /// The page in the first copy and in the second, from 0; nil where the copy has none.
    public let first: Int?
    public let second: Int?
    public let kinds: [Kind]

    public init(first: Int?, second: Int?, kinds: [Kind]) {
        self.first = first
        self.second = second
        self.kinds = kinds
    }
}

extension NoteDiff {
    /// The page metadata keys whose change is a template's.
    static let templateKeys = ["PAGESTYLE", "PAGESTYLEMD5"]

    /// Every page that differs between `first` and `second`, pages found by their `PAGEID`: those of `first` in
    /// its order, then those only `second` holds. A page alike in both is left out, and so is a change of the
    /// page's other details alone, which the tablet's own save rewrites (#263). A page with no `PAGEID` is found
    /// by nothing, so it is in one copy only.
    public static func differences(_ first: NoteFile, _ second: NoteFile) -> [PageDifference] {
        let secondIndex = pageIndex(second)
        let pairs: [(Int, Int?)] = first.pages.indices.map { index in
            (index, first.pages[index].metadata["PAGEID"].flatMap { secondIndex[$0] })
        }
        let moved = movedPages(pairs.compactMap { pair in pair.1.map { (pair.0, $0) } })
        var found = Set<Int>()
        var differences: [PageDifference] = []
        for (index, other) in pairs {
            guard let other else {
                differences.append(PageDifference(first: index, second: nil, kinds: [.onlyFirst]))
                continue
            }
            found.insert(other)
            var kinds = changes(first, page: index, second, page: other)
            if moved.contains(index) { kinds.insert(.moved, at: 0) }
            if !kinds.isEmpty { differences.append(PageDifference(first: index, second: other, kinds: kinds)) }
        }
        for index in second.pages.indices where !found.contains(index) {
            differences.append(PageDifference(first: nil, second: index, kinds: [.onlySecond]))
        }
        return differences
    }

    /// The pages of the first copy, among `pairs` (a page of the first, its place in the second), that left the
    /// order: all but the longest run both copies hold in the same order, so one page moved names that page alone.
    static func movedPages(_ pairs: [(Int, Int)]) -> Set<Int> {
        // The longest increasing run of the second copy's places, by patience sorting.
        var tails: [Int] = []
        var previous = [Int?](repeating: nil, count: pairs.count)
        for (offset, pair) in pairs.enumerated() {
            var low = 0
            var high = tails.count
            while low < high {
                let middle = (low + high) / 2
                if pairs[tails[middle]].1 < pair.1 { low = middle + 1 } else { high = middle }
            }
            previous[offset] = low > 0 ? tails[low - 1] : nil
            if low == tails.count { tails.append(offset) } else { tails[low] = offset }
        }
        var kept = Set<Int>()
        var step = tails.last
        while let offset = step {
            kept.insert(offset)
            step = previous[offset]
        }
        return Set(pairs.indices.filter { !kept.contains($0) }.map { pairs[$0].0 })
    }

    /// The kinds of change of page `one` of `first` against page `other` of `second`, the same page.
    static func changes(_ first: NoteFile, page one: Int, _ second: NoteFile, page other: Int) -> [PageDifference.Kind]
    {
        let (old, new) = (first.pages[one], second.pages[other])
        let sameBlock = { (key: String) in
            block(first, old.metadata.address(key)) == block(second, new.metadata.address(key))
        }
        let layers = NoteFile.layerKeys.contains { key in
            block(first, old.layers.first { $0.key == key }?.bitmapAddress)
                != block(second, new.layers.first { $0.key == key }?.bitmapAddress)
        }
        var kinds: [PageDifference.Kind] = []
        if layers || !sameBlock("TOTALPATH") { kinds.append(.ink) }
        if !sameBlock("PAGETEXTBOX") { kinds.append(.text) }
        if marks(first, page: one) != marks(second, page: other) { kinds.append(.marks) }
        if templateKeys.contains(where: { old.metadata[$0] != new.metadata[$0] }) { kinds.append(.template) }
        if old.isHorizontal != new.isHorizontal { kinds.append(.orientation) }
        if kinds.isEmpty, !sameBlock("RECOGNTEXT") || !sameBlock("RECOGNFILE") { kinds.append(.words) }
        return kinds
    }

    /// The Headings, keywords and links of page `index` (from 0): each key but its page number, with the bytes
    /// of the block it names and of that block's own raw block, so only their addresses may differ.
    static func marks(_ file: NoteFile, page index: Int) -> [String] {
        file.footer.pairs.compactMap { pair in
            guard let (prefix, number) = NoteWriter.pageKeyNumber(pair.key), number == index + 1 else { return nil }
            let key = prefix + pair.key.dropFirst(prefix.count + NoteWriter.pageNumberDigits)
            guard let address = Metadata.address(text: pair.value), address != 0,
                let mark = try? NoteFile.metadata(file.bytes, at: address)
            else { return key }
            let inner = NoteWriter.footerBlockKeys[prefix]
            let fields = mark.pairs.filter { $0.key != inner }.map { "\($0.key)=\($0.value)" }
            let raw = inner.flatMap { block(file, mark.address($0)) }.map { Array($0).description } ?? ""
            return ([key] + fields + [raw]).joined(separator: "|")
        }.sorted()
    }
}

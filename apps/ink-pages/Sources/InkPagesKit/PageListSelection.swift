// Which pages the browser extension's page list selects (#920): a click selects one page, Shift adds the pages
// between it and the anchor, and the platform's key (Command on a Mac, Control elsewhere) adds or takes one. Pure, so
// the page asks the reader and writes no rule of its own, as for a selection of elements (#898).
import PortableFoundation

/// How a press in the page list changes its selection.
public enum PagePick: String, Sendable, Equatable, Codable, CaseIterable {
    /// A click or an arrow key with no key held: that page alone, which becomes the anchor.
    case only
    /// Shift held: every page from the anchor to this one, and only those; the anchor stays.
    case range
    /// The platform's key held: this page added, or taken out when it was selected; it becomes the anchor.
    case toggle
    /// Select All in the list: every page, the anchor kept.
    case all
}

/// The pages the page list selects in a note of `pageCount` pages, lowest first, and the anchor a Shift press counts
/// from. A page outside the note is never selected.
public struct PageListSelection: Sendable, Equatable, Codable {
    public let pageCount: Int
    public private(set) var pages: [Int]
    public private(set) var anchor: Int?

    public init(pageCount: Int, pages: [Int] = [], anchor: Int? = nil) {
        let count = max(pageCount, 0)
        self.pageCount = count
        self.pages = Set(pages.filter { (0..<count).contains($0) }).sorted()
        self.anchor = anchor.flatMap { (0..<count).contains($0) ? $0 : nil }
    }

    /// Changes the selection as `pick` on `page` asks; a page outside the note changes nothing, but for `all`, which
    /// needs none.
    public mutating func pick(_ pick: PagePick, page: Int?) {
        if pick == .all {
            pages = Array(0..<pageCount)
            return
        }
        guard let page, (0..<pageCount).contains(page) else { return }
        switch pick {
        case .only:
            pages = [page]
            anchor = page
        case .range:
            let from = anchor ?? page
            pages = Array(min(from, page)...max(from, page))
            anchor = from
        case .toggle:
            pages = pages.contains(page) ? pages.filter { $0 != page } : (pages + [page]).sorted()
            anchor = page
        case .all:
            break
        }
    }

    /// Whether a page command acts on several pages: more than one is selected.
    public var isMany: Bool { pages.count > 1 }
}

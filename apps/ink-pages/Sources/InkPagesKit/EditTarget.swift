// What an edit is aimed at, by identifiers that do not shift (#892): a page by its `PAGEID` and an element
// by its box, the rule `retargeted` follows (#317). A selection and an open dialog keep a target, never a
// page number; the waiting edit keeps it until it is sent, and the place is found again only then, on the
// note as it is at that moment. Pure: the outline comes from whoever reads the note.
import PortableFoundation

/// The page and the elements an edit was made on, by their identifiers.
public struct EditTarget: Sendable, Equatable, Codable {
    /// The page's `PAGEID`; nil for the place after the last page, where a page added at the end goes.
    public let page: String?
    /// The box of each element, in page pixels, in the edit's own order.
    public let elements: [EditRect]

    public init(page: String?, elements: [EditRect]) {
        self.page = page
        self.elements = elements
    }

    private enum CodingKeys: String, CodingKey {
        case page, elements
    }

    /// Writes the place at the end as `"page": null`, never as no key, so the extension's check of a target
    /// sees the same two keys on every one.
    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(page, forKey: .page)
        try container.encode(elements, forKey: .elements)
    }
}

/// Where a target is on a note now, or the part of it that is no longer there.
public enum EditAim: Sendable, Equatable {
    /// The page's place from 0, and each element's number from 1, in the target's order.
    case aimed(page: Int, elements: [Int])
    /// The edit is not sent: its page, or one of its elements, cannot be found exactly once.
    case missing(Missing)

    public enum Missing: String, Sendable, Equatable {
        case page, element
    }
}

extension NoteOutline {
    /// The target of the page at `page`, from 0, and of its elements numbered from 1; nil when the page has
    /// no `PAGEID`, or an element is not on it or shares its box with another, so no one element is named.
    public func target(page: Int, elements: [Int]) -> EditTarget? {
        if page == pages.count {
            return elements.isEmpty ? EditTarget(page: nil, elements: []) : nil
        }
        guard pages.indices.contains(page), let id = pages[page].id else { return nil }
        let boxes = elements.compactMap { number in
            pages[page].boxes[number].flatMap { box in pages[page].number(of: box) == number ? box : nil }
        }
        return boxes.count == elements.count ? EditTarget(page: id, elements: boxes) : nil
    }

    /// Where `target` is on this note: its page by id, each element by its box on that page, found once.
    public func aim(_ target: EditTarget) -> EditAim {
        guard let id = target.page else {
            return target.elements.isEmpty ? .aimed(page: pages.count, elements: []) : .missing(.element)
        }
        guard let page = place(of: id) else { return .missing(.page) }
        let numbers = target.elements.compactMap(pages[page].number(of:))
        return numbers.count == target.elements.count ? .aimed(page: page, elements: numbers) : .missing(.element)
    }
}

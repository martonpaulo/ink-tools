// Re-targeting an edit when the tablet's note moved on (#317): an operation names pages by place
// and elements by their numbers on the page, both of which shift when the owner writes on the
// tablet after the Mac's copy was read. Pure: the outlines come from the app layer, which reads
// the notes.
import PortableFoundation

/// A note's pages as a re-target reads them: each page's `PAGEID` and the box of each element by
/// its number on the page, from 1: the tablet's number, which the record stores (`PageElement.record`, #471).
public struct NoteOutline: Sendable, Equatable {
    public struct Page: Sendable, Equatable {
        /// nil for a page with no `PAGEID`, which is never found in another note.
        public let id: String?
        public let boxes: [Int: EditRect]
        /// The page's `PAGESTYLE`, which a template change reads (#337); nil with none.
        public let style: String?

        public init(id: String?, boxes: [Int: EditRect], style: String? = nil) {
            self.id = id
            self.boxes = boxes
            self.style = style
        }

        /// The number of the element whose box is `box`, when exactly one element of the page has it.
        func number(of box: EditRect) -> Int? {
            let found = boxes.filter { $0.value == box }
            return found.count == 1 ? found.first?.key : nil
        }

        /// Whether every element of the page was on `older`, by its box, so a removal of the page takes
        /// out nothing the person has not seen go (#889).
        func holdsNothingNew(since older: Page) -> Bool {
            var left = Array(older.boxes.values)
            return boxes.values.allSatisfy { box in
                guard let index = left.firstIndex(of: box) else { return false }
                left.remove(at: index)
                return true
            }
        }
    }

    public let pages: [Page]

    public init(pages: [Page]) {
        self.pages = pages
    }

    /// The place of the page with `id`, from 0; nil when the note has none.
    func place(of id: String?) -> Int? {
        guard let id else { return nil }
        return pages.firstIndex { $0.id == id }
    }
}

extension NoteOutline {
    /// The outline with the pages in the order `operation` leaves them, so an edit drawn after it, on
    /// the same copy, names the page the person saw (#889). A page it adds has no id to follow.
    func moved(by operation: TabletOperation) -> NoteOutline {
        var pages = pages
        switch operation.change {
        case .movePage(let from, let to):
            guard pages.indices.contains(from), pages.indices.contains(to) else { return self }
            pages.insert(pages.remove(at: from), at: to)
        case .insertPage:
            guard (0...pages.count).contains(operation.page) else { return self }
            pages.insert(Page(id: nil, boxes: [:]), at: operation.page)
        case .removePages(let gone):
            pages = pages.indices.filter { !gone.contains($0) }.map { pages[$0] }
        default: return self
        }
        return NoteOutline(pages: pages)
    }
}

extension TabletOperation {
    /// This operation, made on `base`, aimed at the same pages and elements of `current`, the note
    /// as the tablet holds it now; nil when a target cannot be found exactly once, so the caller
    /// keeps both copies instead of guessing. A page is found by its id; an element by its box,
    /// which must be on the same page of `current` once and only once.
    public func retargeted(base: NoteOutline, current: NoteOutline) -> TabletOperation? {
        // A place at the end of the note has no page id to follow: it stays at the end.
        func place(_ old: Int) -> Int? {
            if old == base.pages.count { return current.pages.count }
            return base.pages.indices.contains(old) ? current.place(of: base.pages[old].id) : nil
        }
        func number(_ newPage: Int, _ old: Int) -> Int? {
            guard base.pages.indices.contains(page), current.pages.indices.contains(newPage),
                let box = base.pages[page].boxes[old]
            else { return nil }
            return current.pages[newPage].number(of: box)
        }
        guard let newPage = place(page) else { return nil }
        let change: Change
        switch self.change {
        case .restoreBackup:
            // Never written over a newer note: the caller keeps it as the conflict note.
            return nil
        case .movePage(let from, let to):
            guard let newFrom = place(from), let newTo = place(to) else { return nil }
            change = .movePage(from: newFrom, to: newTo)
        case .deleteKeyword:
            // shortcut: the outline holds no keywords, so a removal on a newer note is kept in the
            // conflict note; follow it by its text once the outline reads keywords.
            return nil
        case .insertText, .insertPicture, .insertElements, .insertPage, .insertKeyword:
            change = self.change
        case .removePages(let pages):
            let places = pages.compactMap(place)
            guard places.count == pages.count,
                zip(pages, places).allSatisfy({ current.pages[$1].holdsNothingNew(since: base.pages[$0]) })
            else { return nil }
            change = .removePages(places.sorted())
        case .changeTemplate(let pages, let template, _):
            let places = pages.compactMap(place)
            guard places.count == pages.count else { return nil }
            change = .changeTemplate(pages: places.sorted(), template: template)
        case .deleteElements(let numbers):
            let found = numbers.compactMap { number(newPage, $0) }
            guard found.count == numbers.count else { return nil }
            change = .deleteElements(found.sorted())
        case .setHeading(let numbers, let level):
            let found = numbers.compactMap { number(newPage, $0) }
            guard found.count == numbers.count else { return nil }
            change = .setHeading(found.sorted(), level: level)
        case .restyleElements(let numbers, let penColor, let thickness):
            let found = numbers.compactMap { number(newPage, $0) }
            guard found.count == numbers.count else { return nil }
            change = .restyleElements(found.sorted(), penColor: penColor, thickness: thickness)
        case .replaceElements(let numbers, let elements):
            let found = numbers.compactMap { number(newPage, $0) }
            guard found.count == numbers.count else { return nil }
            change = .replaceElements(found.sorted(), with: elements)
        case .editText(let old, let rect, let text, let fontSize):
            guard let found = number(newPage, old) else { return nil }
            change = .editText(number: found, rect: rect, text: text, fontSize: fontSize)
        case .placeElements(let placements):
            let found = placements.compactMap { placement in
                number(newPage, placement.number).map { ElementPlacement(number: $0, rect: placement.rect) }
            }
            guard found.count == placements.count else { return nil }
            change = .placeElements(found)
        case .transformElements(let targets):
            let found = targets.compactMap { target -> TransformTarget? in
                switch target {
                case .strokes(let numbers, let matrix):
                    let mapped = numbers.compactMap { number(newPage, $0) }
                    return mapped.count == numbers.count ? .strokes(mapped, matrix) : nil
                case .textBox(let old, let rect):
                    return number(newPage, old).map { .textBox(number: $0, rect: rect) }
                case .picture(let old, let rect, let file):
                    return number(newPage, old).map { .picture(number: $0, rect: rect, file: file) }
                }
            }
            guard found.count == targets.count else { return nil }
            change = .transformElements(found)
        }
        return TabletOperation(note: note, baseHash: baseHash, page: newPage, change: change, key: key)
    }
}

/// The name of the copy kept beside a note when an edit cannot be re-targeted (#317).
public enum ConflictName {
    /// `<folder>/<name> conflict <yyyy-MM-dd HH.mm.ss>.note`, in the Mac's time zone; ` <copy>` after the
    /// time when the names before it are taken.
    public static func path(for note: String, at date: Date, copy: Int = 1, timeZone: TimeZone = .current) -> String {
        let moment = date.formatted(
            Date.ISO8601FormatStyle(dateTimeSeparator: .space, timeZone: timeZone)
                .year().month().day().time(includingFractionalSeconds: false)
        )
        .replacingOccurrences(of: ":", with: ".")
        let stem = note.hasSuffix(".note") ? String(note.dropLast(".note".count)) : note
        return "\(stem) conflict \(moment)\(copy > 1 ? " \(copy)" : "").note"
    }
}

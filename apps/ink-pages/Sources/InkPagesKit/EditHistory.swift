// Undo and redo of the editor's edits, kept on the Mac per note (#328). Our own model: it names
// no tablet call; the write path (#313) sends what it gives and reports back.
import PortableFoundation

/// One edit of a note. Each kind keeps its inverse; a later edit kind adds its case with its own.
public enum NoteEdit: Sendable, Equatable {
    /// Moves the page at `from` to `to`, both counted from 0, as the tablet's page move does.
    case movePage(from: Int, to: Int)
    /// Adds a page of no ink at `at` (from 0, up to the page count) on a system or note template.
    case insertPage(at: Int, template: String)
    /// Removes the pages at `at`, each from 0, as one edit; never every page of the note.
    case removePages(at: [Int])
    /// Pastes `elements`, already placed on `page`, as new elements: Edit › Paste of elements cut
    /// or copied on any page of any note (#327).
    case pasteElements(page: Int, elements: [HelperElement])
    /// Puts back the pages a removal took out at `at`, with their content: the undo of a removal.
    case restorePages(at: [Int])
    /// Puts the pages at `pages` (each from 0) on `template`, a value as `insertPage` takes it,
    /// as one edit (#337); a page already on it is left out before the edit is made.
    case changeTemplate(pages: [Int], template: String)
    /// Adds a keyword to `page` with the tablet's keyword call (#346): a typed keyword, with no box.
    case insertKeyword(page: Int, text: String)
    /// Removes `page`'s keyword `index`, from 0 in the page's footer order, whose text is `text` (#346).
    case removeKeyword(page: Int, index: Int, text: String)
    /// Puts `page`'s removed keyword back, from the backup kept before the removal's send: the
    /// tablet's call takes no box, so a new keyword would lose the lassoed place (#346).
    case restoreKeywords(page: Int)
    /// Puts `pages` back on the templates they had, from the backup kept before the change's send:
    /// the undo of a template change, whose old background a page may no longer store (#337).
    case restoreTemplates(pages: [Int])
    /// Moves a selection on its page (#325).
    case moveElements(ElementMove)
    /// Inserts a picture, already in Manta greys, at `rect` on `page` (#264).
    case insertPicture(page: Int, file: URL, rect: EditRect)
    /// Inserts a typed text box at `rect` on `page` (#264).
    case insertText(page: Int, text: String, rect: EditRect, fontSize: Int)
    /// Sets a text box's text and font size, its box at `rect` (#264): the edit of a text box,
    /// made on the tablet or on the Mac, by its record on `page`.
    case editText(page: Int, element: MovedElement, text: String, fontSize: Int, rect: EditRect)
    /// Inserts a shape as the tablet's geometry element on `page` (#350).
    case insertShape(page: Int, shape: GeometryShape, penColor: PenTone, penWidth: Int)
    /// Resizes, rotates or flips a selection on its page (#326).
    case transformElements(ElementTransform)
    /// Deletes the selected elements of `page` (#327).
    case deleteElements(page: Int, elements: [MovedElement])
    /// Sets a colour, a width, a line pattern or a fill on selected strokes of a page (#510).
    case restyleElements(Restyle)
    /// Makes elements of `page` a tablet Heading of `level` 1 to 4 (#345).
    case setHeading(page: Int, elements: [MovedElement], level: Int)
    /// Puts `page`'s deleted elements back, from the backup kept before the delete's send: no
    /// tablet operation puts deleted ink back as it was (#327).
    case restoreElements(page: Int)
    /// Puts `page` back as it was before an insert, from the backup kept before its send: the
    /// undo of an insert, whose new element's number is known only on the tablet (#264).
    case revertInsert(page: Int)

    /// The edit that undoes this one.
    public var inverse: NoteEdit {
        switch self {
        case .movePage(let from, let to): .movePage(from: to, to: from)
        case .insertPage(let at, _): .removePages(at: [at])
        case .removePages(let at): .restorePages(at: at)
        case .restorePages(let at): .removePages(at: at)
        case .moveElements(let move): .moveElements(move.inverse)
        case .insertPicture(let page, _, _), .insertText(let page, _, _, _), .insertShape(let page, _, _, _),
            .pasteElements(let page, _):
            .revertInsert(page: page)
        // An insert undone is done again by Redo, never by this inverse.
        case .revertInsert(let page): .revertInsert(page: page)
        // A matrix inverse would drift by the tablet's whole-pixel rounding: the backup is exact.
        case .transformElements(let transform): .restoreElements(page: transform.page)
        // A level of 0 would remove a Heading, never one the selection already had: the backup is exact.
        case .deleteElements(let page, _), .editText(let page, _, _, _, _), .setHeading(let page, _, _):
            .restoreElements(page: page)
        // The tablet keeps no style to set back, and a pattern's pieces are new numbers: the backup is exact.
        case .restyleElements(let restyle): .restoreElements(page: restyle.page)
        case .restoreElements(let page): .restoreElements(page: page)
        case .changeTemplate(let pages, _): .restoreTemplates(pages: pages)
        // An added keyword's index is known only on the tablet: the backup is exact.
        case .insertKeyword(let page, _): .revertInsert(page: page)
        case .removeKeyword(let page, _, _): .restoreKeywords(page: page)
        case .restoreKeywords(let page): .restoreKeywords(page: page)
        // A change undone is done again by Redo, never by this inverse.
        case .restoreTemplates(let pages): .restoreTemplates(pages: pages)
        }
    }

    /// The page this edit changes, from 0, as the note has it before the edit; with several, the first.
    public var changedPage: Int {
        switch self {
        case .movePage(let from, _): from
        case .insertPage(let at, _): at
        case .removePages(let at), .restorePages(let at), .changeTemplate(let at, _), .restoreTemplates(let at):
            at.min() ?? 0
        case .insertPicture(let page, _, _), .insertText(let page, _, _, _), .insertShape(let page, _, _, _),
            .pasteElements(let page, _), .revertInsert(let page), .deleteElements(let page, _),
            .editText(let page, _, _, _, _), .setHeading(let page, _, _), .restoreElements(let page),
            .insertKeyword(let page, _), .removeKeyword(let page, _, _), .restoreKeywords(let page):
            page
        case .moveElements(let move): move.page
        case .transformElements(let transform): transform.page
        case .restyleElements(let restyle): restyle.page
        }
    }

    /// Where that page is once the edit is done.
    public var changedPageAfter: Int {
        if case .movePage(_, let to) = self { return to }
        return changedPage
    }

    /// Whether this edit puts back a backup, so the editor names the backup its undo restores.
    public var restoresBackup: Bool {
        switch self {
        case .restorePages, .revertInsert, .restoreElements, .restoreTemplates, .restoreKeywords: true
        default: false
        }
    }

    /// Whether the backup kept before this edit's send is what undoes it.
    public var undoneByBackup: Bool {
        switch self {
        case .removePages, .insertPicture, .insertText, .insertShape, .pasteElements, .deleteElements,
            .transformElements, .editText, .changeTemplate, .insertKeyword, .removeKeyword, .restyleElements,
            .setHeading:
            true
        default: false
        }
    }

    /// The id an added or restored page shows until the tablet's copy names it.
    static let newPage = "new"

    /// The page order after this edit, `pages` holding each page's id; nil when the edit does not
    /// fit the note: a page outside it, a move to where the page already is, a page named twice,
    /// or the removal of every page.
    public func apply(to pages: [String]) -> [String]? {
        var changed = pages
        switch self {
        case .movePage(let from, let to):
            guard pages.indices.contains(from), pages.indices.contains(to), from != to else { return nil }
            changed.insert(changed.remove(at: from), at: to)
        case .insertPage(let at, _):
            guard (0...pages.count).contains(at) else { return nil }
            changed.insert(Self.newPage, at: at)
        case .restorePages(let at):
            // Each page goes back at its place in the note before the removal, lowest first.
            guard !at.isEmpty, Set(at).count == at.count else { return nil }
            for index in at.sorted() {
                guard (0...changed.count).contains(index) else { return nil }
                changed.insert(Self.newPage, at: index)
            }
        case .removePages(let at):
            guard !at.isEmpty, Set(at).count == at.count, at.count < pages.count,
                at.allSatisfy(pages.indices.contains)
            else { return nil }
            // Highest first, so each number still names the page it named.
            for index in at.sorted(by: >) { changed.remove(at: index) }
        case .insertKeyword(let page, let text):
            guard pages.indices.contains(page), KeywordText.refusal(text) == nil else { return nil }
        case .removeKeyword(let page, let index, _):
            guard pages.indices.contains(page), index >= 0 else { return nil }
        case .restoreKeywords(let page):
            guard pages.indices.contains(page) else { return nil }
        case .changeTemplate(let at, _), .restoreTemplates(let at):
            guard !at.isEmpty, Set(at).count == at.count, at.allSatisfy(pages.indices.contains) else { return nil }
        case .moveElements(let move):
            // A move keeps the pages; it fits a page of the note and moves something.
            guard pages.indices.contains(move.page), !move.isEmpty else { return nil }
        case .insertPicture(let page, _, _), .insertText(let page, _, _, _), .insertShape(let page, _, _, _),
            .revertInsert(let page), .restoreElements(let page):
            guard pages.indices.contains(page) else { return nil }
        case .deleteElements(let page, let elements), .setHeading(let page, let elements, _):
            guard pages.indices.contains(page), !elements.isEmpty else { return nil }
        case .pasteElements(let page, let elements):
            guard pages.indices.contains(page), !elements.isEmpty else { return nil }
        case .restyleElements(let restyle):
            guard pages.indices.contains(restyle.page), !restyle.drawn.isEmpty else { return nil }
        case .editText(let page, _, let text, _, _):
            guard pages.indices.contains(page), !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                return nil
            }
        case .transformElements(let transform):
            guard pages.indices.contains(transform.page), !transform.isEmpty, transform.refusal == nil else {
                return nil
            }
        }
        return changed
    }

    /// The page move a list's drag makes: `source` dropped before the row `destination`, both
    /// counted from 0 before the row leaves, as SwiftUI's `onMove` counts them; nil when the page
    /// stays where it is.
    public static func pageDrag(_ source: Int, before destination: Int) -> NoteEdit? {
        let to = destination > source ? destination - 1 : destination
        return to == source ? nil : .movePage(from: source, to: to)
    }
}

/// An edit's place in one note's history: a later edit is the greater one.
public struct EditID: Sendable, Hashable, Comparable, Codable {
    let value: Int

    public static func < (first: EditID, second: EditID) -> Bool { first.value < second.value }

    public init(from decoder: any Decoder) throws {
        value = try decoder.singleValueContainer().decode(Int.self)
    }

    init(value: Int) {
        self.value = value
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(value)
    }
}

/// The edits of one open note that Undo takes back, newest last, and the edits undone, the one Redo
/// does again last. An edit keeps its id through every Undo and Redo, so the tablet's answer to any of
/// them finds it (#889). `Edit` is what the editor keeps of each: a `NoteEdit`, or the key of the
/// extension's first edit of it (#314).
public struct EditHistory<Edit: Sendable & Equatable>: Sendable, Equatable {
    struct Entry: Sendable, Equatable {
        let id: EditID
        let edit: Edit
    }

    /// How many edits Undo can take back: as many as the backups kept per note, which an Undo may need,
    /// and as many as `UndoLineage` keeps snapshots for. An older edit leaves the history.
    public static var limit: Int { NoteBackups.standardLimit }

    private(set) var done: [Entry] = []
    private(set) var undone: [Entry] = []
    private var next = 0

    public init() {}

    /// Records a new edit; a new edit empties the redo list, as every Mac app's Undo does. Past `limit`,
    /// the oldest edit leaves.
    @discardableResult
    public mutating func record(_ edit: Edit) -> EditID {
        undone = []
        let id = EditID(value: next)
        next += 1
        done.append(Entry(id: id, edit: edit))
        done.removeFirst(max(done.count - Self.limit, 0))
        return id
    }

    /// Undoes the newest edit: nil with nothing to undo.
    public mutating func undo() -> (id: EditID, edit: Edit)? {
        guard let last = done.popLast() else { return nil }
        undone.append(last)
        return (last.id, last.edit)
    }

    /// Redoes the edit undone last: nil with nothing to redo.
    public mutating func redo() -> (id: EditID, edit: Edit)? {
        guard let last = undone.last else { return nil }
        restore(last.id)
        return (last.id, last.edit)
    }

    /// The note still has this edit, as its undo was refused: Undo offers it again, at its place
    /// among the others, and Redo does not, which would send it a second time (#888).
    public mutating func restore(_ id: EditID) {
        guard let index = undone.firstIndex(where: { $0.id == id }) else { return }
        let entry = undone.remove(at: index)
        done.insert(entry, at: done.firstIndex { $0.id > id } ?? done.endIndex)
    }

    /// The note does not have this edit again, as its redo was refused: Redo offers it again, at its
    /// place among the others.
    public mutating func takeBack(_ id: EditID) {
        guard let index = done.firstIndex(where: { $0.id == id }) else { return }
        let entry = done.remove(at: index)
        undone.insert(entry, at: undone.firstIndex { $0.id < id } ?? undone.endIndex)
    }

    /// Neither Undo nor Redo fits this edit: the tablet refused it, kept part of it (#470), or nobody
    /// knows whether the note has it (#888).
    public mutating func forget(_ id: EditID) {
        done.removeAll { $0.id == id }
        undone.removeAll { $0.id == id }
    }

    /// The note refused what gave edit `id` its present state (#314). Its first send, `first`, refused
    /// or kept in part, is forgotten. A refused Undo leaves the edit in the note, so Undo offers it again;
    /// a refused Redo leaves it out, so Redo offers it again.
    public mutating func refused(_ id: EditID, first: Bool) {
        if first {
            forget(id)
        } else if isUndone(id) {
            restore(id)
        } else {
            takeBack(id)
        }
    }

    /// Whether this edit is undone, for Redo to do again.
    public func isUndone(_ id: EditID) -> Bool { undone.contains { $0.id == id } }

    /// The id of `edit` in the history; nil once it left.
    public func id(of edit: Edit) -> EditID? { (done + undone).first { $0.edit == edit }?.id }

    /// The edit Undo would take back, by its place in the history.
    public var undoID: EditID? { done.last?.id }

    /// The kind of edit Undo would take back, and Redo would do again, for the menu's name.
    public var undoKind: Edit? { done.last?.edit }
    public var redoKind: Edit? { undone.last?.edit }
}

/// The extension keeps a note's history in its database between pages (#314, #890).
extension EditHistory: Codable where Edit: Codable {}

extension EditHistory.Entry: Codable where Edit: Codable {}

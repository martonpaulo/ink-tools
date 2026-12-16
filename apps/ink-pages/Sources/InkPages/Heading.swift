import InkPagesKit
import NoteFormat
import SwiftUI

/// Format › Heading 1 to Heading 4 (#345): the selection made a tablet Heading by Device Link's
/// `setHeading`, its band drawn at once over the elements, sent in the background and undone by
/// its backup.
extension EditSession {
    /// Makes the selected `items` of `page` a Heading of `level` 1 to 4. False, with the reason,
    /// when the tablet cannot make one of them.
    /// shortcut: the band is drawn where the Mac's copy puts the elements, not where a move on its
    /// way puts them, as `clipping` reads them.
    @discardableResult
    func heading(_ items: [Selectable], page: Int, level: Int) -> Bool {
        guard canEdit, !items.isEmpty, !pictureOnItsWay(page) else { return false }
        guard !items.contains(where: \.isPicture) else {
            refusal = Copy.headingHoldsPicture
            return false
        }
        // One call names every element: a second one would meet numbers the first one moved (#606).
        guard items.count <= ElementTransform.numbersPerCall else {
            refusal = Copy.headingTooLarge(ElementTransform.numbersPerCall)
            return false
        }
        let records = Set(items.map(\.record))
        let elements = chain(items, page: page).elements
        let image = headingImage(records: records, page: page, level: level)
        guard insert(.setHeading(page: page, elements: elements, level: level), image: image) else { return false }
        if image != nil, let ticket = pending.last?.ticket { lift(page, elements, ticket: ticket) }
        return true
    }

    /// The elements of `records` on their band, where the Mac's copy has them; nil for ink in a
    /// colour no pen has, which cannot be redrawn and stays as it is until the tablet's copy.
    private func headingImage(records: Set<Int>, page: Int, level: Int) -> CGImage? {
        let size = pageSize(page)
        guard let clipping = clipping(records: records, page: page),
            let placed = clipping.placed(at: nil, width: size.width, height: size.height),
            let folder = try? pictureFolder(),
            let change = try? ElementClipping.change(inserting: placed, picturesIn: folder),
            case .insertElements(let drawn) = change
        else { return nil }
        return ClipDrawing.image(of: drawn, heading: level)
    }

    /// Whether `edit` names elements by number on a page whose Heading is on its way: the title
    /// takes a number, so every later one moves (#606). Sets the refusal.
    func headingHolds(_ edit: NoteEdit) -> Bool {
        let page: Int
        switch edit {
        case .moveElements(let move): page = move.page
        case .transformElements(let transform): page = transform.page
        case .restyleElements(let restyle): page = restyle.page
        case .deleteElements(let named, _), .editText(let named, _, _, _, _), .setHeading(let named, _, _):
            page = named
        default: return false
        }
        guard headingWaiting(on: page) else { return false }
        refusal = Copy.headingOnItsWay
        return true
    }

    /// Whether a Heading is on its way to `page`; with none, any page.
    func headingWaiting(on page: Int? = nil) -> Bool {
        pending.contains { waiting in
            guard case .setHeading(let named, _, _) = waiting.edit else { return false }
            return page == nil || page == named
        }
    }
}

/// What a menu command on the selection reads of the focused window: the selection on its own
/// page, as Edit Text Box takes it.
struct FocusedSelection: DynamicProperty {
    @FocusedValue(\.editSession) var editor
    @FocusedValue(\.notePlace) var place
    @FocusedValue(\.pageViewer) var viewer: PageViewer?
    @FocusedValue(\.pageImages) private var pages

    var selected: (page: Int, items: [Selectable])? {
        pages.flatMap { viewer?.selected(in: $0, on: viewer?.selection.page) }
    }
}

/// Format › Heading 1 to Heading 4.
struct HeadingCommands: View {
    /// The levels of the tablet's own Heading buttons (#252).
    private static let levels = 1...4

    private var focus = FocusedSelection()

    var body: some View {
        let (editor, viewer, selected) = (focus.editor, focus.viewer, focus.selected)
        ForEach(Self.levels, id: \.self) { level in
            Button(Copy.headingLevel(level)) {
                guard let editor, let selected else { return }
                // The title moves the page's element numbers, so the selection goes (#606).
                if editor.heading(selected.items, page: selected.page, level: level) { viewer?.selection.clear() }
            }
            .disabled(editor?.canEdit != true || selected == nil || viewer?.textDraft != nil)
            .help(editor.whyOff(at: focus.place) ?? "")
        }
    }
}

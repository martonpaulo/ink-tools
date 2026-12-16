import InkPagesKit
import NoteFormat
import SwiftUI

/// Edit › Duplicate (#335): the selection again, `pasteOffset` down and right, inserted through
/// the same edit as a paste, so it is drawn at once, sent in the background and undone by its
/// backup. The copy is selected once the tablet holds it.
extension EditSession {
    /// A copy on its way to the tablet: what the next Duplicate repeats before the note holds it.
    struct CopyOnItsWay: Equatable {
        let ticket: Int
        let page: Int
        let clipping: ElementClipping
    }

    /// A copy the note now holds: its elements' record numbers, for the window to select.
    struct CopyLanded: Equatable {
        let page: Int
        let records: Set<Int>
    }

    /// The newest copy while its send is on the way.
    var duplicateOnItsWay: CopyOnItsWay? {
        lastCopy.flatMap { copy in drawnEdits.contains { $0.ticket == copy.ticket } ? copy : nil }
    }

    /// Duplicates the elements `records` of `page`; with none, the copy still on its way to that
    /// page, one step further. False, with the reason, when nothing can be duplicated.
    @discardableResult
    func duplicate(records: Set<Int>, page: Int) -> Bool {
        guard canEdit else { return false }
        let onItsWay = duplicateOnItsWay.flatMap { $0.page == page ? $0.clipping : nil }
        guard let source = records.isEmpty ? onItsWay : clipping(records: records, page: page) else {
            refusal = Copy.cannotDuplicate
            return false
        }
        do {
            let placed = try placed(source, page: page, at: nil)
            let from = ElementClipping.Source(note: tabletPath, page: page)
            guard let next = ElementClipping(placed, from: from), try insert(placed, page: page),
                let sent = pending.last
            else { return false }
            lastCopy = CopyOnItsWay(ticket: sent.ticket, page: page, clipping: next)
            duplicates.append(sent.edit)
            return true
        } catch let refused as PasteRefusal {
            refusal = Copy.refusal(refused)
        } catch {
            refusal = Copy.cannotInsert(error.localizedDescription)
        }
        return false
    }

    /// Whether `edit`, which Undo or Redo names, is one Duplicate made rather than a paste.
    func isDuplicate(_ edit: NoteEdit?) -> Bool {
        edit.map(duplicates.contains) ?? false
    }

    /// Reads the tablet's newer copy after the edit `ticket` applied. When it is the newest
    /// Duplicate and no edit came after it, names the records of its copy.
    func reloadBase(applied ticket: Int, newest: Bool) -> Bool {
        let copy = newest && lastCopy?.ticket == ticket ? lastCopy : nil
        let before = copy.map { records(on: $0.page) } ?? []
        let read = reloadBase()
        // The tablet numbers what it inserts after the page's elements: the new records are the copy.
        if let copy, read {
            let added = records(on: copy.page).subtracting(before).sorted().suffix(copy.clipping.elements.count)
            copyLanded = CopyLanded(page: copy.page, records: Set(added))
        }
        return read
    }

    /// The record numbers of page `index` in the Mac's copy; none when it cannot be read.
    private func records(on index: Int) -> Set<Int> {
        Set(((try? base.elements(page: index)) ?? []).map(\.record))
    }

    /// The copy the window has not selected yet, given once.
    func takeCopyLanded() -> CopyLanded? {
        defer { copyLanded = nil }
        return copyLanded
    }
}

extension PageViewer {
    /// Selects a duplicated copy once its page is read from the newer note, unless the person
    /// selected something else meanwhile.
    func select(_ copy: EditSession.CopyLanded, in pages: PageImages) async {
        await pages.loadElements(copy.page)
        guard selection.isEmpty, let items = pages.selectable(copy.page) else { return }
        selection.selectAll(Set(items.filter { copy.records.contains($0.record) }.map(\.id)), page: copy.page)
    }
}

/// Selects a duplicated copy once the note holds it, when its page is the one in view (#335).
struct SelectsDuplicate: ViewModifier {
    let editor: EditSession?
    let viewer: PageViewer
    let pages: PageImages
    let page: Int?

    func body(content: Content) -> some View {
        content.onChange(of: editor?.copyLanded) {
            if let copy = editor?.takeCopyLanded(), copy.page == page {
                Task { await viewer.select(copy, in: pages) }
            }
        }
    }
}

/// Edit › Duplicate (Command-D).
struct DuplicateCommand: View {
    private var focus = FocusedSelection()

    var body: some View {
        let (editor, viewer, selected) = (focus.editor, focus.viewer, focus.selected)
        let page = selected?.page ?? editor?.duplicateOnItsWay?.page
        Button(Copy.duplicate) {
            guard let editor, let page else { return }
            if editor.duplicate(records: Set(selected?.items.map(\.record) ?? []), page: page) {
                viewer?.selection.clear()
            }
        }
        .keyboardShortcut(MenuKey.duplicate)
        .disabled(editor?.canEdit != true || page == nil || viewer?.textDraft != nil)
    }
}

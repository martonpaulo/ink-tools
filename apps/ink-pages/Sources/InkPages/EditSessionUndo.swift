// Undo and Redo of one note's edits (#889). Each takes back the edit itself, aimed at the note that
// edit left (`UndoLineage`), so what was written on the tablet since stays; each shows the page it
// changed and says so.
import InkPagesKit
import NoteFormat
import SwiftUI

/// The page an Undo or a Redo changed, for the window to show and say aloud.
struct PageTurn: Equatable {
    /// Tells two turns to the same page apart.
    let serial: Int
    let page: Int
    let message: String
}

/// What taking an edit back, or doing it again, needs of its sends.
struct EditTrace {
    /// The send that gave the edit its present state: the edit's own, or its last Undo or Redo.
    var ticket: Int?
    /// The backup kept just before the edit reached the tablet, which shows the note without it.
    var backup: URL?
    /// The id of the page it changed, which stays the page's when others move around it.
    let pageID: String?
}

extension EditSession {
    /// Takes back the newest edit. A run of arrow-key moves ends first, so Undo takes that run back;
    /// an edit whose picture is still being made is taken back once it is recorded.
    func undo() {
        guard canUndo else { return }
        endNudges()
        guard preparing == 0 else {
            undosAsked += 1
            return
        }
        guard let (id, edit) = history.undo() else { return }
        let backup = edit.undoneByBackup ? traces[id]?.backup : nil
        let ticket = send(edit.inverse, undoes: id, reverses: traces[id]?.ticket, backup: backup)
        traces[id]?.ticket = ticket
        turnPage(to: id, at: edit.changedPage) { Copy.undone(edit, duplicate: isDuplicate(edit), page: $0) }
    }

    /// Does the edit undone last again, once: its undo still waiting is taken off instead.
    func redo() {
        guard canRedo, let (id, edit) = history.redo() else { return }
        let ticket = send(edit, history: id, reverses: traces[id]?.ticket)
        traces[id]?.ticket = ticket
        turnPage(to: id, at: edit.changedPageAfter) { Copy.redone(edit, duplicate: isDuplicate(edit), page: $0) }
    }

    /// The edit Undo names in the menu: the open run of moves, else the newest edit; none while a
    /// picture is being made, as its edit has no name yet.
    var undoKind: NoteEdit? {
        guard preparing == 0 else { return nil }
        return pending.first { $0.ticket == run }?.edit ?? history.undoKind
    }

    /// A change that is made before it can be recorded, such as a turned picture's new file: an Undo
    /// asked meanwhile is for that change.
    func prepare(_ change: () async -> Bool) async -> Bool {
        preparing += 1
        let recorded = await change()
        endPreparing(recorded: recorded)
        return recorded
    }

    /// Runs the Undos asked while a change was made. One of them was for a change that was not
    /// recorded, so it takes back nothing.
    func endPreparing(recorded: Bool) {
        preparing -= 1
        guard preparing == 0 else { return }
        let asked = undosAsked - (recorded || undosAsked == 0 ? 0 : 1)
        undosAsked = 0
        for _ in 0..<asked { undo() }
    }

    /// The edits on their way that the window draws, in order: an edit and the one that takes it back
    /// draw nothing while both are on their way, as the Mac's copy has neither (#889).
    var drawnEdits: [Pending] {
        var drawn: [Pending] = []
        /// The edits taken back, by the ticket that did it, and the edits Redo brought back, which
        /// stand under their own ticket and their Redo's.
        var hidden: [Int: (index: Int, edit: Pending)] = [:]
        var standsFor: [Int: Int] = [:]
        for waiting in pending {
            guard let reversed = waiting.reverses else {
                drawn.append(waiting)
                continue
            }
            let target = standsFor[reversed] ?? reversed
            if let index = drawn.firstIndex(where: { $0.ticket == target }) {
                hidden[waiting.ticket] = (index, drawn.remove(at: index))
            } else if let back = hidden[target] {
                drawn.insert(back.edit, at: min(back.index, drawn.count))
                standsFor[waiting.ticket] = back.edit.ticket
            } else {
                drawn.append(waiting)
            }
        }
        return drawn
    }

    /// What Undo and Redo of `edit`, recorded now, need: the page it changes by its id.
    func trace(of edit: NoteEdit) -> EditTrace {
        let page = edit.changedPage
        if case .insertPage = edit { return EditTrace(pageID: nil) }
        return EditTrace(pageID: shown.pages.indices.contains(page) ? shown.pages[page].metadata["PAGEID"] : nil)
    }

    /// The tablet refused `refused`, so Undo and Redo offer its edit as the note has it. False when the
    /// person took it back meanwhile, as there is nothing to say then.
    func takeBack(_ refused: Pending, keptPart: Bool, conflict: Bool) -> Bool {
        guard let id = refused.history ?? refused.undoes else { return true }
        traces[id]?.ticket = refused.reverses
        if refused.undoes != nil {
            // The note still has the edit: Undo offers it again, never Redo, which would send it twice
            // (#888). An undo saved in a note of its own is done there, and would be saved again.
            if conflict {
                forget(refused)
            } else {
                history.restore(id)
            }
            return true
        }
        if keptPart || conflict {
            // Redo would send the whole edit again on top of the part kept (#470).
            forget(refused)
            return true
        }
        if history.isUndone(id) { return false }
        // A refused edit left nothing to undo; a refused redo can be asked again.
        if refused.reverses == nil {
            history.forget(id)
        } else {
            history.takeBack(id)
        }
        return true
    }

    /// Neither Undo nor Redo fits the edit of `ended` any more.
    func forget(_ ended: Pending) {
        guard let id = ended.history ?? ended.undoes else { return }
        history.forget(id)
        traces[id] = nil
    }

    /// Shows the page of the edit `id`: found by its id, as the note may have other pages before it
    /// now, else by its number.
    private func turnPage(to id: EditID, at index: Int, saying message: (Int) -> String) {
        let named = traces[id]?.pageID.flatMap { pageID in shown.pages.firstIndex { $0.metadata["PAGEID"] == pageID } }
        let page = named ?? min(index, pageCount - 1)
        pageTurn = PageTurn(serial: (pageTurn?.serial ?? 0) + 1, page: page, message: message(page + 1))
    }
}

/// Goes to the page an Undo or a Redo changed, and says what it did: the edit may be pages away.
struct ShowsUndonePage: ViewModifier {
    let editor: EditSession?
    let show: (Int) -> Void

    func body(content: Content) -> some View {
        content.onChange(of: editor?.pageTurn) { _, turn in
            guard let turn else { return }
            show(turn.page)
            AccessibilityNotification.Announcement(turn.message).post()
        }
    }
}

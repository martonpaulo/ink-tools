import Foundation
import InkPagesKit
import NoteFormat

/// The copy Save a Copy… writes while edits wait or the note is gone from the tablet.
extension EditSession {
    /// The Mac's copy with the held page edits drawn, the bytes the page view shows, to keep as a note
    /// of its own while the tablet is away (#520, #317); the edits stay held.
    var heldCopy: Data { Data(shown.bytes) }

    /// The waiting edits `heldCopy` does not hold: they are drawn over the page, so only the page
    /// changes are in the note's bytes.
    /// shortcut: counted and named in the notice; the Mac writes them into the copy with #887.
    var leftOutOfCopy: Int { drawnEdits.filter { !Self.isDrawnInNote($0.edit) }.count }

    /// Whether `drawn(_:on:)` writes the edit in the note's bytes: the page changes and the undos
    /// that bring a backup back.
    private static func isDrawnInNote(_ edit: NoteEdit) -> Bool {
        switch edit {
        case .movePage, .insertPage, .removePages, .changeTemplate, .restorePages, .revertInsert, .restoreElements,
            .restoreTemplates, .restoreKeywords:
            true
        case .moveElements, .transformElements, .insertPicture, .insertText, .insertShape, .pasteElements,
            .deleteElements, .editText, .insertKeyword, .removeKeyword, .restyleElements, .setHeading:
            false
        }
    }

    /// The name a held copy is offered under: the note's, marked as a conflict copy (#317).
    var heldCopyName: String { ConflictName.path(for: copy.lastPathComponent, at: .now) }
}

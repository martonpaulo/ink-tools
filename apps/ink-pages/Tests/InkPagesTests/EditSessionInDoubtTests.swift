import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

@testable import InkPages
@testable import NoteFormat

// What the editor keeps, shows and lets the person undo when an edit's answer is late, partial or
// lost (#888). An extension of EditSessionTests, whose body is at its length limit; the sender's half
// is BackgroundSenderTests and the write path's is EditInDoubtTests, both in InkPagesKitTests.

/// The note after its last page was saved on another template, as the tablet does beside an edit.
private func savedOnItsLastPage(_ note: NoteFile) throws -> NoteFile {
    try NoteFile(bytes: NoteWriter.changeStyle(note, pages: [note.pages.count - 1], like: 0))
}

extension EditSessionTests {
    /// The tablet saved another page while it applied the edit: the edit is done, the bar names the
    /// page to check, and Undo still takes back the edit alone.
    @Test func anEditAppliedWhileAnotherPageChangedStaysDoneWithUndo() async throws {
        let editor = try editor()
        let before = Self.ids(editor.shown)
        let template = try #require(editor.noteTemplates.first?.value)
        tabletApplies { @Sendable note in
            try NotePreview.insertingPage(savedOnItsLastPage(note), at: 1, like: 0)
        }
        #expect(editor.insertPage(at: 1, template: template))
        await settle(editor)
        #expect(editor.refusal?.contains("Adding a page is done") == true)
        #expect(editor.refusal?.contains("Check page \(before.count + 1)") == true)
        #expect(editor.shown.pages.count == before.count + 1)
        #expect(editor.canUndo && editor.history.undoKind == .insertPage(at: 1, template: template))
        tabletApplies { @Sendable in try NotePreview.removingPage($0, at: 1) }
        editor.undo()
        await settle(editor)
        #expect(try Self.ids(tablet.bytes) == before)
    }
}

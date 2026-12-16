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

    /// Waits, bounded, for the editor to hear of the lost answer and of the hold.
    private func inDoubt(_ editor: EditSession) async {
        for _ in 0..<500 where editor.doubt == nil || editor.hold == nil {
            // timing-independent: a poll on the condition with a deadline; the assertion below fails a hang.
            try? await Task.sleep(for: .milliseconds(10))
        }
        #expect(editor.doubt != nil && editor.hold == .unreachable)
    }

    /// An editor whose added page lost its answer with the cable.
    private func editorInDoubt(_ lost: FakeTablet.Lost) async throws -> EditSession {
        let editor = try editor()
        let template = try #require(editor.noteTemplates.first?.value)
        tabletApplies { @Sendable in try NotePreview.insertingPage($0, at: 1, like: 0) }
        tablet.losesEdit = lost
        tablet.unplugs = true
        #expect(editor.insertPage(at: 1, template: template))
        await inDoubt(editor)
        return editor
    }

    /// The cable comes out as a page is added: Undo waits, the next edit waits, and the tablet back,
    /// the note has the page once, both edits are done and Undo takes them back.
    @Test(arguments: [FakeTablet.Lost.done, .notDone])
    func anEditInDoubtArrivesOnceWhenTheTabletIsBack(lost: FakeTablet.Lost) async throws {
        let editor = try await editorInDoubt(lost)
        let count = try NoteFile(data: original).pages.count
        #expect(!editor.canUndo && !editor.canRedo && editor.refusal == nil)
        editor.undo()
        #expect(editor.pending.count == 1 && editor.shown.pages.count == count + 1)
        // The next edit only waits, so its own Undo still works.
        #expect(editor.movePage(from: 0, to: 2) && editor.canUndo)
        let shown = Self.ids(editor.shown).count

        tablet.away = false
        editor.tabletBack()
        await settle(editor)
        #expect(tablet.sent.compactMap { $0["op"] as? String } == ["insertPage"])
        #expect(try Self.ids(tablet.bytes).count == count + 1 && shown == count + 1)
        #expect(editor.doubt == nil && editor.hold == nil)
        #expect(editor.refusal == nil)
        #expect(editor.canUndo && editor.history.undoKind == .movePage(from: 0, to: 2))
    }

    /// Nobody can say whether the edit arrived: the page shows the tablet's note, the bar says so, and
    /// neither Undo nor Redo offers the edit.
    @Test func anUnknownEditLeavesTheHistoryAndTheBarSaysSo() async throws {
        let editor = try await editorInDoubt(.done)
        tablet.away = false
        tablet.ledgerSays = .noLedger
        editor.tabletBack()
        await settle(editor)
        #expect(editor.refusal?.contains("did not say whether this edit arrived") == true)
        #expect(try Self.ids(editor.shown) == Self.ids(tablet.bytes))
        #expect(!editor.canUndo && !editor.canRedo && editor.doubt == nil)
        #expect(tablet.sent.count == 1)
    }

    /// Discard Edits… takes back the edit that only waited; the one in doubt may be on the tablet.
    @Test func droppedEditsNameTheOneInDoubt() async throws {
        let editor = try await editorInDoubt(.done)
        #expect(editor.movePage(from: 0, to: 2))
        await editor.handOver?.value
        #expect(Copy.dropHeldMessage(leftOut: 0, inDoubt: true).contains("may already have one edit"))
        #expect(!Copy.dropHeldMessage(leftOut: 0, inDoubt: false).contains("may already"))
        editor.dropHeld()
        await settle(editor)
        #expect(editor.refusal?.hasPrefix(Copy.heldEditsDropped(1)) == true)
        #expect(editor.refusal?.contains("did not say whether this edit arrived") == true)
        #expect(!editor.canUndo && editor.doubt == nil && editor.hold == nil)
    }

    /// The undo of an added text never left the Mac: the note still has the text, so Undo offers it
    /// again and Redo, which would add it a second time, does not.
    @Test func anUndoByBackupThatIsDroppedIsOfferedAgainAndNeverRedone() async throws {
        let editor = try editor()
        // The fake keeps the note as it is, so each pull after an applied edit still reads.
        tabletApplies { @Sendable in $0 }
        let box = EditRect(left: 200, top: 1600, right: 1400, bottom: 1900)
        #expect(editor.insertText(page: 0, text: "Once", rect: box, fontSize: 160))
        await settle(editor)
        let edit = try #require(editor.history.undoKind)
        tablet.away = true
        editor.undo()
        for _ in 0..<500 where editor.hold == nil {
            // timing-independent: a poll on the condition with a deadline; the assertion below fails a hang.
            try? await Task.sleep(for: .milliseconds(10))
        }
        #expect(editor.hold == .unreachable && editor.doubt == nil)
        editor.dropHeld()
        await settle(editor)
        #expect(editor.history.undoKind == edit && editor.canUndo && !editor.canRedo)
    }
}

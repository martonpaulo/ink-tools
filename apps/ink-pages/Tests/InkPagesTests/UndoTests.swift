import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import SwiftUI
import Testing

@testable import InkPages

// Undo and Redo in the window's editor, through the real write path to the fake tablet (#889). An
// extension of EditSessionTests, whose body is at its length limit; what each undo is aimed at is
// UndoLineageTests in InkPagesKitTests.

extension EditSessionTests {
    private static let box = EditRect(left: 200, top: 1600, right: 1400, bottom: 1900)

    /// Ink the owner writes on the tablet: a line on page `page`.
    private func writeOnTheTablet(page: Int) throws {
        let note = try NoteFile(data: tablet.bytes)
        tablet.bytes = Data(
            try NoteWriter.drawText(
                note, page: page, text: "From the pen", in: PageRect(x: 100, y: 300, width: 900, height: 120),
                fontSize: 80))
    }

    /// The editor over a tablet whose edits wait until the test lets them go.
    private func gated() throws -> (EditSession, GatedTablet) {
        let gate = GatedTablet(tablet)
        let editor = EditSession(
            tabletPath: FakeTablet.note, copy: copy, base: try NoteFile(data: original), tablet: gate,
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
        return (editor, gate)
    }

    private var sentOps: [String] { tablet.sent.compactMap { $0["op"] as? String } }

    /// The undo of a text puts a backup back, which has no room for ink written since: the tablet's
    /// note stays, the note without the text goes beside it, and the bar says so.
    @Test func anUndoByBackupKeepsWhatWasWrittenOnTheTabletSince() async throws {
        let editor = try editor()
        tabletApplies { @Sendable note in
            try NoteFile(
                bytes: NoteWriter.drawText(
                    note, page: 0, text: "Typed", in: PageRect(x: 200, y: 1600, width: 1200, height: 300),
                    fontSize: 160))
        }
        #expect(editor.insertText(page: 0, text: "Typed", rect: Self.box, fontSize: 160))
        await settle(editor)
        try writeOnTheTablet(page: 2)
        let written = tablet.bytes
        editor.undo()
        await settle(editor)
        #expect(tablet.bytes == written)
        #expect(editor.conflictNote != nil && editor.refusal != nil)
        #expect(tablet.others.values.contains(original))
        // The undo is done beside the note: neither Undo nor Redo would do it a second time.
        #expect(editor.history.undoKind == nil && editor.history.redoKind == nil)
    }

    /// The undo of a page move is its inverse, which the newer note takes with its ink.
    @Test func anUndoByItsInverseKeepsWhatWasWrittenOnTheTabletSince() async throws {
        let editor = try editor()
        let before = Self.ids(editor.shown)
        #expect(editor.movePage(from: 0, to: 2))
        await settle(editor)
        let size = tablet.bytes.count
        try writeOnTheTablet(page: 3)
        let inked = tablet.bytes.count - size
        editor.undo()
        await settle(editor)
        #expect(try Self.ids(tablet.bytes) == before)
        #expect(inked > 0 && tablet.bytes.count >= original.count + inked)
        #expect(editor.refusal == nil && editor.conflictNote == nil)
        #expect(tablet.others.isEmpty)
    }

    /// Undo while the edit is on its way takes it off the page at once, and off the tablet once the
    /// tablet answers; Redo then adds it again, once.
    @Test(.timeLimit(.minutes(LoadedMac.minutes)))
    func anUndoDuringASendAppliesOnceTheTabletAnswersAndRedoSendsTheEditOnce() async throws {
        let (editor, gate) = try gated()
        let before = Self.ids(editor.shown)
        let template = try #require(editor.noteTemplates.first?.value)
        tabletApplies { @Sendable in try NotePreview.insertingPage($0, at: 1, like: 0) }
        #expect(editor.insertPage(at: 1, template: template))
        await until { gate.waiting }
        tablet.onEdit = { [tablet] data in
            let adds = tablet.sent.last?["op"] as? String == "insertPage"
            return Self.applying {
                adds ? try NotePreview.insertingPage($0, at: 1, like: 0) : try NotePreview.removingPage($0, at: 1)
            }(data)
        }
        editor.undo()
        #expect(Self.ids(editor.shown) == before)
        gate.release()
        await settle(editor)
        #expect(sentOps == ["insertPage", "removePage"])
        #expect(try Self.ids(tablet.bytes) == before)
        editor.redo()
        await settle(editor)
        #expect(sentOps == ["insertPage", "removePage", "insertPage"])
        #expect(try Self.ids(tablet.bytes).count == before.count + 1)
        #expect(editor.refusal == nil)
        #expect(editor.history.undoKind == .insertPage(at: 1, template: template) && !editor.canRedo)
    }

    /// Undo then Redo, both while the edit is on its way: the note ends with the edit once.
    @Test(.timeLimit(.minutes(LoadedMac.minutes)))
    func anUndoAndARedoDuringASendLeaveTheEditOnce() async throws {
        let (editor, gate) = try gated()
        let before = Self.ids(editor.shown)
        let template = try #require(editor.noteTemplates.first?.value)
        tablet.onEdit = { [tablet] data in
            let adds = tablet.sent.last?["op"] as? String == "insertPage"
            return Self.applying {
                adds ? try NotePreview.insertingPage($0, at: 1, like: 0) : try NotePreview.removingPage($0, at: 1)
            }(data)
        }
        #expect(editor.insertPage(at: 1, template: template))
        await until { gate.waiting }
        editor.undo()
        editor.redo()
        gate.release()
        await settle(editor)
        let after = try Self.ids(tablet.bytes)
        #expect(after.count == before.count + 1)
        #expect(after.filter(before.contains) == before)
        #expect(Self.ids(editor.shown) == after)
        #expect(editor.history.undoKind == .insertPage(at: 1, template: template))
        #expect(editor.refusal == nil && !editor.canRedo)
    }

    /// Arrow-key moves are one edit still open: Undo takes those back, not the edit before them.
    @Test func undoAfterArrowKeyMovesTakesBackTheMovesAlone() async throws {
        let editor = try editor()
        tabletApplies { @Sendable in $0 }
        #expect(editor.movePage(from: 2, to: 3))
        await settle(editor)
        let moved = Self.ids(editor.shown)
        let elements = try selection()
        for _ in 0..<3 { editor.nudge(elements, page: 0, dx: 4, dy: 0) }
        let run = NoteEdit.moveElements(ElementMove(page: 0, elements: elements, dx: 12, dy: 0))
        #expect(editor.undoKind == run && editor.canUndo)
        editor.undo()
        #expect(editor.history.redoKind == run)
        #expect(editor.history.undoKind == .movePage(from: 2, to: 3))
        await settle(editor)
        #expect(try Self.ids(tablet.bytes) == moved)
        #expect(editor.liftedChanges(on: 0).isEmpty)
    }

    /// An Undo asked while a picture is being made is for that picture's change; when the change does
    /// not come, it takes back nothing.
    @Test(arguments: [true, false])
    func anUndoWhileAChangeIsMadeIsForThatChange(recorded: Bool) async throws {
        let editor = try editor()
        #expect(editor.movePage(from: 2, to: 3))
        await settle(editor)
        _ = await editor.prepare {
            editor.undo()
            #expect(editor.history.undoKind == .movePage(from: 2, to: 3) && !editor.canRedo)
            return recorded && editor.movePage(from: 0, to: 1)
        }
        #expect(editor.history.undoKind == .movePage(from: 2, to: 3))
        #expect(editor.history.redoKind == (recorded ? .movePage(from: 0, to: 1) : nil))
        await settle(editor)
    }

    /// The edit of page 2 is taken back with page 9 in view: the window goes to page 2, and the turn
    /// carries the words VoiceOver says. Redo does the same.
    @Test func undoAndRedoShowThePageTheyChanged() async throws {
        var note = try Fixtures.note("content.note")
        while note.pages.count < 9 {
            note = try NotePreview.insertingPage(note, at: note.pages.count, like: 0)
        }
        tablet.bytes = Data(note.bytes)
        try tablet.bytes.write(to: copy)
        tabletApplies { @Sendable in $0 }
        let editor = EditSession(
            tabletPath: FakeTablet.note, copy: copy, base: note, tablet: tablet,
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
        #expect(editor.insertText(page: 1, text: "Typed", rect: Self.box, fontSize: 160))
        await settle(editor)

        let window = KeyedOffscreenWindow(size: NotebookWindow.portrait, dark: false)
        let viewer = PageViewer(zoom: .fitPage)
        window.show(NotebookView(pages: PageImages(note: editor.shown), page: 8, viewer: viewer, editor: editor))
        defer { window.close() }
        func shows(_ page: Int) async throws -> Bool {
            try await window.shows(NotePlace.mac.subtitle(page: page - 1, count: 9, selected: 0))
        }
        #expect(try await window.until { viewer.pagesFocused && viewer.offset.y > 0 })
        #expect(try await shows(9))
        editor.undo()
        #expect(try await shows(2), "shows \(window.subtitle) for the turn \(String(describing: editor.pageTurn))")
        #expect(editor.pageTurn?.message == "Insert Text Box undone. Page 2.")
        await settle(editor)
        window.press(.end)
        #expect(try await shows(9))
        editor.redo()
        #expect(try await shows(2))
        #expect(editor.pageTurn?.message == "Insert Text Box done again. Page 2.")
        await settle(editor)
    }
}

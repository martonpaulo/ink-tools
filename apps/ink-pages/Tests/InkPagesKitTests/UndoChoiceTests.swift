import Foundation
import InkPagesKit
import Testing

/// Undo and Redo in the browser extension (#314): the history the page keeps in its database, the exact
/// inverse of an effect, and what an Undo does to its target in each state.
@Suite struct UndoChoiceTests {
    static let shift = ElementEffect.mapped(PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: 30, ty: -40))
    static let resize = ElementEffect.mapped(PageMatrix(a: 2, b: 0, c: 0, d: 2, tx: 5, ty: 5))

    @Test func aShiftHasAnExactInverseAndNothingElseHasOne() {
        #expect(Self.shift.inverse == .mapped(PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: -30, ty: 40)))
        #expect(Self.shift.inverse?.inverse == Self.shift)
        #expect(Self.resize.inverse == nil)
        #expect(ElementEffect.removed.inverse == nil)
    }

    @Test func eachStateOfTheTargetHasOneChoice() throws {
        let back = try #require(Self.shift.inverse)
        #expect(UndoChoice.of(.waiting, effect: Self.shift) == .drop)
        #expect(UndoChoice.of(.dropped, effect: .removed) == .again)
        #expect(UndoChoice.of(.onItsWay, effect: Self.shift) == .reverse(back))
        #expect(UndoChoice.of(.applied, effect: Self.shift) == .reverse(back))
        #expect(UndoChoice.of(.applied, effect: .removed) == .backup)
        #expect(UndoChoice.of(.applied, effect: Self.resize) == .backup)
        #expect(UndoChoice.of(.applied, effect: nil) == .backup)
        #expect(UndoChoice.of(.missed, effect: Self.shift) == .nothing)
    }

    @Test func theChoiceHasTheExtensionsForm() throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let json = { (choice: UndoChoice) in String(bytes: try encoder.encode(choice), encoding: .utf8) }
        #expect(try json(.drop) == #"{"choice":"drop"}"#)
        #expect(try json(.reverse(.removed)) == #"{"choice":"reverse","effect":"removed"}"#)
    }

    @Test func undoAndRedoGoBackAndForthAndANewEditEndsRedo() {
        var history = EditHistory<String>()
        history.record("a")
        history.record("b")
        #expect(history.undo()?.edit == "b")
        #expect(history.redoKind == "b" && history.undoKind == "a")
        #expect(history.redo()?.edit == "b")
        #expect(history.undo()?.edit == "b")
        history.record("c")
        #expect(history.redoKind == nil && history.undoKind == "c")
    }

    @Test func aRefusalTakesBackWhatTheNoteDoesNotHave() throws {
        var history = EditHistory<String>()
        let first = history.record("first")
        let second = history.record("second")
        // A refused first send: neither Undo nor Redo fits it.
        history.refused(second, first: true)
        #expect(history.id(of: "second") == nil && history.undoKind == "first")
        // A refused Undo: the note still has the edit, so Undo offers it again.
        #expect(history.undo()?.id == first)
        history.refused(first, first: false)
        #expect(history.undoKind == "first" && history.redoKind == nil)
        // A refused Redo: the note does not have it again, so Redo offers it again.
        _ = history.undo()
        _ = history.redo()
        history.refused(first, first: false)
        #expect(history.redoKind == "first" && history.undoKind == nil)
    }

    @Test func theHistoryKeepsAsManyEditsAsTheBackupsKeptPerNote() {
        var history = EditHistory<String>()
        for edit in 0...EditHistory<String>.limit { history.record(String(edit)) }
        #expect(EditHistory<String>.limit == NoteBackups.standardLimit)
        #expect(history.id(of: "0") == nil && history.id(of: "1") != nil)
        var undone = 0
        while history.undo() != nil { undone += 1 }
        #expect(undone == NoteBackups.standardLimit)
    }

    @Test func theHistoryIsKeptAsJSONAndReadBackTheSame() throws {
        var history = EditHistory<String>()
        history.record("a")
        history.record("b")
        _ = history.undo()
        let again = try JSONDecoder().decode(EditHistory<String>.self, from: try JSONEncoder().encode(history))
        #expect(again == history)
        var next = again
        let before = try #require(history.id(of: "b"))
        #expect(next.record("c") > before)
    }
}

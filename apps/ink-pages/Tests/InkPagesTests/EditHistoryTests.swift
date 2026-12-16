import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import Testing

@testable import InkPages

/// Undo and redo of the editor's edits, on the Mac (#328).
@Suite struct EditHistoryTests {
    static let pages = ["P1", "P2", "P3", "P4"]

    @Test(arguments: [(0, 2), (3, 0), (1, 2)])
    func aPageMoveAndItsInverseGiveThePagesBack(from: Int, to: Int) throws {
        let edit = NoteEdit.movePage(from: from, to: to)
        let moved = try #require(edit.apply(to: Self.pages))
        #expect(moved != Self.pages)
        #expect(edit.inverse.apply(to: moved) == Self.pages)
    }

    @Test func aTemplateChangeIsUndoneByItsBackupAndFitsOnlyPagesOfTheNote() {
        let change = NoteEdit.changeTemplate(pages: [0, 2], template: "style_10mm_grid")
        #expect(change.apply(to: Self.pages) == Self.pages)
        #expect(change.inverse == .restoreTemplates(pages: [0, 2]))
        #expect(change.undoneByBackup && !change.restoresBackup && change.inverse.restoresBackup)
        #expect(NoteEdit.changeTemplate(pages: [], template: "style_white").apply(to: Self.pages) == nil)
        #expect(NoteEdit.changeTemplate(pages: [1, 1], template: "style_white").apply(to: Self.pages) == nil)
        #expect(NoteEdit.changeTemplate(pages: [4], template: "style_white").apply(to: Self.pages) == nil)
    }

    /// The Mac's bytes of a template change over `templates.note` (white, dots, ruled lines): the
    /// page takes a stored background, or the scratch page's, and never another page's (#337).
    @Test func aTemplateChangeTakesTheStoredBackgroundOrTheLastScratchPage() throws {
        let note = try Fixtures.note("templates.note")
        #expect(EditSession.templateSource(in: note, pages: [0], template: "style_5mm_dots") == 1)
        #expect(EditSession.templateSource(in: note, pages: [1], template: "style_5mm_dots") == nil)
        let stored = try NoteFile(
            data: try EditSession.templateBytes(note, pages: [0], template: "style_5mm_dots", scratchAdded: false))
        #expect(
            stored.pages.map(\.style) == ["style_5mm_dots_a5x2", "style_5mm_dots_a5x2", "style_8mm_ruled_line_a5x2"])
        let scratch = try NoteFile(
            data: try EditSession.templateBytes(
                note, pages: [0], template: "style_8mm_ruled_line", scratchAdded: true))
        #expect(scratch.pages.map(\.style) == ["style_8mm_ruled_line_a5x2", "style_5mm_dots_a5x2"])
        // A last page on another template is not the scratch page: nothing is written.
        #expect(throws: NoteFormatError.badPage(2)) {
            try EditSession.templateBytes(note, pages: [0], template: "style_5mm_dots", scratchAdded: true)
        }
    }

    @Test func keywordEditsAreUndoneByTheirBackupAndCheckedBeforeTheySend() {
        let add = NoteEdit.insertKeyword(page: 1, text: "plan")
        #expect(add.apply(to: Self.pages) == Self.pages)
        #expect(add.inverse == .revertInsert(page: 1) && add.undoneByBackup)
        let remove = NoteEdit.removeKeyword(page: 0, index: 2, text: "todo")
        #expect(remove.apply(to: Self.pages) == Self.pages)
        #expect(remove.inverse == .restoreKeywords(page: 0) && remove.undoneByBackup && remove.inverse.restoresBackup)
        #expect(NoteEdit.insertKeyword(page: 4, text: "plan").apply(to: Self.pages) == nil)
        #expect(NoteEdit.insertKeyword(page: 0, text: "  ").apply(to: Self.pages) == nil)
        #expect(NoteEdit.removeKeyword(page: 0, index: -1, text: "x").apply(to: Self.pages) == nil)
    }

    /// The Mac checks a keyword as the helper does: 1 to 100 UTF-16 units on one line, once the
    /// spaces at either end are gone.
    @Test func aKeywordIsOneLineOfAtMostAHundredCharacters() {
        #expect(KeywordText.refusal(" plan ") == nil && KeywordText.cleaned(" plan ") == "plan")
        #expect(KeywordText.refusal("   ") == .empty)
        #expect(KeywordText.refusal("a\nb") == .lineBreak)
        #expect(KeywordText.refusal(String(repeating: "k", count: 100)) == nil)
        #expect(KeywordText.refusal(String(repeating: "k", count: 101)) == .tooLong)
        #expect(KeywordText.refusal(String(repeating: "😀", count: 51)) == .tooLong)
    }

    /// The limit is Device Link's (#295): `plugins/device-link/src/editor/operations.ts` owns it,
    /// and this test reads it there, the golden of its `dry-check.json` twins row.
    @Test func theKeywordLimitIsDeviceLinks() throws {
        let operations = URL(filePath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appending(path: "../../plugins/device-link/src/editor/operations.ts")
            .standardizedFileURL
        let text = try String(contentsOf: operations, encoding: .utf8)
        let match = try #require(text.firstMatch(of: /export const LIMITS = \{[^}]*\bkeyword: (\d+)\}/))
        #expect(Int(match.1) == KeywordText.maxLength)
    }

    /// The Keywords list shows each edit on its way at once: an added keyword last on its page, a
    /// removed one gone by its index on the page.
    @Test func theKeywordsListShowsTheEditsOnTheirWay() throws {
        let read = [
            Keyword(page: 0, text: "plan", box: nil), Keyword(page: 0, text: "todo", box: nil),
            Keyword(page: 2, text: "idea", box: nil),
        ]
        let shown = EditSession.keywords(
            read,
            pending: [
                .insertKeyword(page: 1, text: "garden"), .removeKeyword(page: 0, index: 1, text: "todo"),
                .insertKeyword(page: 0, text: "next"),
            ])
        #expect(shown.map(\.keyword.text) == ["plan", "next", "garden", "idea"])
        #expect(shown.map(\.keyword.page) == [0, 0, 1, 2])
        #expect(shown.map(\.onItsWay) == [false, true, true, false])
        let places = KeywordPlace.places(of: shown)
        #expect(places.map(\.index) == [0, 1, 0, 0])
        // The keywords of the tablet-made fixture, by page, as the list numbers them.
        let tablet = try Fixtures.note("keywords-tablet.note").keywords()
        #expect(
            KeywordPlace.places(of: tablet.map { ShownKeyword(keyword: $0, onItsWay: false) }).map(\.index) == [
                0, 1, 2, 0,
            ])
    }

    @Test func aMoveThatDoesNotFitIsRefused() {
        #expect(NoteEdit.movePage(from: 1, to: 1).apply(to: Self.pages) == nil)
        #expect(NoteEdit.movePage(from: 4, to: 0).apply(to: Self.pages) == nil)
        #expect(NoteEdit.movePage(from: 0, to: -1).apply(to: Self.pages) == nil)
    }

    @Test func undoOfAQueuedEditDropsItAndSendsNothing() {
        var history = EditHistory()
        let id = history.record(.movePage(from: 0, to: 2))
        #expect(history.undo() == .drop(id))
        #expect(history.undoKind == nil && history.redoKind == .movePage(from: 0, to: 2))
    }

    @Test func undoOfASentOrAppliedEditSendsItsInverse() {
        var history = EditHistory()
        let first = history.record(.movePage(from: 0, to: 2))
        history.sent(first)
        let second = history.record(.movePage(from: 3, to: 1))
        history.applied(second)
        #expect(history.delivery(of: second) == .applied)
        #expect(history.undo() == .send(.movePage(from: 1, to: 3)))
        #expect(history.undo() == .send(.movePage(from: 2, to: 0)))
        #expect(history.undo() == nil)
    }

    @Test func redoRecordsTheEditAgainAndANewEditEmptiesRedo() {
        var history = EditHistory()
        history.record(.movePage(from: 0, to: 2))
        _ = history.undo()
        let redone = history.redo()
        #expect(redone?.1 == .movePage(from: 0, to: 2))
        #expect(redone.flatMap { history.delivery(of: $0.0) } == .queued)
        _ = history.undo()
        history.record(.movePage(from: 1, to: 3))
        #expect(history.redo() == nil)
    }

    @Test func aRefusedEditLeavesTheHistoryAndGivesItsInverseToDrawBack() {
        var history = EditHistory()
        let kept = history.record(.movePage(from: 0, to: 1))
        let refused = history.record(.movePage(from: 2, to: 3))
        #expect(history.refused(refused) == .movePage(from: 3, to: 2))
        #expect(history.refused(refused) == nil)
        #expect(history.undo() == .drop(kept))
    }

    @Test func aRefusedUndoPutsTheEditBackAsApplied() {
        var history = EditHistory()
        history.record(.movePage(from: 0, to: 2))
        _ = history.undo()
        let restored = history.restore(.movePage(from: 0, to: 2))
        #expect(restored)
        #expect(history.redoKind == nil && history.undoKind == .movePage(from: 0, to: 2))
        #expect(history.undo() == .send(.movePage(from: 2, to: 0)))
        let other = history.restore(.movePage(from: 1, to: 3))
        #expect(!other)
    }

    /// A list's drag counts the destination before the row leaves: dropped before the row after
    /// it, a page stays.
    @Test func aDragInThePageListIsOnePageMove() {
        #expect(NoteEdit.pageDrag(0, before: 4) == .movePage(from: 0, to: 3))
        #expect(NoteEdit.pageDrag(3, before: 0) == .movePage(from: 3, to: 0))
        #expect(NoteEdit.pageDrag(1, before: 1) == nil)
        #expect(NoteEdit.pageDrag(1, before: 2) == nil)
        #expect(NoteEdit.pageDrag(1, before: 3) == .movePage(from: 1, to: 2))
    }

    /// An add and a removal of a page, and their inverses (#329): the page numbers after each, and
    /// the last page never removed.
    @Test func pagesAddedAndRemovedAndTheirInverses() {
        let pages = ["a", "b", "c"]
        #expect(NoteEdit.insertPage(at: 1, template: "style_white").apply(to: pages) == ["a", "new", "b", "c"])
        #expect(NoteEdit.insertPage(at: 3, template: "style_white").apply(to: pages) == ["a", "b", "c", "new"])
        #expect(NoteEdit.insertPage(at: 4, template: "style_white").apply(to: pages) == nil)
        #expect(NoteEdit.removePages(at: [0]).apply(to: pages) == ["b", "c"])
        #expect(NoteEdit.removePages(at: [3]).apply(to: pages) == nil)
        #expect(NoteEdit.removePages(at: [0]).apply(to: ["a"]) == nil)
        #expect(NoteEdit.insertPage(at: 1, template: "style_white").inverse == .removePages(at: [1]))
        #expect(NoteEdit.removePages(at: [2]).inverse == .restorePages(at: [2]))
        #expect(NoteEdit.restorePages(at: [2]).inverse == .removePages(at: [2]))
        let removed = NoteEdit.removePages(at: [1]).apply(to: pages) ?? []
        #expect(NoteEdit.restorePages(at: [1]).apply(to: removed)?.count == pages.count)
    }

    /// Several pages removed as one edit (#329): the pages picked leave, never shifted ones, and
    /// their restore puts each back at its place; every page, none, or a page twice is refused.
    @Test func severalPagesAreRemovedAsOneEdit() {
        let pages = ["a", "b", "c", "d"]
        #expect(NoteEdit.removePages(at: [0, 2]).apply(to: pages) == ["b", "d"])
        #expect(NoteEdit.removePages(at: [3, 1]).apply(to: pages) == ["a", "c"])
        #expect(NoteEdit.removePages(at: [0, 1, 2, 3]).apply(to: pages) == nil)
        #expect(NoteEdit.removePages(at: []).apply(to: pages) == nil)
        #expect(NoteEdit.removePages(at: [1, 1]).apply(to: pages) == nil)
        #expect(NoteEdit.removePages(at: [1, 4]).apply(to: pages) == nil)
        let restored = NoteEdit.restorePages(at: [2, 0]).apply(to: ["b", "d"])
        #expect(restored == ["new", "b", "new", "d"])
        #expect(NoteEdit.removePages(at: [0, 2]).undoneByBackup && NoteEdit.restorePages(at: [0, 2]).restoresBackup)
    }

    /// An insert is undone by the backup kept before its send (#264).
    @Test func anInsertIsUndoneByItsBackup() {
        let rect = EditRect(left: 0, top: 0, right: 10, bottom: 10)
        let picture = NoteEdit.insertPicture(page: 1, file: URL(filePath: "/tmp/p.png"), rect: rect)
        #expect(picture.inverse == .revertInsert(page: 1) && picture.undoneByBackup)
        #expect(NoteEdit.insertText(page: 0, text: "a", rect: rect, fontSize: 40).inverse.restoresBackup)
        #expect(picture.apply(to: ["a", "b"]) == ["a", "b"] && picture.apply(to: ["a"]) == nil)
    }

    /// A delete is undone by the backup kept before its send (#327).
    @Test func aDeleteIsUndoneByItsBackup() {
        let element = MovedElement(record: 3, box: EditRect(left: 0, top: 0, right: 10, bottom: 10))
        let delete = NoteEdit.deleteElements(page: 1, elements: [element])
        #expect(delete.inverse == .restoreElements(page: 1) && delete.undoneByBackup && delete.inverse.restoresBackup)
        #expect(delete.apply(to: ["a", "b"]) == ["a", "b"])
        #expect(NoteEdit.deleteElements(page: 1, elements: []).apply(to: ["a", "b"]) == nil)
    }

    /// A paste is undone by the backup kept before its send, as an insert is (#327).
    @Test func aPasteIsUndoneByItsBackup() {
        let text = HelperElement.text("a", rect: EditRect(left: 0, top: 0, right: 10, bottom: 10), fontSize: 40)
        let paste = NoteEdit.pasteElements(page: 1, elements: [text])
        #expect(paste.inverse == .revertInsert(page: 1) && paste.undoneByBackup)
        #expect(paste.apply(to: ["a", "b"]) == ["a", "b"] && paste.apply(to: ["a"]) == nil)
        #expect(NoteEdit.pasteElements(page: 0, elements: []).apply(to: ["a"]) == nil)
        #expect(Copy.name(of: paste) == "Paste")
    }

    @Test func theMenuNamesTheEdit() {
        var history = EditHistory()
        #expect(Copy.undo(history.undoKind) == Copy.undoBare)
        history.record(.movePage(from: 0, to: 2))
        #expect(Copy.undo(history.undoKind) == "Undo Move Page")
        _ = history.undo()
        #expect(Copy.redo(history.redoKind) == "Redo Move Page")
    }

    /// The written note agrees with the model: a page move then its inverse, written with
    /// NoteWriter, gives the fixture's pages back in order.
    @Test func aWrittenMoveAndItsInverseGiveTheNoteBack() throws {
        let note = try Fixtures.note("content.note")
        let ids = note.pages.map { $0.metadata["PAGEID"] ?? "" }
        let edit = NoteEdit.movePage(from: 0, to: 2)
        guard case .movePage(let from, let to) = edit, case .movePage(let back, let into) = edit.inverse else { return }
        let moved = try NoteFile(bytes: NoteWriter.movePage(note, from: from, to: to))
        #expect(moved.pages.map { $0.metadata["PAGEID"] ?? "" } == edit.apply(to: ids))
        let restored = try NoteFile(bytes: NoteWriter.movePage(moved, from: back, to: into))
        #expect(restored.pages.map { $0.metadata["PAGEID"] ?? "" } == ids)
    }
}

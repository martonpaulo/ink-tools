import Foundation
import InkPagesTestSupport
import Testing

@testable import InkPagesKit

/// Undo and Redo aimed at the note their own edit left, against the fake tablet (#889): what was
/// written on the tablet since stays, and nothing is sent twice.
@Suite final class UndoLineageTests: FolderSuite {
    static let note = FakeTablet.note
    static let rect = EditRect(left: 10, top: 10, right: 90, bottom: 50)
    static let moved = EditRect(left: 210, top: 10, right: 290, bottom: 50)
    static let ink = Data("ink".utf8)

    init() throws {
        try super.init("undo-tests")
    }

    /// A sender over a fake tablet, both copies at `base`.
    final class Desk {
        let tablet: FakeTablet
        let copy: URL
        let outcomes = BackgroundSenderTests.Outcomes()
        let sender: BackgroundSender<Int>

        init(_ folder: URL, outlines: [String: NoteOutline] = [:]) throws {
            tablet = FakeTablet(bytes: Data("base".utf8))
            copy = folder.appending(path: "copy.note")
            try tablet.bytes.write(to: copy)
            let outcomes = outcomes
            sender = BackgroundSender(path: FakeTablet.path(tablet, folder: folder, outlines: outlines), copy: copy) {
                outcomes.add($0)
            }
        }

        var text: String { String(bytes: tablet.bytes, encoding: .utf8) ?? "" }
        var written: [String] { tablet.sent.compactMap { $0["op"] as? String } }
        var applied: [Int] {
            outcomes.all.compactMap { if case .applied(let ticket, _, _, _) = $0 { ticket } else { nil } }
        }
        /// The words of the refusal of `undo`.
        func message(of undo: Int) -> String? {
            outcomes.all.compactMap {
                if case .refused(undo, let message, _, _) = $0 { message } else { nil }
            }.first
        }
        /// The conflict note of the refusal of `undo`, by its path on the tablet.
        func conflict(of undo: Int) -> String? {
            outcomes.all.compactMap {
                if case .refused(undo, _, let conflict, _) = $0 { conflict } else { nil }
            }.first
        }

        /// The owner writes on the tablet, and the watch pulls the note.
        func ink() throws {
            tablet.bytes += UndoLineageTests.ink
            try tablet.bytes.write(to: copy)
        }

        func draw(_ edit: NoteEdit, _ ticket: Int) async {
            await sender.drew(undo: ticket) { TabletOperation(edit, note: UndoLineageTests.note, baseHash: $0) }
        }

        /// `edit` as ticket `ticket`, which takes back `target`.
        func reverse(_ target: Int, _ edit: NoteEdit, _ ticket: Int) async {
            await sender.reverse(target, with: ticket) { base, backup in
                TabletOperation(edit, note: UndoLineageTests.note, baseHash: base, backup: backup)
            }
        }
    }

    static let text = NoteEdit.insertText(page: 0, text: "once", rect: rect, fontSize: 40)
    static let other = NoteEdit.insertText(page: 1, text: "two", rect: rect, fontSize: 40)

    /// The tablet's ink written after the edit stays, and the note without the edit goes beside it,
    /// though the Mac already pulled that ink.
    @Test func inkWrittenAfterAnEditSurvivesItsUndo() async throws {
        let desk = try Desk(folder)
        await desk.draw(Self.text, 1)
        try desk.ink()
        await desk.reverse(1, Self.text.inverse, 2)
        #expect(desk.text == "baseeditedink")
        let conflict = try #require(desk.conflict(of: 2))
        #expect(desk.tablet.others[conflict] == Data("base".utf8))
        #expect(desk.message(of: 2) == WriteFailure.undoConflict(conflict).message)
        // Redo of an undo the note never took: nothing to do again.
        await desk.reverse(2, Self.text, 3)
        #expect(desk.outcomes.all.last == .dropped(3) && desk.text == "baseeditedink")
    }

    /// A Redo kept beside a newer note is the edit itself, and the bar never calls it an Undo.
    @Test func aRedoBesideANewerNoteSaysItSavedTheEdit() async throws {
        let before = FakeTablet.outline([1: Self.rect])
        // Written on since, and the stroke the edit moves is erased.
        let newer = FakeTablet.outline([2: Self.moved])
        let outlines = [
            "base": before, "baseedited": before, "baseeditededited": before, "baseeditededitedink": newer,
        ]
        let desk = try Desk(folder, outlines: outlines)
        let move = { @Sendable (rect: EditRect, base: String) in
            TabletOperation(
                note: Self.note, baseHash: base, page: 0,
                change: .placeElements([ElementPlacement(number: 1, rect: rect)]))
        }
        await desk.sender.drew(undo: 1) { move(Self.moved, $0) }
        await desk.sender.reverse(1, with: 2) { base, _ in move(Self.rect, base) }
        try desk.ink()
        await desk.sender.reverse(2, with: 3, redoes: true) { base, _ in move(Self.moved, base) }
        #expect(desk.text == "baseeditededitedink")
        let conflict = try #require(desk.conflict(of: 3))
        #expect(desk.message(of: 3) == WriteFailure.conflict(conflict).message)
    }

    /// With the note as the edits left it, each undo puts back its own note, and each redo its edit once.
    @Test func twoUndosAndTwoRedosFollowEachOther() async throws {
        let desk = try Desk(folder)
        await desk.draw(Self.text, 1)
        await desk.draw(Self.other, 2)
        await desk.reverse(2, Self.other.inverse, 3)
        #expect(desk.text == "baseedited")
        await desk.reverse(1, Self.text.inverse, 4)
        #expect(desk.text == "base")
        await desk.reverse(4, Self.text, 5)
        #expect(desk.text == "baseedited")
        await desk.reverse(3, Self.other, 6)
        #expect(desk.text == "baseeditededited" && desk.applied == [1, 2, 3, 4, 5, 6])
        await desk.reverse(6, Self.other.inverse, 7)
        await desk.reverse(5, Self.text.inverse, 8)
        #expect(desk.text == "base" && desk.tablet.others.isEmpty)
    }

    /// Ink between two edits: the second undo would take it out with the first edit, so it keeps both.
    @Test func inkBetweenTwoEditsSurvivesAChainOfUndos() async throws {
        let desk = try Desk(folder)
        await desk.draw(Self.text, 1)
        try desk.ink()
        await desk.draw(Self.other, 2)
        await desk.reverse(2, Self.other.inverse, 3)
        #expect(desk.text == "baseeditedink" && desk.applied == [1, 2, 3])
        await desk.reverse(1, Self.text.inverse, 4)
        #expect(desk.text == "baseeditedink" && desk.conflict(of: 4) != nil)
    }

    /// An edit with an inverse is undone in the newer note itself, at the element's new number.
    @Test func aMoveIsUndoneInTheNoteThatHasNewerInk() async throws {
        let before = FakeTablet.outline([1: Self.rect])
        let after = FakeTablet.outline([1: Self.moved])
        let newer = FakeTablet.outline([1: Self.rect, 2: Self.moved])
        let desk = try Desk(folder, outlines: ["base": before, "baseedited": after, "baseeditedink": newer])
        let move = TabletOperation(
            note: Self.note, baseHash: "base", page: 0,
            change: .placeElements([ElementPlacement(number: 1, rect: Self.moved)]))
        await desk.sender.drew(move, undo: 1)
        try desk.ink()
        await desk.sender.reverse(1, with: 2) { base, _ in
            TabletOperation(
                note: Self.note, baseHash: base, page: 0,
                change: .placeElements([ElementPlacement(number: 1, rect: Self.rect)]))
        }
        #expect(desk.text == "baseeditedinkedited" && desk.applied == [1, 2])
        #expect(desk.tablet.others.isEmpty)
        let sent = try #require(desk.tablet.sent.last)
        #expect("\(sent)".contains("2") && desk.written == ["modifyElements", "modifyElements"])
    }

    /// The undo of an edit whose answer is not in yet is sent after the answer, and Redo then sends
    /// the edit once more; a Redo made before the answer sends nothing.
    @Test(arguments: [true, false])
    func anUndoDuringASendAppliesOnceTheTabletAnswers(redoFirst: Bool) async throws {
        let desk = try Desk(folder)
        desk.tablet.losesEdit = .done
        desk.tablet.unplugs = true
        await desk.draw(Self.text, 1)
        #expect(desk.outcomes.all.last == .held(waiting: 1))
        await desk.reverse(1, Self.text.inverse, 2)
        if redoFirst { await desk.reverse(2, Self.text, 3) }
        desk.tablet.away = false
        await desk.sender.resume()
        if redoFirst {
            #expect(desk.outcomes.all.contains(.cancelled([2, 3])) && desk.applied == [1])
            #expect(desk.text == "baseedited" && desk.written == ["insertElements"])
            // The edit the redo kept is undone as if neither had been.
            await desk.reverse(3, Self.text.inverse, 4)
            #expect(desk.text == "base" && desk.applied == [1, 4])
        } else {
            #expect(desk.text == "base" && desk.applied == [1, 2])
            await desk.reverse(2, Self.text, 3)
            #expect(desk.text == "baseedited" && desk.written == ["insertElements", "insertElements"])
        }
    }

    /// An edit that waits is undone without reaching the tablet, and Redo sends it once.
    @Test func aWaitingEditAndItsUndoNeverLeave() async throws {
        let desk = try Desk(folder)
        desk.tablet.failEdit = .notConnected("no tablet")
        await desk.draw(Self.text, 1)
        await desk.reverse(1, Self.text.inverse, 2)
        #expect(desk.outcomes.all.last == .cancelled([1, 2]))
        desk.tablet.failEdit = nil
        await desk.sender.resume()
        #expect(desk.text == "base" && desk.applied.isEmpty)
        await desk.reverse(2, Self.text, 3)
        #expect(desk.text == "baseedited" && desk.applied == [3] && desk.written == ["insertElements"])
        await desk.reverse(3, Self.text.inverse, 4)
        #expect(desk.text == "base")
    }

    /// An edit that could not leave ends with the undo made while it was on its way.
    @Test func anEditPutBackInTheQueueEndsWithItsUndo() async throws {
        let desk = try Desk(folder)
        desk.tablet.failEdit = .notConnected("no tablet")
        await desk.draw(Self.other, 1)
        let edit = try #require(
            TabletOperation(Self.text, note: Self.note, baseHash: "base").map { QueuedEdit(operation: $0, undo: 2) })
        let restore = try #require(
            TabletOperation(Self.text.inverse, note: Self.note, baseHash: "", backup: desk.copy))
        await desk.sender.drew(restore, undo: 3, after: 2)
        await desk.sender.putBack(edit)
        #expect(desk.outcomes.all.last == .cancelled([2, 3]))
        desk.tablet.failEdit = nil
        await desk.sender.resume()
        #expect(desk.applied == [1])
    }

    /// An added page that has ink by now is not removed by the undo: both copies are kept.
    @Test func anAddedPageWithInkStaysWhenItsAddingIsUndone() async throws {
        let first = NoteOutline.Page(id: "P1", boxes: [:])
        let added = NoteOutline(pages: [first, .init(id: "P9", boxes: [:])])
        let inked = NoteOutline(pages: [first, .init(id: "P9", boxes: [1: Self.rect])])
        let desk = try Desk(
            folder,
            outlines: [
                "base": NoteOutline(pages: [first]), "baseedited": added, "baseeditedink": inked,
            ])
        let add = NoteEdit.insertPage(at: 1, template: "style_white")
        await desk.draw(add, 1)
        try desk.ink()
        await desk.reverse(1, add.inverse, 2)
        #expect(desk.text == "baseeditedink" && desk.conflict(of: 2) != nil)
    }

    /// An edit drawn after a page moved, on the same copy, goes to the page the person saw, though the
    /// move met a newer note.
    @Test func anEditAfterAPageMoveOnANewerNoteGoesToThePageItWasDrawnOn() async throws {
        let pages = FakeTablet.outline([:])
        let swapped = NoteOutline(pages: pages.pages.reversed())
        let desk = try Desk(
            folder, outlines: ["base": pages, "baseink": pages, "baseinkmoved": swapped])
        desk.tablet.openNote = Self.note
        await desk.draw(.movePage(from: 0, to: 1), 1)
        // Page 0 of the Mac is now P2.
        await desk.draw(Self.text, 2)
        desk.tablet.bytes += Self.ink
        desk.tablet.openNote = nil
        await desk.sender.resume()
        #expect(desk.applied == [1, 2] && desk.text == "baseinkmovededited")
        #expect(desk.tablet.sent.last?["page"] as? Int == 0)
    }

    /// The undo names the pages and elements as the tablet got the edit.
    @Test func anUndoIsAimedWhereTheTabletGotTheEdit() throws {
        let backup = URL(filePath: "/tmp/backup.note")
        func aimed(_ edit: TabletOperation.Change, page: Int, back: NoteEdit) -> TabletOperation? {
            var lineage = UndoLineage<Int>()
            let sent = TabletOperation(note: Self.note, baseHash: "older", page: page, change: edit)
            lineage.applied(
                QueuedEdit(operation: sent, undo: 1), sent: sent, backup: backup, before: "before", after: "after",
                exact: false)
            let template = TabletOperation(
                back, note: Self.note, baseHash: "", backup: URL(filePath: "/tmp/stand-in.note"))
            return template.flatMap { lineage.aimed($0, at: 1) }
        }
        let move = aimed(.movePage(from: 2, to: 4), page: 2, back: .movePage(from: 3, to: 1))
        #expect(move?.change == .movePage(from: 4, to: 2) && move?.page == 4 && move?.baseHash == "after")
        let add = aimed(.insertPage(template: "style_white"), page: 5, back: .removePages(at: [4]))
        #expect(add?.change == .removePages([5]) && add?.page == 5)
        let text = aimed(.insertText("a", rect: Self.rect, fontSize: 40), page: 3, back: .revertInsert(page: 1))
        #expect(text?.change == .restoreBackup(backup, restoresPages: [3]) && text?.page == 3)
        let removal = aimed(.removePages([2, 3]), page: 2, back: .restorePages(at: [1, 2]))
        #expect(removal?.change == .restoreBackup(backup))
        let placed = aimed(
            .placeElements([ElementPlacement(number: 7, rect: Self.moved)]), page: 3,
            back: .restoreElements(page: 1))
        #expect(placed?.change == .restoreBackup(backup, restoresPages: [3]))
        #expect(UndoLineage<Int>().aimed(Self.restore, at: 1) == nil)
    }

    static let restore = TabletOperation(
        note: note, baseHash: "", page: 0, change: .restoreBackup(URL(filePath: "/tmp/stand-in.note")))
}

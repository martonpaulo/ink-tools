import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

/// An edit whose answer is lost reaches the note once (#888): the tablet's ledger is asked, then the
/// note's bytes. Over the fake tablet, whose edit adds «edited» to the note and whose ledger is the
/// plugin's in short.
@Suite final class EditInDoubtTests: FolderSuite {
    static let note = FakeTablet.note
    let tablet = FakeTablet(bytes: Data("base".utf8))

    init() throws {
        try super.init("edit-in-doubt-tests")
        try Data("base".utf8).write(to: copy)
    }

    var copy: URL { folder.appending(path: "copy.note") }
    var copied: String? { try? String(contentsOf: copy, encoding: .utf8) }
    var onTablet: String { String(bytes: tablet.bytes, encoding: .utf8) ?? "" }
    var edits: Int { tablet.calls.count { $0 == "edit deleteElements" } }

    func path(stray: [Int] = [], outlines: [String: NoteOutline] = [:]) -> WritePath {
        FakeTablet.path(tablet, folder: folder, stray: stray, outlines: outlines)
    }

    static let delete = TabletOperation(note: note, baseHash: "base", page: 0, change: .deleteElements([1]))
    static let move = TabletOperation(note: note, baseHash: "base", page: 0, change: .movePage(from: 0, to: 1))

    /// The edit in doubt a send left, or a recorded failure.
    func doubt(_ operation: TabletOperation, on path: WritePath) async throws -> EditInDoubt {
        // The failure is bound first and matched after: Swift 6.3.2 on Linux fails its ownership check on a
        // `catch` that matches an enum case of a payload, a compiler crash, not a test failure.
        do {
            try await path.send(operation, copy: copy)
        } catch {
            guard case .inDoubt(let doubt, .unreachable) = error else { throw error }
            return doubt
        }
        throw CocoaError(.featureUnsupported)
    }

    // MARK: The ledger's answers

    /// The doubled edit #888 closes: the tablet applied it and the answer was lost.
    @Test func anAppliedEditWhoseAnswerIsLostIsInTheNoteOnce() async throws {
        tablet.losesEdit = .done
        guard case .applied(_, false, nil, _) = try await path().send(Self.delete, copy: copy) else {
            Issue.record("the edit is not applied")
            return
        }
        #expect(onTablet == "baseedited" && copied == "baseedited")
        #expect(tablet.calls == ["edit deleteElements", "result", "pull"])
    }

    @Test func anEditThatNeverArrivedIsSentAgainByItsKey() async throws {
        tablet.losesEdit = .notDone
        try await path().send(Self.delete, copy: copy)
        #expect(onTablet == "baseedited" && copied == "baseedited")
        #expect(edits == 2)
        #expect(tablet.ledger?.keys.map(\.self) == [Self.delete.key.text])
    }

    @Test func aRefusalWhoseAnswerIsLostKeepsItsCount() async throws {
        tablet.losesEdit = .done
        let refusal = EditRefusal(name: "pen-busy", written: 2)
        tablet.ledgerSays = .refused(refusal)
        let failure = await #expect(throws: WriteFailure.self) {
            try await self.path().send(Self.delete, copy: self.copy)
        }
        guard case .partlyWritten(.refused(refusal, _), .deleteElements([1]), readBack: true) = failure else {
            Issue.record("\(String(describing: failure))")
            return
        }
        #expect(copied == "baseedited" && edits == 1)
    }

    /// A run that began and never ended is never run again: the note's own bytes say the rest.
    @Test func anEditThatBeganIsSentAgainOnlyWhenTheNoteIsAsItWas() async throws {
        tablet.losesEdit = .notDone
        tablet.ledger = [Self.delete.key.text: .started]
        try await path().send(Self.delete, copy: copy)
        #expect(onTablet == "baseedited" && copied == "baseedited")
        #expect(
            tablet.calls == [
                "edit deleteElements", "result", "edit deleteElements", "open note", "pull", "edit deleteElements",
                "pull",
            ])
    }

    @Test func anEditThatBeganInANoteThatChangedEndsUnknown() async throws {
        tablet.losesEdit = .other
        let unknown = WriteFailure.unknown(edit: .deleteElements([1]), readBack: true)
        await #expect(throws: unknown) { try await self.path().send(Self.delete, copy: self.copy) }
        #expect(onTablet == "pen" && copied == "pen")
        #expect(unknown.hold == nil && unknown.syncAction == nil && !unknown.keptPart)
        #expect(
            unknown.message
                == "Deleting the selection: the tablet did not say whether this edit arrived. The page now shows the tablet's note. Check it, and make the edit again if it is missing."
        )
    }

    /// With no ledger, an older Device Link would apply an edit sent twice twice.
    @Test func withNoLedgerOnlyAnUnchangedNoteTakesTheEditAgain() async throws {
        tablet.ledger = nil
        tablet.losesEdit = .notDone
        try await path().send(Self.delete, copy: copy)
        #expect(onTablet == "baseedited" && edits == 2)

        tablet.bytes = Data("base".utf8)
        try Data("base".utf8).write(to: copy)
        tablet.losesEdit = .done
        await #expect(throws: WriteFailure.unknown(edit: .deleteElements([1]), readBack: true)) {
            try await self.path().send(Self.delete, copy: self.copy)
        }
        #expect(onTablet == "baseedited" && copied == "baseedited" && edits == 3)
    }

    /// The tablet saves an open note later, so its old bytes say nothing of the edit.
    @Test func anOpenNotesOldBytesDoNotSayTheEditIsMissing() async throws {
        tablet.ledger = nil
        tablet.losesEdit = .notDone
        tablet.openNote = Self.note
        await #expect(throws: WriteFailure.unknown(edit: .deleteElements([1]), readBack: true)) {
            try await self.path().send(Self.delete, copy: self.copy)
        }
        #expect(edits == 1)
    }

    /// The edit is done whatever the read back finds (#888).
    @Test func anEditWhoseAnswerIsLostWhileAnotherPageChangedStaysDone() async throws {
        tablet.losesEdit = .done
        guard
            case .applied(_, false, .otherPages([3], .deleteElements([1])), _) = try await path(stray: [3]).send(
                Self.delete, copy: copy)
        else {
            Issue.record("the edit is not applied")
            return
        }
        #expect(copied == "baseedited")
    }

    // MARK: Out of reach, and back

    @Test(arguments: [FakeTablet.Lost.done, .notDone])
    func anEditInDoubtIsSettledWhenTheTabletReturns(lost: FakeTablet.Lost) async throws {
        tablet.losesEdit = lost
        tablet.unplugs = true
        let path = path()
        let doubt = try await doubt(Self.delete, on: path)
        #expect(doubt.operation == Self.delete && copied == "base")
        // Still away: it stays in doubt.
        await #expect(throws: WriteFailure.inDoubt(doubt, .unreachable)) {
            try await path.settle(doubt, copy: self.copy)
        }
        tablet.away = false
        let settled = try await path.settle(doubt, copy: copy)
        #expect(edits == 1)
        if lost == .done {
            guard case .applied(.applied) = settled else {
                Issue.record("\(settled)")
                return
            }
            #expect(copied == "baseedited")
        } else {
            #expect(settled == .notApplied(key: Self.delete.key))
        }
    }

    // MARK: The swap of a note the Mac wrote

    @Test(arguments: [FakeTablet.Lost.done, .notDone])
    func aPushWhoseAnswerIsLostWritesTheMoveOnce(lost: FakeTablet.Lost) async throws {
        tablet.losesSwap = lost
        guard case .applied(_, false, nil, _) = try await path().send(Self.move, copy: copy) else {
            Issue.record("the move is not applied")
            return
        }
        #expect(onTablet == "basemoved" && copied == "basemoved")
        #expect(tablet.calls.count { $0 == "swap" } == (lost == .done ? 1 : 2))
    }

    @Test func aPushWhoseAnswerIsLostInANoteThatChangedEndsUnknown() async throws {
        tablet.losesSwap = .other
        await #expect(throws: WriteFailure.unknown(edit: .movePage(from: 0, to: 1), readBack: true)) {
            try await self.path().send(Self.move, copy: self.copy)
        }
        #expect(onTablet == "pen" && copied == "pen")
    }

    @Test(arguments: [FakeTablet.Lost.done, .notDone, .other])
    func aPushInDoubtIsSettledByTheNotesBytes(lost: FakeTablet.Lost) async throws {
        tablet.losesSwap = lost
        tablet.unplugs = true
        let path = path()
        let doubt = try await doubt(Self.move, on: path)
        tablet.away = false
        switch lost {
        case .done:
            guard case .applied(.applied) = try await path.settle(doubt, copy: copy) else {
                Issue.record("the move is not applied")
                return
            }
            #expect(copied == "basemoved")
        case .notDone:
            guard case .notApplied = try await path.settle(doubt, copy: copy) else {
                Issue.record("the move is not free to send")
                return
            }
        case .other:
            await #expect(throws: WriteFailure.unknown(edit: .movePage(from: 0, to: 1), readBack: true)) {
                try await path.settle(doubt, copy: self.copy)
            }
            #expect(copied == "pen")
        }
        #expect(tablet.calls.count { $0 == "swap" } == 1)
    }

    /// The scratch page of a template change never stays behind a swap that did not happen.
    @Test(arguments: [FakeTablet.Lost.done, .notDone])
    func aTemplateChangeInDoubtLeavesNoScratchPage(lost: FakeTablet.Lost) async throws {
        let page = { (id: String) in NoteOutline.Page(id: id, boxes: [:]) }
        let outlines = [
            "base": NoteOutline(pages: [page("P1")]), "baseedited": NoteOutline(pages: [page("P1"), page("S")]),
        ]
        let change = TabletOperation(
            note: Self.note, baseHash: "base", page: 0,
            change: .changeTemplate(pages: [0], template: "style_8mm_lines", scratchAdded: false))
        tablet.losesSwap = lost
        tablet.unplugs = true
        let path = path(outlines: outlines)
        let doubt = try await doubt(change, on: path)
        tablet.away = false
        tablet.onEdit = { _ in Data("base".utf8) }
        let settled = try await path.settle(doubt, copy: copy)
        if lost == .done {
            guard case .applied(.applied) = settled else {
                Issue.record("\(settled)")
                return
            }
            #expect(onTablet == "baseeditedmoved" && copied == "baseeditedmoved")
        } else {
            guard case .notApplied = settled else {
                Issue.record("\(settled)")
                return
            }
            #expect(tablet.calls.contains("edit removePage") && onTablet == "base")
        }
    }

    /// The tablet goes away again before the scratch page is out: the edit stays in doubt until it is.
    @Test func aScratchPageThatCouldNotBeRemovedIsRemovedWhenTheTabletIsBack() async throws {
        let page = { (id: String) in NoteOutline.Page(id: id, boxes: [:]) }
        let outlines = [
            "base": NoteOutline(pages: [page("P1")]), "baseedited": NoteOutline(pages: [page("P1"), page("S")]),
        ]
        tablet.losesSwap = .notDone
        tablet.unplugs = true
        let path = path(outlines: outlines)
        let first = try await doubt(
            TabletOperation(
                note: Self.note, baseHash: "base", page: 0,
                change: .changeTemplate(pages: [0], template: "style_8mm_lines", scratchAdded: false)),
            on: path)
        tablet.away = false
        tablet.failEdit = .notConnected("the cable came out")
        let failure = await #expect(throws: WriteFailure.self) { try await path.settle(first, copy: self.copy) }
        guard case .inDoubt(let second, .unreachable) = failure else {
            Issue.record("\(String(describing: failure))")
            return
        }
        #expect(onTablet == "baseedited")
        tablet.failEdit = nil
        tablet.onEdit = { _ in Data("base".utf8) }
        guard case .notApplied = try await path.settle(second, copy: copy) else {
            Issue.record("the edit is still in doubt")
            return
        }
        #expect(tablet.calls.contains("edit removePage") && onTablet == "base")
    }

    /// The Mac cannot write a template change, and the tablet goes away before the scratch page is out
    /// (#337): the edit stays in doubt, so the page goes once the tablet is back, never left in the note.
    @Test func aScratchPageLeftByAFailedWriteIsRemovedWhenTheTabletIsBack() async throws {
        let page = { (id: String) in NoteOutline.Page(id: id, boxes: [:]) }
        let outlines = [
            "base": NoteOutline(pages: [page("P1")]), "baseedited": NoteOutline(pages: [page("P1"), page("S")]),
        ]
        let tablet = tablet
        let path = FakeTablet.path(tablet, folder: folder, outlines: outlines) { _, _ in
            tablet.away = true
            throw CocoaError(.fileWriteUnknown)
        }
        let change = TabletOperation(
            note: Self.note, baseHash: "base", page: 0,
            change: .changeTemplate(pages: [0], template: "style_8mm_lines", scratchAdded: false))
        let doubt = try await doubt(change, on: path)
        #expect(onTablet == "baseedited")
        tablet.away = false
        tablet.onEdit = { _ in Data("base".utf8) }
        guard case .notApplied = try await path.settle(doubt, copy: copy) else {
            Issue.record("the edit is still in doubt")
            return
        }
        #expect(tablet.calls.contains("edit removePage") && onTablet == "base")
    }

    // MARK: A revert and a conflict note

    @Test func aRevertWhoseAnswerIsLostIsReadFromTheNote() async throws {
        let backup = folder.appending(path: "old.note")
        try Data("old".utf8).write(to: backup)
        tablet.losesSwap = .done
        try await path().restore(backup, note: Self.note, copy: copy)
        #expect(copied == "old")

        tablet.losesSwap = .other
        try Data("old".utf8).write(to: copy)
        tablet.bytes = Data("old".utf8)
        let older = folder.appending(path: "older.note")
        try Data("older".utf8).write(to: older)
        await #expect(throws: WriteFailure.unknown(edit: .restoreBackup(older), readBack: true)) {
            try await self.path().restore(older, note: Self.note, copy: self.copy)
        }
        #expect(copied == "pen")
    }

    /// An edit for a conflict note is an edit of its own there, and the message names that note.
    @Test func anEditLostInAConflictNoteNamesThatNote() async throws {
        tablet.bytes = Data("newer".utf8)
        tablet.losesEdit = .other
        let snapshot = folder.appending(path: "snapshot.note")
        try Data("base".utf8).write(to: snapshot)
        let outlines = ["base": FakeTablet.outline([1: EditRect(left: 10, top: 20, right: 110, bottom: 220)])]
            .merging(["newer": FakeTablet.outline([:])]) { one, _ in one }
        let failure = await #expect(throws: WriteFailure.self) {
            try await self.path(outlines: outlines).send(
                Self.delete, copy: self.copy, base: TabletBase(snapshot: snapshot))
        }
        let conflict = try #require(failure?.conflictNote)
        #expect(tablet.others.keys.map(\.self) == [conflict])
        #expect(failure?.message.contains("did not say whether this edit arrived there") == true)
        #expect(onTablet == "newer" && tablet.ledger?[Self.delete.key.text] == nil)
    }
}

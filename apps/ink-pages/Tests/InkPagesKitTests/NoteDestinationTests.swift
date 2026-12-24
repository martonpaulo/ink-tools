import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

/// The one step that puts a note the Mac wrote in place (#891): beside the note, read back, compared,
/// then swapped, so a cut leaves the old note or the new one, and ink added meanwhile stays.
@Suite final class NoteDestinationTests: FolderSuite {
    static let note = FakeTablet.note
    static let move = TabletOperation(note: note, baseHash: "base", page: 0, change: .movePage(from: 0, to: 1))
    let tablet = FakeTablet(bytes: Data("base".utf8))

    init() throws {
        try super.init("note-destination-tests")
        try Data("base".utf8).write(to: copy)
    }

    var copy: URL { folder.appending(path: "copy.note") }
    var copied: String? { try? String(contentsOf: copy, encoding: .utf8) }
    var onTablet: String { String(bytes: tablet.bytes, encoding: .utf8) ?? "" }

    func file(_ name: String, _ text: String) throws -> URL {
        let made = folder.appending(path: name)
        try Data(text.utf8).write(to: made)
        return made
    }

    /// Where the cable comes out of a page move: before a call, or in one.
    enum Cut: Sendable, Equatable, CaseIterable {
        case beforeOpenNote, beforeStage, inStage, beforeSwap, swapNotDone, swapDone, beforeReadBack
    }

    func cut(_ cut: Cut, callsBefore: Int = 0) {
        switch cut {
        case .beforeOpenNote: tablet.unplugsAfter = callsBefore
        case .beforeStage: tablet.unplugsAfter = callsBefore + 1
        case .beforeSwap: tablet.unplugsAfter = callsBefore + 2
        case .beforeReadBack: tablet.unplugsAfter = callsBefore + 3
        case .inStage:
            tablet.cutsStage = true
            tablet.unplugs = true
        case .swapNotDone, .swapDone:
            tablet.losesSwap = cut == .swapDone ? .done : .notDone
            tablet.unplugs = true
        }
    }

    /// The acceptance criterion: whatever the step, the note is whole, and once the tablet is back the
    /// edit is in it once.
    @Test(arguments: Cut.allCases)
    func aCutAtAnyStepLeavesTheOldNoteOrTheNewOne(at step: Cut) async throws {
        cut(step)
        let path = FakeTablet.path(tablet, folder: folder)
        let failure = await #expect(throws: WriteFailure.self) { try await path.send(Self.move, copy: self.copy) }
        let moved = step == .swapDone || step == .beforeReadBack
        #expect(onTablet == (moved ? "basemoved" : "base"))
        #expect(tablet.others.isEmpty && copied == "base")

        tablet.away = false
        var applied = false
        if case .inDoubt(let doubt, .unreachable) = failure {
            if case .applied = try await path.settle(doubt, copy: copy) { applied = true }
        } else {
            // It never left, so it waits in the queue as it is.
            #expect(failure?.hold == .unreachable)
        }
        #expect(applied == moved)
        if !applied { try await path.send(Self.move, copy: copy) }
        #expect(onTablet == "basemoved" && copied == "basemoved")
        #expect(tablet.parts.isEmpty && tablet.others.isEmpty)
    }

    @Test(arguments: Cut.allCases)
    func aRevertCutAtAnyStepLeavesTheOldNoteOrTheBackup(at step: Cut) async throws {
        cut(step, callsBefore: 1)
        let backup = try file("old.note", "old")
        let path = FakeTablet.path(tablet, folder: folder)
        await #expect(throws: WriteFailure.self) {
            try await path.restore(backup, note: Self.note, copy: self.copy)
        }
        #expect(onTablet == (step == .swapDone || step == .beforeReadBack ? "old" : "base"))
        #expect(tablet.others.isEmpty && copied == "base")
    }

    /// Half a copy that comes back as a finished one is compared, never put in place.
    @Test func aCopyCutInTheMiddleIsSentAgainBeforeTheSwap() async throws {
        tablet.cutsStage = true
        try await FakeTablet.path(tablet, folder: folder).send(Self.move, copy: copy)
        #expect(onTablet == "basemoved" && copied == "basemoved")
        #expect(tablet.calls == ["edit openNote", "stage", "stage", "swap", "pull"])
    }

    /// The acceptance criterion: ink added between the read and the swap, and the edit, are both kept.
    @Test func inkAddedBetweenTheReadAndTheSwapStaysWithTheEdit() async throws {
        tablet.inksBeforeSwap = Data("ink".utf8)
        let outlines = ["base": FakeTablet.outline([:]), "baseink": FakeTablet.outline([:])]
        let result = try await FakeTablet.path(tablet, folder: folder, outlines: outlines).send(Self.move, copy: copy)
        guard case .applied(let backup, true, nil, _) = result else {
            Issue.record("\(result)")
            return
        }
        #expect(onTablet == "baseinkmoved" && copied == "baseinkmoved")
        #expect(try String(contentsOf: backup, encoding: .utf8) == "baseink")
        #expect(tablet.parts.isEmpty && tablet.others.isEmpty)
    }

    @Test func aRevertOfANoteThatGotInkMeanwhileGoesBesideIt() async throws {
        tablet.inksBeforeSwap = Data("ink".utf8)
        let backup = try file("old.note", "old")
        let failure = await #expect(throws: WriteFailure.self) {
            try await FakeTablet.path(self.tablet, folder: self.folder).restore(
                backup, note: Self.note, copy: self.copy)
        }
        guard case .restoreConflict(let conflict) = failure else {
            Issue.record("\(String(describing: failure))")
            return
        }
        #expect(onTablet == "baseink" && tablet.others == [conflict: Data("old".utf8)])
    }

    /// A template change adds a scratch page first: ink added beside it stays, and the page goes.
    @Test func aTemplateChangeOnANoteThatGotInkMeanwhileLeavesNoScratchPage() async throws {
        let page = { (id: String) in NoteOutline.Page(id: id, boxes: [:]) }
        let one = NoteOutline(pages: [page("P1")])
        let two = NoteOutline(pages: [page("P1"), page("S")])
        let outlines = ["base": one, "baseink": one, "baseedited": two, "baseeditedink": two, "baseinkedited": two]
        tablet.onEdit = { data in
            let text = String(bytes: data, encoding: .utf8) ?? ""
            return Data((text == "baseeditedink" ? "baseink" : text + "edited").utf8)
        }
        tablet.inksBeforeSwap = Data("ink".utf8)
        let change = TabletOperation(
            note: Self.note, baseHash: "base", page: 0,
            change: .changeTemplate(pages: [0], template: "style_8mm_lines", scratchAdded: false))
        let result = try await FakeTablet.path(tablet, folder: folder, outlines: outlines).send(change, copy: copy)
        guard case .applied(_, true, nil, _) = result else {
            Issue.record("\(result)")
            return
        }
        #expect(tablet.calls.count { $0 == "edit removePage" } == 1)
        #expect(onTablet == "baseinkeditedmoved")
    }

    /// A note already at the conflict note's name is never replaced.
    @Test func aTakenConflictNameStaysAsItIs() async throws {
        let clock = Date(timeIntervalSince1970: 1_800_000_000)
        let taken = ConflictName.path(for: Self.note, at: clock)
        tablet.others[taken] = Data("another".utf8)
        tablet.bytes = Data("newer".utf8)
        let backup = try file("old.note", "old")
        let free = ConflictName.path(for: Self.note, at: clock, copy: 2)
        #expect(free.hasSuffix(" 2.note"))
        await #expect(throws: WriteFailure.restoreConflict(free)) {
            try await FakeTablet.path(self.tablet, folder: self.folder, now: { clock }).restore(
                backup, note: Self.note, copy: self.copy)
        }
        #expect(tablet.others == [taken: Data("another".utf8), free: Data("old".utf8)] && onTablet == "newer")
    }

    /// A note that changes at every try is left alone, and the edit is taken back.
    @Test func aNoteThatNeverRestsKeepsItsInk() async throws {
        let restless = Restless(tablet)
        let outlines = ["base": FakeTablet.outline([:])]
        await #expect(throws: WriteFailure.staleBase) {
            try await FakeTablet.path(restless, folder: self.folder, outlines: outlines).send(
                Self.move, copy: self.copy)
        }
        #expect(onTablet == "base" && copied == "base")
    }

    /// The fake tablet, whose note is another one at every swap.
    final class Restless: TabletConnection, @unchecked Sendable {
        let tablet: FakeTablet
        init(_ tablet: FakeTablet) { self.tablet = tablet }
        func openNote(waking: Bool) async throws(ConnectionFailure) -> OpenNote {
            try await tablet.openNote(waking: waking)
        }
        func edit(note: String, operations: URL) async throws(ConnectionFailure) -> EditAnswer {
            try await tablet.edit(note: note, operations: operations)
        }
        func result(of edit: EditKey) async throws(ConnectionFailure) -> EditState { try await tablet.result(of: edit) }
        func stage(_ local: URL, for note: String) async throws(ConnectionFailure) -> String {
            try await tablet.stage(local, for: note)
        }
        func swap(_ note: String, part: String, replacing: String?) async throws(ConnectionFailure) -> Bool { false }
        func discard(for note: String) async throws(ConnectionFailure) { try await tablet.discard(for: note) }
        func pull(_ note: String, to destination: URL) async throws(ConnectionFailure) {
            try await tablet.pull(note, to: destination)
        }
        func templates() async throws(ConnectionFailure) -> [PageTemplateChoice] { try await tablet.templates() }
    }
}

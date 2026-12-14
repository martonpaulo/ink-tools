import Foundation
import NoteEditorKit
import Testing

@testable import NoteEditor
@testable import NoteFormat

// A refusal after Device Link wrote some of the request's operations (#470): the Mac keeps what the
// tablet kept. Extensions of the two suites, whose bodies are at their length limit.

extension WritePathTests {
    /// The loss #470 closes: a refusal naming the operations written leaves them on the tablet, so
    /// the Mac's copy takes the tablet's note instead of keeping the one before the send.
    @Test func aRefusalAfterWrittenOperationsBringsTheTabletsNoteIntoTheCopy() async throws {
        let tablet = FakeTablet(bytes: Data("base".utf8))
        let refusal = InkctlFailure.failed(
            "bad-request: operation 4 (modifyElements): element 508 has no file; operations 1 to 3 were written")
        tablet.failEdit = refusal
        tablet.writesBeforeFailing = true
        let copy = try copy()
        let operation = TabletOperation(note: Self.note, baseHash: "base", page: 1, change: .deleteElements([1]))
        let failure = WriteFailure.partlyWritten(refusal, edit: .deleteElements([1]), readBack: true)
        await #expect(throws: failure) {
            try await self.path(tablet).send(operation, copy: copy)
        }
        #expect(try String(contentsOf: copy, encoding: .utf8) == "baseedited")
        #expect(tablet.calls.last == "pull")
        #expect(failure.message.hasPrefix("Deleting the selection stopped partway"))
        #expect(failure.message.contains("Revert to Backup") && failure.message.hasSuffix(refusal.words))
        // Sending it again would write the kept part twice.
        #expect(failure.syncAction == nil && failure.hold == nil)
    }

    /// The read back of a partly written edit fails: the refusal still names the part kept, and a
    /// lost connection never makes the edit wait to be sent again (#470 audit).
    @Test func aPartlyWrittenEditWhoseReadBackFailsIsNeverSentAgain() async throws {
        let refusal = InkctlFailure.failed(
            "tablet-refused: operation 2 (insertElements): code 802; operation 1 was written")
        let operation = TabletOperation(note: Self.note, baseHash: "base", page: 1, change: .deleteElements([1]))
        let failure = WriteFailure.partlyWritten(refusal, edit: .deleteElements([1]), readBack: false)
        for stray in [[], [3]] {
            let tablet = FakeTablet(bytes: Data("base".utf8))
            tablet.failEdit = refusal
            tablet.writesBeforeFailing = true
            let copy = try copy()
            // With no stray page the read back loses the tablet; with page 3 it finds another page changed.
            let writer = stray.isEmpty ? PullLost(tablet) as any TabletWriting : tablet
            await #expect(throws: failure) {
                try await Self.path(writer, folder: self.folder, stray: stray).send(operation, copy: copy)
            }
            #expect(try String(contentsOf: copy, encoding: .utf8) == "base")
        }
        #expect(failure.hold == nil && failure.message.contains("could not read the note back"))
    }

    /// The fake tablet, whose every pull loses the connection.
    final class PullLost: TabletWriting, @unchecked Sendable {
        let tablet: FakeTablet
        init(_ tablet: FakeTablet) { self.tablet = tablet }
        func openNote(waking: Bool) async throws(InkctlFailure) -> OpenNote {
            try await tablet.openNote(waking: waking)
        }
        func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer {
            try await tablet.edit(note: note, operations: operations)
        }
        func push(_ local: URL, to note: String) async throws(InkctlFailure) {
            try await tablet.push(local, to: note)
        }
        func pull(_ note: String, to destination: URL) async throws(InkctlFailure) {
            throw .notConnected("no tablet on USB")
        }
        func templates() async throws(InkctlFailure) -> [PageTemplateChoice] { try await tablet.templates() }
    }

    @Test func onlyARefusalNamingWrittenOperationsSaysSomeWereWritten() {
        let written = { (failure: InkctlFailure) in failure.namesWrittenOperations }
        #expect(written(.failed("tablet-refused: operation 2 (x): y; operation 1 was written")))
        #expect(written(.failed("bad-request: operation 4 (x): y; operations 1 to 3 were written")))
        #expect(!written(.failed("bad-request: operation 4 (x): y; nothing was written")))
        #expect(!written(.failed("tablet-refused: operation 1 (x): y")))
        #expect(!written(.notConnected("operations 1 to 3 were written")))
    }
}

extension NoteEditorTests {
    /// The loss #470 closes: a refusal after the tablet wrote part of the request shows the note as
    /// the tablet kept it, never the copy before the send, and leaves nothing to undo.
    @Test func aRefusalAfterWrittenOperationsShowsWhatTheTabletKept() async throws {
        let editor = try editor()
        let before = Self.ids(editor.shown)
        let template = try #require(editor.noteTemplates.first?.value)
        tabletApplies { @Sendable in try NotePreview.insertingPage($0, at: 1, like: 0) }
        tablet.failEdit = .failed(
            "device-link edit: bad-request: operation 2 (insertPage): no; operation 1 was written")
        tablet.writesBeforeFailing = true
        #expect(editor.insertPage(at: 1, template: template))
        await settle(editor)
        #expect(editor.refusal?.hasPrefix("Adding a page stopped partway") == true)
        #expect(editor.refusal?.contains("operation 1 was written") == true)
        #expect(editor.history.undoKind == nil)
        #expect(Self.ids(editor.shown) == (try Self.ids(tablet.bytes)))
        #expect(editor.shown.pages.count == before.count + 1)
    }

    /// An edit undone while it was on the tablet, which then stopped partway: the part the tablet
    /// kept comes back on a page the person had put back, so the bar says why (#470 re-audit).
    @Test func aPartlyWrittenEditUndoneOnItsWaySaysWhatTheTabletKept() async throws {
        let gated = GatedTablet(tablet)
        let editor = NoteEditor(
            tabletPath: WritePathTests.note, copy: copy, base: try NoteFile(data: original), tablet: gated,
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
        tabletApplies { @Sendable in try NotePreview.insertingPage($0, at: 1, like: 0) }
        tablet.failEdit = .failed(
            "device-link edit: bad-request: operation 2 (insertText): no; operation 1 was written")
        tablet.writesBeforeFailing = true
        let box = EditRect(left: 200, top: 1600, right: 1400, bottom: 1900)
        #expect(editor.insertText(page: 0, text: "On its way", rect: box, fontSize: 160))
        await until { gated.waiting }
        // Edit › Undo that came after the edit left the queue but before its start was handled:
        // the edit is taken back once the tablet answers (`undo()`'s drop that fails).
        let ticket = try #require(editor.pending.first?.ticket)
        editor.undo()
        editor.undoWhenApplied.insert(ticket)
        #expect(editor.history.redoKind != nil)
        gated.release()
        await settle(editor)
        #expect(editor.refusal?.hasPrefix("Adding the text box stopped partway") == true)
        #expect(Self.ids(editor.shown) == (try Self.ids(tablet.bytes)))
        // A redo would send the whole edit again on top of the part the tablet kept.
        #expect(editor.history.redoKind == nil)
    }

    /// Waits, bounded, until `done` holds; the assertion after it fails a hang.
    func until(_ done: () -> Bool) async {
        for _ in 0..<500 where !done() {
            // timing-independent: a poll on the state with a deadline; the assertion after it fails a hang.
            try? await Task.sleep(for: .milliseconds(10))
        }
    }

    /// The fake tablet, whose edits wait until the test lets them go.
    final class GatedTablet: TabletWriting, @unchecked Sendable {
        let tablet: WritePathTests.FakeTablet
        private let lock = NSLock()
        private var gate: CheckedContinuation<Void, Never>?
        private var open = false

        init(_ tablet: WritePathTests.FakeTablet) { self.tablet = tablet }

        func openNote(waking: Bool) async throws(InkctlFailure) -> OpenNote {
            try await tablet.openNote(waking: waking)
        }

        var waiting: Bool { lock.withLock { gate != nil } }

        func release() {
            let held = lock.withLock {
                open = true
                defer { gate = nil }
                return gate
            }
            held?.resume()
        }

        func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer {
            // timing-independent: the edit waits on the test's release, never on a time.
            await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                let go = lock.withLock {
                    if !open { gate = continuation }
                    return open
                }
                if go { continuation.resume() }
            }
            return try await tablet.edit(note: note, operations: operations)
        }
        func push(_ local: URL, to note: String) async throws(InkctlFailure) {
            try await tablet.push(local, to: note)
        }
        func pull(_ note: String, to destination: URL) async throws(InkctlFailure) {
            try await tablet.pull(note, to: destination)
        }
        func templates() async throws(InkctlFailure) -> [PageTemplateChoice] { try await tablet.templates() }
    }

    /// A copy the Mac cannot read again after a refusal is never shown as the tablet's note: the
    /// bar says so and keeps the refusal's words (#470 audit).
    @Test func aRefusalWhoseCopyCannotBeReadSaysSo() async throws {
        let editor = try editor()
        let template = try #require(editor.noteTemplates.first?.value)
        try FileManager.default.removeItem(at: copy)
        #expect(editor.insertPage(at: 1, template: template))
        await settle(editor)
        let refusal = try #require(editor.refusal)
        #expect(refusal == WriteFailure.copyUnreadable)
    }
}

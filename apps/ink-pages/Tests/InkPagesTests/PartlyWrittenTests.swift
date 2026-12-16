import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

@testable import InkPages
@testable import NoteFormat

// A refusal after Device Link wrote some of the request's operations (#470): the Mac keeps what the
// tablet kept. An extension of EditSessionTests, whose body is at its length limit; the send's half is
// PartlyWrittenSendTests in InkPagesKitTests.

extension EditSessionTests {
    /// The loss #470 closes: a refusal after the tablet wrote part of the request shows the note as
    /// the tablet kept it, never the copy before the send, and leaves nothing to undo.
    @Test func aRefusalAfterWrittenOperationsShowsWhatTheTabletKept() async throws {
        let editor = try editor()
        let before = Self.ids(editor.shown)
        let template = try #require(editor.noteTemplates.first?.value)
        tabletApplies { @Sendable in try NotePreview.insertingPage($0, at: 1, like: 0) }
        tablet.failEdit = .refused(
            EditRefusal(name: "bad-request", written: 1),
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
        let editor = EditSession(
            tabletPath: FakeTablet.note, copy: copy, base: try NoteFile(data: original), tablet: gated,
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
        tabletApplies { @Sendable in try NotePreview.insertingPage($0, at: 1, like: 0) }
        tablet.failEdit = .refused(
            EditRefusal(name: "bad-request", written: 1),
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
        let tablet: FakeTablet
        private let lock = NSLock()
        private var gate: CheckedContinuation<Void, Never>?
        private var open = false

        init(_ tablet: FakeTablet) { self.tablet = tablet }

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
        func result(of edit: EditKey) async throws(InkctlFailure) -> EditState { try await tablet.result(of: edit) }
        func stage(_ local: URL, for note: String) async throws(InkctlFailure) -> String {
            try await tablet.stage(local, for: note)
        }
        func swap(_ note: String, part: String, replacing: String?) async throws(InkctlFailure) -> Bool {
            try await tablet.swap(note, part: part, replacing: replacing)
        }
        func discard(for note: String) async throws(InkctlFailure) { try await tablet.discard(for: note) }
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

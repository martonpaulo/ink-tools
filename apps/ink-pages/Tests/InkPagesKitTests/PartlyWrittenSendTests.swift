import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

// A refusal after Device Link wrote some of the request's operations (#470): the Mac keeps what the
// tablet kept. An extension of WritePathTests, whose body is at its length limit; the editor's half
// is PartlyWrittenTests in InkPagesTests.

extension WritePathTests {
    /// The loss #470 closes: a refusal naming the operations written leaves them on the tablet, so
    /// the Mac's copy takes the tablet's note instead of keeping the one before the send.
    @Test func aRefusalAfterWrittenOperationsBringsTheTabletsNoteIntoTheCopy() async throws {
        let tablet = FakeTablet(bytes: Data("base".utf8))
        let refusal = InkctlFailure.refused(
            EditRefusal(name: "bad-request", written: 3),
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
        let refusal = InkctlFailure.refused(
            EditRefusal(name: "tablet-refused", written: 1),
            "tablet-refused: operation 2 (insertElements): code 802; operation 1 was written")
        let operation = TabletOperation(note: Self.note, baseHash: "base", page: 1, change: .deleteElements([1]))
        let failure = WriteFailure.partlyWritten(refusal, edit: .deleteElements([1]), readBack: false)
        let tablet = FakeTablet(bytes: Data("base".utf8))
        tablet.failEdit = refusal
        tablet.writesBeforeFailing = true
        let copy = try copy()
        await #expect(throws: failure) {
            try await FakeTablet.path(PullLost(tablet), folder: self.folder).send(operation, copy: copy)
        }
        #expect(try String(contentsOf: copy, encoding: .utf8) == "base")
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
        func result(of edit: EditKey) async throws(InkctlFailure) -> EditState { try await tablet.result(of: edit) }
        func stage(_ local: URL, for note: String) async throws(InkctlFailure) -> String {
            try await tablet.stage(local, for: note)
        }
        func swap(_ note: String, part: String, replacing: String?) async throws(InkctlFailure) -> Bool {
            try await tablet.swap(note, part: part, replacing: replacing)
        }
        func discard(for note: String) async throws(InkctlFailure) { try await tablet.discard(for: note) }
        func pull(_ note: String, to destination: URL) async throws(InkctlFailure) {
            throw .notConnected("no tablet on USB")
        }
        func templates() async throws(InkctlFailure) -> [PageTemplateChoice] { try await tablet.templates() }
    }

    /// The count comes from the answer's numbers: a sentence that names written operations beside a
    /// count of none is an edit that wrote nothing (#888).
    @Test func theCountNotTheSentenceSaysWhatWasWritten() async throws {
        let sentence = "tablet-refused: operation 4 (insertElements): code 802; operations 1 to 3 were written"
        let operation = TabletOperation(note: Self.note, baseHash: "base", page: 1, change: .deleteElements([1]))
        for (refusal, kept) in [
            (EditRefusal(name: "tablet-refused"), false), (EditRefusal(name: "tablet-refused", written: 3), true),
            (EditRefusal(name: "tablet-refused", partial: true), true),
        ] {
            for words in [sentence, "code 802"] {
                let tablet = FakeTablet(bytes: Data("base".utf8))
                tablet.failEdit = .refused(refusal, words)
                tablet.writesBeforeFailing = kept
                let copy = try copy()
                let failure: WriteFailure =
                    kept
                    ? .partlyWritten(.refused(refusal, words), edit: .deleteElements([1]), readBack: true)
                    : .tablet(.refused(refusal, words))
                await #expect(throws: failure) { try await self.path(tablet).send(operation, copy: copy) }
                #expect(failure.keptPart == kept)
                #expect(try String(contentsOf: copy, encoding: .utf8) == (kept ? "baseedited" : "base"))
            }
        }
    }
}

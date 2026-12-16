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
                try await FakeTablet.path(writer, folder: self.folder, stray: stray).send(operation, copy: copy)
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

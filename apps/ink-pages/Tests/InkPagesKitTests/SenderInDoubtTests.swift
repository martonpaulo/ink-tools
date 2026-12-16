import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

// The sender while the tablet may have an edit whose answer was lost (#888). An extension of
// BackgroundSenderTests, whose helpers it uses; how one edit is settled is EditInDoubtTests.
extension BackgroundSenderTests {
    static let insert = TabletOperation(
        note: note, baseHash: "base", page: 0, change: .insertText("once", rect: first, fontSize: 40))

    /// The operations the tablet wrote, in order.
    static func written(_ tablet: FakeTablet) -> [String] { tablet.sent.compactMap { $0["op"] as? String } }

    static func applied(_ outcomes: Outcomes) -> [Int] {
        outcomes.all.compactMap { if case .applied(let ticket, _, _, _) = $0 { ticket } else { nil } }
    }

    static func unknown(_ outcomes: Outcomes) -> [Int] {
        outcomes.all.compactMap { if case .unknown(let ticket, _, _) = $0 { ticket } else { nil } }
    }

    /// A sender whose first edit, an insert, lost its answer with the cable.
    func inDoubt(_ lost: FakeTablet.Lost) async throws -> (FakeTablet, Outcomes, BackgroundSender<Int>) {
        let (tablet, outcomes, sender) = try sender()
        tablet.losesEdit = lost
        tablet.unplugs = true
        await sender.drew(Self.insert, undo: 1)
        #expect(outcomes.all == [.started(1), .inDoubt(1), .held(waiting: 1)])
        return (tablet, outcomes, sender)
    }

    /// The cable comes out as the tablet answers: the note has the element once when it is back,
    /// whether or not the edit had arrived, and the second edit waits until that is known.
    @Test(arguments: [FakeTablet.Lost.done, .notDone])
    func anUnpluggedEditIsSettledBeforeTheNextIsSent(lost: FakeTablet.Lost) async throws {
        let (tablet, outcomes, sender) = try await inDoubt(lost)
        await sender.drew(Self.delete(5), undo: 2)
        #expect(outcomes.all.last == .held(waiting: 2))
        // Still away: nothing is sent, and the edit stays in doubt.
        await sender.resume()
        #expect(outcomes.all.last == .held(waiting: 2) && Self.applied(outcomes).isEmpty)

        tablet.away = false
        tablet.calls = []
        await sender.resume()
        #expect(tablet.calls.first == "result")
        #expect(Self.written(tablet) == ["insertElements", "deleteElements"])
        #expect(tablet.bytes == Data("baseeditededited".utf8))
        #expect(Self.applied(outcomes) == [1, 2] && Self.unknown(outcomes).isEmpty)
    }

    /// A ledger that cannot tell, or none (an older Device Link or `inkctl`): a note that did not
    /// change gets the edit, and a changed one is never written again.
    @Test(arguments: [FakeTablet.Lost.done, .notDone], [EditState.started, .noLedger])
    func withNoAnswerFromTheLedgerTheNoteDecides(lost: FakeTablet.Lost, state: EditState) async throws {
        let (tablet, outcomes, sender) = try await inDoubt(lost)
        tablet.away = false
        tablet.ledgerSays = state
        if state == .noLedger { tablet.ledger = nil }
        await sender.resume()
        #expect(Self.written(tablet) == ["insertElements"])
        #expect(tablet.bytes == Data("baseedited".utf8))
        if state == .noLedger, lost == .done {
            #expect(Self.unknown(outcomes) == [1] && Self.applied(outcomes).isEmpty)
        } else {
            #expect(Self.applied(outcomes) == [1] && Self.unknown(outcomes).isEmpty)
        }
    }

    /// No nudge joins the edit in doubt, and no Undo takes it off the queue.
    @Test func anEditInDoubtIsFrozen() async throws {
        let (tablet, outcomes, sender) = try sender()
        tablet.losesEdit = .done
        tablet.unplugs = true
        await sender.nudged(Self.nudge(1), undo: 1)
        await sender.endRun()
        await sender.nudged(Self.nudge(2), undo: 2)
        await sender.endRun()
        #expect(outcomes.all.last == .held(waiting: 2))
        let dropped = await sender.drop(1)
        #expect(!dropped)
        tablet.away = false
        await sender.resume()
        #expect(Self.applied(outcomes) == [1, 2] && Self.written(tablet).count == 2)
    }

    /// Drop Edits with one in doubt: that one ends unknown, never taken back nor sent again.
    @Test func aDroppedEditInDoubtIsUnknownAndNeverSentAgain() async throws {
        let (tablet, outcomes, sender) = try await inDoubt(.notDone)
        await sender.drew(Self.delete(5), undo: 2)
        let (waiting, unknown) = await sender.dropAll()
        let message = WriteFailure.unknown(edit: Self.insert.change, readBack: false).message
        #expect(waiting == [2] && unknown == .unknown(1, message: message))
        tablet.away = false
        await sender.resume()
        await sender.drew(Self.delete(6), undo: 3)
        #expect(Self.written(tablet) == ["deleteElements"] && Self.applied(outcomes) == [3])
    }

    /// The undo of an edit the note does not have for certain is not sent: the inverse of an added
    /// page would remove one of the person's own. The same for one that comes after the answer.
    @Test(arguments: [true, false])
    func theUndoOfAnEditThatDidNotArriveIsNotSent(refused: Bool) async throws {
        let (tablet, outcomes, sender) = try sender(failing: refused ? Self.unreachable : nil)
        if !refused {
            tablet.losesEdit = .other
            tablet.unplugs = true
        }
        let add = TabletOperation(
            note: Self.note, baseHash: "base", page: 1, change: .insertPage(template: "style_white"))
        let remove = TabletOperation(note: Self.note, baseHash: "base", page: 1, change: .removePages([1]))
        await sender.drew(add, undo: 1)
        await sender.drew(remove, undo: 2, after: 1)
        tablet.away = false
        tablet.failEdit = refused ? .failed("tablet-refused: insert: code 802") : nil
        await sender.resume()
        tablet.failEdit = nil
        await sender.drew(remove, undo: 3, after: 1)
        #expect(outcomes.all.suffix(2) == [.dropped(2), .dropped(3)])
        #expect(!Self.written(tablet).contains("removePage"))
        #expect(Self.unknown(outcomes) == (refused ? [] : [1]))
    }
}

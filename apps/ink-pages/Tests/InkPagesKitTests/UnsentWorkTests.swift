import Foundation
import InkPagesKit
import Testing

/// What closing a window would lose (#886): the count the question names and what a saved copy keeps.
@Suite struct UnsentWorkTests {
    private static func textBox(_ text: String, before: String? = nil) -> TextDraft {
        TextDraft(page: 0, origin: .zero, width: 400, text: text, fontSize: 40, before: before.map { ($0, 40) })
    }

    @Test func nothingWaitingIsNoWork() {
        #expect(UnsentWork().isEmpty && UnsentWork(edits: 0).isEmpty)
    }

    @Test func eachEditAndEachDraftCountsOnce() {
        let work = UnsentWork(
            edits: 3, inDoubt: 1, onTheirWay: 1, leftOutOfCopy: 2, textBox: Self.textBox("Seeds"), picture: true)
        #expect(work.count == 5)
        #expect(work.leftOutOfCopy == 4)
    }

    /// Closing the text box would send nothing, so closing the window loses nothing.
    @Test(arguments: [textBox(""), textBox(" \n"), textBox("Seeds", before: "Seeds"), textBox("", before: "Seeds")])
    func aTextBoxWithNothingToSendIsNoWork(draft: TextDraft) {
        #expect(UnsentWork(edits: 0, textBox: draft).isEmpty)
    }

    @Test(arguments: [textBox("Seeds"), textBox("Seeds 2", before: "Seeds")])
    func aTypedTextBoxIsWorkNoCopyHolds(draft: TextDraft) {
        let work = UnsentWork(edits: 0, textBox: draft)
        #expect(work.count == 1 && work.leftOutOfCopy == 1)
    }

    @Test func aPlacedPictureIsWorkNoCopyHolds() {
        let work = UnsentWork(edits: 0, picture: true)
        #expect(work.count == 1 && work.leftOutOfCopy == 1)
    }

    @Test func notesAddUp() {
        let work = [
            UnsentWork(edits: 2, inDoubt: 1, leftOutOfCopy: 1), UnsentWork(edits: 0, textBox: Self.textBox("Seeds")),
            UnsentWork(edits: 1, onTheirWay: 1, picture: true),
        ].reduce(UnsentWork(), +)
        #expect(work.count == 5 && work.edits == 3 && work.inDoubt == 1 && work.onTheirWay == 1)
        #expect(work.textBoxes == 1 && work.pictures == 1 && work.leftOutOfCopy == 3)
    }
}

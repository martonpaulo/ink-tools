import CoreGraphics
import InkPagesKit
import NoteFormat
import Testing

@testable import InkPages

/// Edit › Duplicate (#335): the copy lands `pasteOffset` down and right, the next Duplicate repeats
/// the step from the copy still on its way, and the copy the note holds is selected.
@MainActor
extension EditSessionTests {
    @Test func duplicateOffsetsTheCopyAndASecondOneRepeatsTheStep() async throws {
        let editor = try editor()
        editor.pictureFolder = { self.folder }
        tabletApplies { @Sendable in $0 }
        let records = Set(try selection().map(\.record))
        let source = try #require(editor.clipping(records: records, page: 0)).frame
        #expect(editor.duplicate(records: records, page: 0))
        // Nothing selected any more: the second Command-D repeats from the copy on its way.
        #expect(editor.duplicate(records: [], page: 0))
        let boxes = editor.pending.compactMap { waiting -> EditRect? in
            guard case .pasteElements(0, let elements) = waiting.edit else { return nil }
            return elements.dropFirst().reduce(elements[0].box) { $0.union($1.box) }
        }
        let offset = EditSession.pasteOffset
        try #require(boxes.count == 2)
        for (step, box) in boxes.enumerated() {
            // Within two pixels: the centre and the box's edges are each rounded to whole pixels.
            #expect(abs(box.left - source.left - offset * (step + 1)) <= 2)
            #expect(abs(box.top - source.top - offset * (step + 1)) <= 2)
        }
        #expect(editor.isDuplicate(editor.history.undoKind))
        await settle(editor)
        #expect(tablet.sent.filter { $0["op"] as? String == "insertElements" }.count == 2)
        #expect(editor.duplicateOnItsWay == nil)
    }

    @Test func duplicateOfNothingMakesNoEdit() throws {
        let editor = try editor()
        #expect(!editor.duplicate(records: [], page: 0))
        #expect(editor.pending.isEmpty && editor.refusal == Copy.cannotDuplicate)
    }

    @Test func theCopyTheNoteHoldsIsSelectedUnlessSomethingElseIs() async throws {
        let pages = PageImages(note: try NoteFile(data: original))
        let record = try #require(try selection().last?.record)
        let viewer = PageViewer()
        await viewer.select(EditSession.CopyLanded(page: 0, records: [record]), in: pages)
        let selected = try #require(viewer.selected(in: pages, on: 0))
        #expect(selected.items.map(\.record) == [record])
        await viewer.select(EditSession.CopyLanded(page: 0, records: []), in: pages)
        #expect(viewer.selected(in: pages, on: 0)?.items.map(\.record) == [record])
    }
}

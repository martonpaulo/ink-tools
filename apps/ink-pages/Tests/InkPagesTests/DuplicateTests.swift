import CoreGraphics
import Foundation
import InkPagesKit
import InkPagesTestSupport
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

    /// An editor of `shapes-tablet.note`: a line, a rectangle and an ellipse made on the Manta as the
    /// tablet's own shapes. The ellipse's outline alone has 6091 points.
    func shapesEditor() throws -> EditSession {
        let data = try Fixtures.data("shapes-tablet.note")
        try data.write(to: copy)
        let editor = EditSession(
            tabletPath: FakeTablet.note, copy: copy, base: try NoteFile(data: data), tablet: FakeTablet(bytes: data),
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
        editor.pictureFolder = { self.folder }
        return editor
    }

    /// The three shapes go as shapes, in a request the tablet reads (#884): copied as strokes they
    /// made a request over 64 KB.
    @Test func duplicatedShapesStayShapesInASmallRequest() throws {
        let editor = try shapesEditor()
        #expect(editor.duplicate(records: [0, 1, 2], page: 0))
        let edit = try #require(editor.pending.last?.edit)
        let operation = try #require(TabletOperation(edit, note: FakeTablet.note, baseHash: ""))
        let json = try JSONEncoder().encode(operation.helperOperations)
        #expect(json.count < 64 * 1024)
        let sent = try #require(try JSONSerialization.jsonObject(with: json) as? [[String: Any]])
        let elements = try #require(sent.first?["elements"] as? [[String: Any]])
        #expect(elements.map { $0["shape"] as? String } == ["straightLine", "GEO_polygon", "GEO_ellipse"])
    }

    /// A paste takes the same way: the clipping holds shapes, in a request the tablet reads.
    @Test func pastedShapesStayShapes() throws {
        let editor = try shapesEditor()
        let clipping = try #require(editor.clipping(records: [0, 1, 2], page: 0))
        #expect(clipping.elements.map(Self.kind) == ["geometry", "geometry", "geometry"])
        #expect(try editor.paste(clipping, page: 0, at: CGPoint(x: 900, y: 900)))
        let pasted = try #require(editor.pending.last?.edit)
        #expect(editor.fitsOneRequest(pasted))
    }

    /// A selection past one request is refused in plain words before it is drawn (#884): nothing is
    /// on its way, so the raw «request over 65536 bytes» cannot come back.
    @Test func aSelectionTooLargeToSendIsRefusedBeforeItIsDrawn() throws {
        let editor = try editor()
        editor.pictureFolder = { self.folder }
        let points = (0..<3000).map { CGPoint(x: 1000 + $0 % 2, y: 1000 + $0 % 900) }
        #expect(throws: PasteRefusal.tooLargeToSend) { try editor.paste(Self.tooLarge(), page: 1, at: nil) }
        #expect(editor.pending.isEmpty && editor.insertions(on: 1).isEmpty)
        // The Style panel's line pattern sends new strokes on the same way.
        let path = MovedElement(record: 0, box: EditRect(around: points), points: points, isArea: false)
        let styled = StyledStroke(element: path, penColor: 0, thickness: 400)
        let pattern = try #require(LinePattern.allCases.first { $0 != .solid })
        #expect(!editor.restyle([styled, styled, styled], page: 0, .line(pattern)))
        #expect(editor.refusal == Copy.tooLargeToSend)
        #expect(editor.pending.isEmpty)
        // The same words again are counted, so the bar says them aloud again.
        #expect(editor.refusalRepeats == 0)
        #expect(!editor.restyle([styled, styled, styled], page: 0, .line(pattern)))
        #expect(editor.refusalRepeats == 1)
    }

    /// Pasted Markdown takes the same check (#884): a text of small letters fits the page, and past
    /// ASCII each letter takes 6 bytes of the request.
    @Test func markdownTooLargeToSendIsRefusedBeforeItIsDrawn() throws {
        let editor = try editor()
        let words = String(repeating: "éééé ", count: 3000)
        let block = MarkdownBlock(text: words, fontSize: 8)
        #expect(!editor.insertMarkdown([block], page: 0, width: 1800) { _ in .zero })
        #expect(editor.refusal == Copy.tooLargeToSend)
        #expect(editor.pending.isEmpty)
    }

    /// Cut asks first whether its elements could be pasted back (#884): three shapes can, and two
    /// strokes too large for one request cannot.
    @Test func cutRefusesWhatCouldNotBePastedBack() throws {
        let editor = try shapesEditor()
        #expect(editor.cutRefusal(of: editor.clipping(records: [0, 1, 2], page: 0), page: 0) == nil)
        #expect(editor.cutRefusal(of: nil, page: 0) == Copy.cannotCut)
        #expect(editor.cutRefusal(of: try Self.tooLarge(), page: 0) == Copy.tooLargeToSend)
    }

    /// Two strokes of 3000 points: past the limit of one request.
    private static func tooLarge() throws -> ElementClipping {
        let points = (0..<3000).map { CGPoint(x: 1000 + $0 % 2, y: 1000 + $0 % 900) }
        let stroke = ClipElement.stroke(points: points, penColor: .black, thickness: 400)
        return try #require(
            ElementClipping([stroke, stroke], from: ElementClipping.Source(note: FakeTablet.note, page: 0)))
    }
}

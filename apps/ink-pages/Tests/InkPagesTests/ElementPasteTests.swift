import AppKit
import CoreGraphics
import Foundation
import InkPagesKit
import NoteFormat
import Testing
import UniformTypeIdentifiers

@testable import InkPages

/// Cut, Copy and Paste of elements in the app (#327): a copy read from the Mac's copy, a paste on
/// another page drawn at once, sent as one insert and undone by its backup, and the pasteboard
/// type beside what other apps read.
@MainActor
extension EditSessionTests {
    @Test func aCopiedSelectionPastesOnAnotherPageAsNewElementsAndIsUndoneByItsBackup() async throws {
        let editor = try editor()
        editor.pictureFolder = { self.folder }
        tabletApplies { @Sendable in $0 }
        let records = Set(try selection().map(\.record))
        let clipping = try #require(editor.clipping(records: records, page: 0))
        #expect(clipping.elements.count == records.count && clipping.sources.first?.page == 0)
        #expect(try editor.paste(clipping, page: 1, at: nil))
        // Drawn at once over every pasted element, where they were on their own page.
        let drawn = try #require(editor.insertions(on: 1).first)
        #expect(drawn.rect.left <= clipping.frame.left && drawn.rect.bottom >= clipping.frame.bottom)
        await settle(editor)
        let sent = try #require(tablet.sent.first { $0["op"] as? String == "insertElements" })
        #expect(sent["page"] as? Int == 1)
        let kinds = (sent["elements"] as? [[String: Any]])?.compactMap { $0["kind"] as? String }.sorted()
        #expect(kinds == clipping.elements.map(Self.kind).sorted())
        #expect(editor.insertions(on: 1).isEmpty)
        await expectUndoneByBackup(editor)
    }

    /// A drag out of a note that can be edited (#517) gives what Edit › Copy gives, from the one
    /// provider both use: the PNG, the PDF and the elements as our own type, with the words when
    /// any are read inside the selection (`aSelectionGivesPNGPDFAndItsWords`); it sends nothing,
    /// so the selection stays where it was.
    @Test func aSelectionDraggedOutOfAnEditableNoteGivesWhatCopyGives() throws {
        let editor = try editor()
        let text = NoteText(indexer: NoteIndexer(store: NoteIndexStore(root: URL(filePath: "/dev/null"))))
        let items = try selection().map(\.selectable)
        let provider = text.selectionProvider(of: editor.shown, page: 0, selected: items, editor: editor)
        let types = [UTType.png.identifier, UTType.pdf.identifier, ElementClipping.pasteboardType]
        #expect(provider.registeredTypeIdentifiers == types)
        #expect(editor.pending.isEmpty)
    }

    /// A drag on the selection of a note that can be edited moves it; with Command, or on a note
    /// that cannot be edited, it takes it out and leaves the page as it was (#517).
    @Test func onlyACommandDragTakesAnEditableSelectionOut() {
        #expect(!SelectionLayer.takesOut(canEdit: true, command: false, moving: false))
        #expect(SelectionLayer.takesOut(canEdit: true, command: true, moving: false))
        #expect(SelectionLayer.takesOut(canEdit: false, command: false, moving: false))
        // Command pressed while the selection moves keeps the move, which then ends as a move.
        #expect(!SelectionLayer.takesOut(canEdit: true, command: true, moving: true))
    }

    @Test func aPasteAtThePointerCentresTheElementsThereOnThePage() async throws {
        let editor = try editor()
        editor.pictureFolder = { self.folder }
        let records = Set(try selection().map(\.record))
        let clipping = try #require(editor.clipping(records: records, page: 0))
        #expect(try editor.paste(clipping, page: 1, at: CGPoint(x: 600, y: 900)))
        guard case .pasteElements(1, let elements) = editor.pending.last?.edit else {
            Issue.record("no paste on its way")
            return
        }
        let box = elements.dropFirst().reduce(elements[0].box) { $0.union($1.box) }
        #expect(abs((box.left + box.right) / 2 - 600) <= 1 && abs((box.top + box.bottom) / 2 - 900) <= 1)
    }

    @Test func noSelectionCopiesNothingAndAFrameWiderThanThePagePastesNothing() throws {
        let editor = try editor()
        editor.pictureFolder = { self.folder }
        #expect(editor.clipping(records: [], page: 0) == nil)
        let clipping = try #require(editor.clipping(records: Set(try selection().map(\.record)), page: 0))
        // A frame wider than the page fits nowhere.
        let wide = try #require(
            ElementClipping(
                [.textBox(text: "Wide", frame: EditRect(left: 0, top: 0, right: 5000, bottom: 100), fontSize: 40)],
                from: clipping.sources[0]))
        #expect(throws: PasteRefusal.largerThanThePage) { try editor.paste(wide, page: 1, at: nil) }
        #expect(editor.pending.isEmpty)
    }

    @Test func theClippingTravelsAsOurOwnTypeAndGathers() async throws {
        let editor = try editor()
        let records = Set(try selection().map(\.record))
        let clipping = try #require(editor.clipping(records: records, page: 0))
        let provider = ElementPasteboard.adding(clipping, to: NSItemProvider())
        #expect(provider.registeredTypeIdentifiers.contains(ElementClipping.pasteboardType))
        let data = try await withCheckedThrowingContinuation { (done: CheckedContinuation<Data, any Error>) in
            _ = provider.loadDataRepresentation(forTypeIdentifier: ElementClipping.pasteboardType) { data, error in
                if let data {
                    done.resume(returning: data)
                } else {
                    done.resume(throwing: error ?? CocoaError(.fileReadUnknown))
                }
            }
        }
        #expect(try ElementClipping(data: data) == clipping)
        // Add to Clipboard gathers after what the pasteboard holds.
        let pasteboard = NSPasteboard(name: NSPasteboard.Name("ink-tools-test-\(UUID().uuidString)"))
        defer { pasteboard.releaseGlobally() }
        pasteboard.clearContents()
        pasteboard.setData(data, forType: ElementPasteboard.type)
        #expect(ElementPasteboard.clipping(on: pasteboard) == clipping)
        ElementPasteboard.gather(clipping, on: pasteboard, picturesIn: folder)
        let gathered = try #require(ElementPasteboard.clipping(on: pasteboard))
        #expect(gathered.elements.count == 2 * clipping.elements.count && gathered.sources.count == 2)
        // Other apps still get a picture of the gathered elements.
        #expect(pasteboard.data(forType: .png)?.isEmpty == false)
    }

    /// A paste in place on the page it was copied from lands `pasteOffset` down and right, so it
    /// never hides the elements it came from, as Keynote offsets a pasted object.
    @Test func aPasteInPlaceOnItsOwnPageMovesAside() throws {
        let editor = try editor()
        editor.pictureFolder = { self.folder }
        let clipping = try #require(editor.clipping(records: Set(try selection().map(\.record)), page: 0))
        #expect(try editor.paste(clipping, page: 0, at: nil))
        guard case .pasteElements(0, let elements) = editor.pending.last?.edit else {
            Issue.record("no paste on its way")
            return
        }
        let box = elements.dropFirst().reduce(elements[0].box) { $0.union($1.box) }
        let offset = EditSession.pasteOffset
        // Within a pixel: the centre is rounded to whole pixels.
        #expect(abs(box.left - clipping.frame.left - offset) <= 1 && abs(box.top - clipping.frame.top - offset) <= 1)
    }

    static func kind(_ element: ClipElement) -> String {
        switch element {
        case .stroke: "stroke"
        case .geometry: "geometry"
        case .textBox: "text"
        case .picture: "picture"
        }
    }
}

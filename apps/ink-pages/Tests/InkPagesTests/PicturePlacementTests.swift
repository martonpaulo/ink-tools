import AppKit
import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages
@testable import NoteFormat

/// A picture placed on the page and sized in place (#511), with no sheet. A commit sends one
/// `insertPicture` whose rect is the box shown after a resize, Escape sends nothing, another tool
/// commits it, and every route a picture enters by places it on the page, with no sheet left to
/// open. The tests call the routes the menu, the drop and the paste call, so no event reaches a
/// window; the renders of `insertStates` show the placed picture.
@MainActor
@Suite(.serialized) final class PicturePlacementTests {
    /// The test's own folder and its copy of the fixture note.
    let fixture: (folder: URL, copy: URL, original: Data)

    init() throws {
        fixture = try FakeTablet.fixtureCopy("picture-placement-tests")
    }

    deinit {
        try? FileManager.default.removeItem(at: fixture.folder)
    }

    /// An editor whose sends wait, so each edit stays in `pending`, writing pictures in the test's
    /// own folder.
    func editor() throws -> EditSession {
        let editor = EditSession(
            tabletPath: FakeTablet.note, copy: fixture.copy, base: try NoteFile(data: fixture.original),
            tablet: RenderTests.SlowTablet(pullWaits: true),
            backups: NoteBackups(folder: fixture.folder.appending(path: "Backups")))
        editor.pictureFolder = { [fixture] in fixture.folder.appending(path: "Pictures") }
        return editor
    }

    func pageSize(_ editor: EditSession, _ page: Int) -> CGSize {
        let size = editor.pageSize(page)
        return CGSize(width: size.width, height: size.height)
    }

    /// A grey picture 400 by 200 pixels, made ready to insert.
    func picture() throws -> PictureImport {
        let context = try #require(
            CGContext(
                data: nil, width: 400, height: 200, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.setFillColor(gray: 0.5, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: 400, height: 200))
        return try PictureImport.make(try #require(context.makeImage()), folder: fixture.folder)
    }

    /// The pictures inserted so far, in order.
    func inserted(_ editor: EditSession) -> [(page: Int, rect: EditRect)] {
        editor.pending.compactMap { waiting in
            if case .insertPicture(let page, _, let rect) = waiting.edit { return (page, rect) }
            return nil
        }
    }

    @Test func aCommitSendsOneInsertAtTheBoxShownAfterAResize() throws {
        let editor = try editor()
        let viewer = PageViewer()
        let page = pageSize(editor, 0)
        viewer.placePicture(try picture(), page: 0, centre: CGPoint(x: 600, y: 800), editor: editor)
        #expect(editor.pending.isEmpty)
        let placed = try #require(viewer.pictureDraft?.draft)
        #expect(
            placed.box
                == PicturePlacement.box(
                    pixels: CGSize(width: 400, height: 200), centredOn: CGPoint(x: 600, y: 800), page: page))
        let resized = placed.resized(.bottomRight, to: CGPoint(x: 1200, y: 900), pageSize: page)
        viewer.pictureDraft?.draft = resized
        #expect(resized.box != placed.box)
        viewer.commitPicture()
        #expect(viewer.pictureDraft == nil)
        let sent = inserted(editor)
        #expect(sent.count == 1 && sent.first?.page == 0 && sent.first?.rect == resized.box)
        // Drawn at once at the same box, one undo step.
        #expect(editor.insertions(on: 0).map(\.rect) == [resized.box])
        #expect(editor.pending.count == 1)
    }

    @Test func escapeAfterAResizeSendsNothing() throws {
        let editor = try editor()
        let viewer = PageViewer()
        viewer.placePicture(try picture(), page: 0, centre: nil, editor: editor)
        let draft = try #require(viewer.pictureDraft?.draft)
        viewer.pictureDraft?.draft = draft.resized(.left, to: .zero, pageSize: pageSize(editor, 0))
        viewer.cancelPicture()
        #expect(viewer.pictureDraft == nil && editor.pending.isEmpty)
    }

    @Test func anotherToolCommitsIt() throws {
        let editor = try editor()
        let viewer = PageViewer()
        viewer.placePicture(try picture(), page: 0, centre: nil, editor: editor)
        viewer.tool = .lasso
        #expect(viewer.pictureDraft == nil && inserted(editor).count == 1)
        viewer.placePicture(try picture(), page: 0, centre: nil, editor: editor)
        viewer.textTool = true
        #expect(viewer.pictureDraft == nil && inserted(editor).count == 2)
        viewer.textTool = false
        viewer.placePicture(try picture(), page: 0, centre: nil, editor: editor)
        viewer.shapeTool = .ellipse
        #expect(viewer.pictureDraft == nil && inserted(editor).count == 3)
    }

    /// A second picture placed on another page sends the first on its own page first.
    @Test func aNewPictureCommitsTheOpenOneOnItsOwnPage() throws {
        let editor = try editor()
        let viewer = PageViewer()
        viewer.placePicture(try picture(), page: 0, centre: nil, editor: editor)
        viewer.placePicture(try picture(), page: 1, centre: nil, editor: editor)
        #expect(inserted(editor).map(\.page) == [0])
        #expect(viewer.pictureDraft?.draft.page == 1)
    }

    /// The menu's and the drop's route: the picture lands around the point, or in the page's middle.
    @Test func theMenuAndTheDropPlaceThePictureOnThePage() throws {
        let editor = try editor()
        let viewer = PageViewer()
        let image = try picture().image
        let page = pageSize(editor, 0)
        InsertActions.request(editor: editor, viewer: viewer, page: 0, centre: nil) { image }
        let middle = try #require(viewer.pictureDraft?.draft.box)
        #expect(middle.rect.midX == page.width / 2 && middle.rect.midY == page.height / 2)
        viewer.cancelPicture()
        InsertActions.request(editor: editor, viewer: viewer, page: 0, centre: CGPoint(x: 500, y: 700)) { image }
        let dropped = try #require(viewer.pictureDraft?.draft.box)
        #expect(dropped.rect.midX == 500 && dropped.rect.midY == 700)
        #expect(editor.pending.isEmpty && editor.refusal == nil)
    }

    /// A pasted image lands under the pointer, or in the page's middle with the pointer off it.
    @Test func aPastedImageIsPlacedOnThePage() throws {
        let editor = try editor()
        let viewer = PageViewer()
        let pasteboard = NSPasteboard(name: NSPasteboard.Name("picture-placement-tests-\(UUID().uuidString)"))
        defer { pasteboard.releaseGlobally() }
        pasteboard.clearContents()
        pasteboard.writeObjects([NSImage(cgImage: try picture().image, size: NSSize(width: 400, height: 200))])
        #expect(
            InsertActions.paste(pasteboard, editor: editor, viewer: viewer, page: 0, pointer: CGPoint(x: 500, y: 700)))
        let pasted = try #require(viewer.pictureDraft?.draft.box)
        #expect(pasted.rect.midX == 500 && pasted.rect.midY == 700)
        viewer.cancelPicture()
        #expect(InsertActions.paste(pasteboard, editor: editor, viewer: viewer, page: 0))
        let middle = try #require(viewer.pictureDraft?.draft.box)
        #expect(middle.rect.midY == pageSize(editor, 0).height / 2)
        #expect(editor.pending.isEmpty)
    }
}

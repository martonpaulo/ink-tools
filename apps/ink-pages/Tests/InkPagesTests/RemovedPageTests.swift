import CoreGraphics
import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import Testing

@testable import InkPages

/// The page on screen is removed (#895): by Delete Page, by Revert, or on the tablet. The app stays
/// open and the nearest page that is left shows.
@MainActor
@Suite(.serialized) struct RemovedPageTests {
    /// `content.note` without its pages from `count` on.
    static func shortened(to count: Int) throws -> NoteFile {
        var note = try Fixtures.note("content.note")
        while note.pages.count > count { note = try NotePreview.removingPage(note, at: note.pages.count - 1) }
        return note
    }

    /// The scroll still names the removed pages when it asks for the pages to draw, since it reports
    /// the pages in view only after its next layout.
    @Test func theNearestPageDrawsWhenThePagesInViewAreGone() async throws {
        let left = 2
        let pages = PageImages(note: try Fixtures.note("content.note"))
        let last = pages.note.pages.count - 1
        await pages.show([last])
        pages.update(try Self.shortened(to: left))

        #expect(pages.retainedExtraBytes == 0)
        await pages.show([last])
        guard case .ready = pages.page(left - 1) else {
            Issue.record("the nearest page, \(left), is \(pages.page(left - 1))")
            return
        }
        #expect(pages.selectable(left - 1) != nil)
        #expect(pages.pages.keys.allSatisfy(pages.note.pages.indices.contains))
        #expect(pages.retainedExtraBytes == 0)
    }

    /// Pages in view that are left keep their place: only the gone ones leave.
    @Test func thePagesLeftInViewStillDraw() async throws {
        let pages = PageImages(note: try Self.shortened(to: 2))
        await pages.show([1, 2, 3])
        guard case .ready = pages.page(1) else {
            Issue.record("page 2 is \(pages.page(1))")
            return
        }
        #expect(pages.pages.keys.allSatisfy(pages.note.pages.indices.contains))
    }

    @Test func theSizeOfAPageThatIsGoneIsTheNearestPages() throws {
        let pages = PageImages(note: try Self.shortened(to: 1))
        #expect(pages.size(of: 3) == pages.size(of: 0))
    }

    /// A typed text box and a placed picture on a removed page go to the nearest page, and a crop and
    /// the pointer there end.
    @Test func whatIsOpenOnAPageThatIsGoneGoesToTheNearest() throws {
        let older = try Fixtures.note("content.note")
        let pages = PageImages(note: older)
        let last = older.pages.count - 1
        let viewer = PageViewer()
        let size = pages.size(of: last)
        viewer.textDraft = TextDraft.at(CGPoint(x: 300, y: 400), page: last, pageSize: size, fontSize: 40)
        viewer.textDraft?.text = "Typed before the page went"
        let pixels = CGSize(width: 800, height: 400)
        viewer.pictureDraft = (
            PictureDraft.at(CGPoint(x: 600, y: 800), page: last, pixels: pixels, pageSize: size),
            PictureImport(image: try Self.blank(width: 8, height: 4), file: URL(filePath: "/dev/null"))
        )
        viewer.crop = PictureCrop(page: last, id: 0, box: CGRect(x: 0, y: 0, width: 100, height: 100))
        viewer.pointer = (last, .zero)
        pages.update(try Self.shortened(to: 2))
        viewer.follow(from: older, to: pages)

        #expect(viewer.textDraft?.page == 1 && viewer.textDraft?.text == "Typed before the page went")
        #expect(viewer.pictureDraft?.draft.page == 1)
        #expect(viewer.crop == nil && viewer.pointer == nil)
    }

    /// A page removed before the open text box's own: the box stays on its page, at the new place.
    @Test func anOpenTextBoxStaysOnItsPageWhenAnEarlierOneIsRemoved() throws {
        let older = try Fixtures.note("content.note")
        let pages = PageImages(note: older)
        let viewer = PageViewer()
        viewer.textDraft = TextDraft.at(.zero, page: 2, pageSize: pages.size(of: 2), fontSize: 40)
        pages.update(try NotePreview.removingPage(older, at: 0))
        viewer.follow(from: older, to: pages)
        #expect(viewer.textDraft?.page == 1)
    }

    static func blank(width: Int, height: Int) throws -> CGImage {
        let context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
        return try #require(context?.makeImage())
    }

    /// The whole window: the last page is on screen when every page but the first is deleted. The tablet
    /// never answers, so the window keeps showing the note without those pages.
    @Test(arguments: [false, true]) func theWindowShowsTheNearestPage(dark: Bool) async throws {
        let (folder, copy, original) = try FakeTablet.fixtureCopy("ink-pages-removed-page")
        defer { try? FileManager.default.removeItem(at: folder) }
        let note = try NoteFile(data: original)
        let count = note.pages.count
        let editor = EditSession(
            tabletPath: FakeTablet.note, copy: copy, base: note, tablet: RenderTests.SlowTablet(pullWaits: true),
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
        let pages = PageImages(note: note)
        let viewer = PageViewer(zoom: .fitPage)
        let window = KeyedOffscreenWindow(size: NotebookWindow.portrait, dark: dark)
        window.show(NotebookView(pages: pages, page: count - 1, viewer: viewer, editor: editor))
        defer { window.close() }
        #expect(
            try await window.until { viewer.pagesInView.max() == count - 1 },
            "pages \(viewer.pagesInView): \(window.lastWait)")

        // A text box typed on the last page is still open, and goes to the page that is left.
        viewer.textDraft = TextDraft.at(
            CGPoint(x: 300, y: 1400), page: count - 1, pageSize: pages.size(of: count - 1), fontSize: 72)
        viewer.textDraft?.text = "Typed before the page was removed"
        #expect(editor.removePages(at: Array(1..<count)))
        #expect(try await window.shows(NotePlace.mac.subtitle(page: 0, count: 1, selected: 0)), "\(window.lastWait)")
        #expect(
            try await window.until { viewer.pagesInView == [0] }, "pages \(viewer.pagesInView): \(window.lastWait)")
        let drawn = try await window.until(within: PageRedrawTests.resampleBound) {
            if case .ready = pages.page(0), case .ready = pages.thumbnail(0) { true } else { false }
        }
        #expect(drawn, "\(window.lastWait)")
        #expect(viewer.textDraft?.page == 0 && viewer.textDraft?.text == "Typed before the page was removed")
        try await window.save("removed-page-\(dark ? "dark" : "light")")
    }
}

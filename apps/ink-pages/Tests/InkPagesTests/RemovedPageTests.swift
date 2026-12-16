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

        #expect(editor.removePages(at: Array(1..<count)))
        #expect(try await window.shows(Copy.pageOf(1, 1)), "\(window.lastWait)")
        #expect(
            try await window.until { viewer.pagesInView == [0] }, "pages \(viewer.pagesInView): \(window.lastWait)")
        let drawn = try await window.until(within: PageRedrawTests.resampleBound) {
            if case .ready = pages.page(0), case .ready = pages.thumbnail(0) { true } else { false }
        }
        #expect(drawn, "\(window.lastWait)")
        try await window.save("removed-page-\(dark ? "dark" : "light")")
    }
}

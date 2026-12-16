import AppKit
import InkPagesTestSupport
import NoteFormat
import SwiftUI
import Testing

@testable import InkPages

/// The page on screen after a newer copy arrives (#508): the page's raster was redrawn, yet the view
/// kept the older raster it had resampled for the same size, until a zoom or another page.
@MainActor
@Suite(.serialized) struct PageRedrawTests {
    /// A size under the page's own pixels, so the view shows a resampled copy.
    static let size = CGSize(width: 300, height: 400)
    static let page = 2

    @Test func aNewerCopyReplacesThePageOnScreenAtTheSameSize() async throws {
        let older = try Fixtures.note("content.note")
        let newer = try LiveNoteTests.written(older)
        let pages = PageImages(note: older)
        let shown = try await Self.window(pages)
        defer { shown.close() }
        let before = try await Self.window(PageImages(note: older))
        defer { before.close() }
        #expect(
            try await shown.until(within: Self.resampleBound) { Self.pixels(shown) == Self.pixels(before) },
            "\(shown.lastWait)")

        pages.update(newer)
        await pages.loadPage(Self.page)
        let after = try await Self.window(PageImages(note: newer))
        defer { after.close() }
        #expect(
            try await after.until(within: Self.resampleBound) { Self.pixels(after) != Self.pixels(before) },
            "\(after.lastWait)")
        #expect(
            try await shown.until(within: Self.resampleBound) { Self.pixels(shown) == Self.pixels(after) },
            "\(shown.lastWait)")
    }

    /// How long a resample may take to reach the screen. Under CI's parallel suites a page's resample took
    /// more than the default five seconds, so two windows of one note were compared before both had
    /// resampled (#508); the wait ends as soon as the pixels match.
    static let resampleBound = Duration.seconds(120)

    /// A window that shows the page of `pages`, drawn.
    private static func window(_ pages: PageImages) async throws -> KeyedOffscreenWindow {
        await pages.loadPage(page)
        let window = KeyedOffscreenWindow(size: size, dark: false)
        window.show(
            PageView(
                page: pages.pageSizes[page], count: pages.pageSizes.count, pages: pages, size: size,
                viewer: PageViewer()))
        // The view's resample starts and ends before the caller changes the note.
        _ = try await window.until(minimumTurns: 50) { false }
        return window
    }

    /// The pixels the window's content draws.
    private static func pixels(_ window: NSWindow) -> Data? {
        guard let view = window.contentView, let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)
        else { return nil }
        view.cacheDisplay(in: view.bounds, to: bitmap)
        return bitmap.tiffRepresentation
    }
}

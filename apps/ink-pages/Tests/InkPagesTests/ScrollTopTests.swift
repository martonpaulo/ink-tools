import AppKit
import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages

/// A note opens with its first page's top margin below the toolbar, in the smallest window with the
/// page list hidden as with it shown (#657). The window carries its toolbar, as the renders' does, and
/// is never ordered in.
@MainActor
@Suite struct ScrollTopTests {
    @Test(arguments: [NavigationSplitViewVisibility.detailOnly, .all])
    func theFirstPageOpensBelowTheToolbar(columns: NavigationSplitViewVisibility) async throws {
        let size = CGSize(width: 640, height: 420)
        let pages = PageImages(note: try Fixtures.note("content.note"))
        let viewer = PageViewer(zoom: .fitWidth)
        let window = OffscreenWindow(
            contentRect: NSRect(origin: .zero, size: size),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        let hosting = NSHostingView(
            rootView: NotebookView(pages: pages, columns: columns, viewer: viewer)
                .frame(width: size.width, height: size.height))
        hosting.sceneBridgingOptions = [.toolbars, .title]
        window.contentView = hosting
        window.setContentSize(size)
        try await ScrollFitTests.untilLaidOut(viewer, in: window.contentView?.superview ?? hosting)
        let scroll = try #require(
            ScrollFitTests.scrollViews(in: hosting).max {
                ($0.documentView?.frame.height ?? 0) < ($1.documentView?.frame.height ?? 0)
            })
        let document = try #require(scroll.documentView)
        // The toolbar's bottom edge, the scroll's top inset under the full-size content, and the
        // page's top edge, both from the scroll's top, which is the window's.
        let toolbarBottom = scroll.contentInsets.top
        let pageTop = document.convert(NSPoint(x: 0, y: PageView.margin), to: scroll).y
        #expect(toolbarBottom > 0, "no toolbar")
        #expect(
            pageTop - toolbarBottom >= PageView.margin - 0.5,
            "page top \(pageTop), toolbar bottom \(toolbarBottom), insets \(scroll.contentInsets.top), clip \(scroll.contentView.bounds.origin.y)"
        )
    }

    /// A zoom at the top of the note keeps the place in the middle of the window, as Preview zooms:
    /// only a fit the window changes stays at the top (#657).
    @Test func aZoomAtTheTopKeepsTheMiddle() async throws {
        let size = CGSize(width: 640, height: 420)
        let viewer = PageViewer(zoom: .fitWidth)
        let window = KeyedOffscreenWindow(size: size, dark: false)
        defer { window.close() }
        let pages = PageImages(note: try Fixtures.note("content.note"))
        window.show(NotebookView(pages: pages, columns: .detailOnly, viewer: viewer))
        #expect(
            try await window.until(within: .seconds(120)) {
                viewer.viewport.width > 0 && viewer.page.width > 0 && viewer.content.height > 0
            })
        #expect(try await window.until(minimumTurns: 20) { false } == false)
        #expect(abs(viewer.offset.y) <= 0.5, "the note opened at \(viewer.offset.y)")
        viewer.show(.magnification(2))
        #expect(try await window.until { viewer.offset.y > 1 }, "the zoom stayed at the top")
    }
}

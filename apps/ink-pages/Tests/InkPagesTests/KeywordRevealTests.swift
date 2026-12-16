import AppKit
import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import SwiftUI
import Testing

@testable import InkPages

/// A lassoed keyword chosen in the Keywords sidebar shows its box on a zoomed page, not only its page
/// (#346). The window is never ordered in.
@MainActor
@Suite struct KeywordRevealTests {
    /// A box near the bottom right of a page, in page pixels.
    nonisolated static let corner = CGRect(x: 1200, y: 1700, width: 120, height: 80)
    /// A box near the top right of a page: after the box's move, the window's middle can lie on the
    /// page before, which must not become the current page.
    nonisolated static let top = CGRect(x: 1200, y: 40, width: 120, height: 80)

    /// The keyword the Keywords sidebar chose: its page and its box.
    @MainActor @Observable final class Choice {
        var box: (page: Int, box: CGRect)?
        var page: Int?
    }

    /// The pages' scroll with its own page, as the Keywords sidebar turns it: a choice sets the box
    /// to reveal, then shows the page.
    struct Host: View {
        let pages: PageImages
        let viewer: PageViewer
        let choice: Choice
        @State private var navigator: PageNavigator

        init(pages: PageImages, viewer: PageViewer, choice: Choice) {
            self.pages = pages
            self.viewer = viewer
            self.choice = choice
            _navigator = State(initialValue: PageNavigator(pageCount: pages.note.pages.count))
        }

        var body: some View {
            PageScroll(pages: pages, navigator: $navigator, viewer: viewer)
                .onChange(of: choice.box?.page) { _, _ in
                    guard let chosen = choice.box else { return }
                    viewer.reveal(chosen.box, on: chosen.page, turning: chosen.page != navigator.index)
                    navigator.show(chosen.page)
                }
                .onChange(of: navigator.index, initial: true) { _, index in choice.page = index }
        }
    }

    func zoomed(_ choice: Choice = Choice()) async throws -> (KeyedOffscreenWindow, PageViewer) {
        let viewer = PageViewer(zoom: .fitWidth)
        let window = KeyedOffscreenWindow(size: CGSize(width: 640, height: 420), dark: false)
        let pages = PageImages(note: try Fixtures.note("content.note"))
        window.show(Host(pages: pages, viewer: viewer, choice: choice))
        #expect(
            try await window.until(within: .seconds(120)) {
                viewer.viewport.width > 0 && viewer.content.height > 0
            })
        viewer.show(.magnification(2))
        #expect(
            try await window.until { viewer.content.width > viewer.visible.width + 1 }, "the zoom made no page wider")
        return (window, viewer)
    }

    @Test func aBoxOnThePageInViewScrollsIntoView() async throws {
        let (window, viewer) = try await zoomed()
        defer { window.close() }
        let before = viewer.offset
        viewer.reveal(Self.corner, on: 0, turning: false)
        #expect(
            try await window.until { viewer.offset.x > before.x + 1 && viewer.offset.y > before.y + 1 },
            "stayed at \(viewer.offset) from \(before): \(window.lastWait)")
    }

    @Test(arguments: [corner, top])
    func aBoxOnAnotherPageShowsThatPageAndTheBox(box: CGRect) async throws {
        let choice = Choice()
        let (window, viewer) = try await zoomed(choice)
        defer { window.close() }
        choice.box = (2, box)
        // A page scroll never moves sideways: the box's own move does, and the page stays the third.
        #expect(
            try await window.until { viewer.pagesInView.contains(2) && viewer.offset.x > 1 },
            "pages \(viewer.pagesInView), offset \(viewer.offset): \(window.lastWait)")
        #expect(try await window.until(minimumTurns: 20) { false } == false)
        #expect(choice.page == 2, "the current page became \(String(describing: choice.page))")
    }

    @Test func theGridShowsWholePagesAndDropsTheBox() {
        let viewer = PageViewer()
        viewer.reveal(Self.corner, on: 1, turning: false)
        #expect(viewer.reveal?.page == 1)
        viewer.layout = .grid
        #expect(viewer.reveal == nil)
        viewer.reveal(Self.corner, on: 1, turning: false)
        #expect(viewer.reveal == nil)
    }

    @Test func aBoxOnAnotherPageWaitsForItsTurn() {
        let viewer = PageViewer()
        viewer.reveal(Self.corner, on: 2, turning: true)
        #expect(viewer.reveal == nil)
        viewer.turned(to: 1)
        #expect(viewer.reveal == nil)
        viewer.reveal(Self.corner, on: 2, turning: true)
        viewer.turned(to: 2)
        #expect(viewer.reveal?.page == 2 && viewer.reveal?.box == Self.corner)
    }

    @Test func aChosenKeywordKeepsItsLassoedBox() {
        let lassoed = Keyword(page: 1, text: "plan", box: PageRect(x: 10, y: 20, width: 30, height: 40))
        let typed = Keyword(page: 1, text: "todo", box: nil)
        let places = KeywordPlace.places(of: [lassoed, typed].map { ShownKeyword(keyword: $0, onItsWay: false) })
        #expect(places.map(\.box) == [PageRect(x: 10, y: 20, width: 30, height: 40), nil])
        let points = KeywordReveal.points(CGRect(x: 100, y: 200, width: 10, height: 20), scale: 0.5)
        #expect(points == CGRect(x: 50, y: 100, width: 5, height: 10))
    }
}

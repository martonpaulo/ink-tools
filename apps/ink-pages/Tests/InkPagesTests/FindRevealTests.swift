import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import SwiftUI
import Testing

@testable import InkPages

/// The notebook window goes to the find's current result (#900): it scrolls to a result on the page
/// in view, keeps it over a refresh, and opens a page of the Contact Sheet at its result. The window
/// is never ordered in, and the keys go to it alone.
@MainActor
@Suite(.serialized) struct FindRevealTests {
    /// A word's box at the top and at the bottom of a page, in page pixels. The window shows no more
    /// than the upper part of a page at Zoom to Width.
    nonisolated static let top = CGRect(x: 300, y: 100, width: 200, height: 80)
    nonisolated static let bottom = CGRect(x: 300, y: 2300, width: 200, height: 80)
    /// Where «word» is on each page: the fifth of its six results is at the bottom of page 3.
    nonisolated static let words = [[top], [top, bottom], [top, bottom], [bottom]]

    /// Reads «word» at `words` and «last» at the bottom of page 2 only.
    final class PlacedWords: PageRecognizer {
        let languages = ["en"]
        func words(in image: CGImage) async throws -> [(text: String, box: CGRect)] {
            let page = image.width - 1
            let last = page == 1 ? [("last", FindRevealTests.bottom.offsetBy(dx: 400, dy: 0))] : []
            return FindRevealTests.words[page].map { ("word", $0) } + last
        }
    }

    @MainActor struct Shown {
        let window: KeyedOffscreenWindow
        let viewer: PageViewer
        let text: NoteText
        let note: NoteFile
        let folder: URL

        /// Whether the scroll shows `box` of page `page`, from 0; the fixture's four pages are one size.
        func sees(_ box: CGRect, page: Int) -> Bool {
            let height = viewer.content.height / 4
            let scale = (height - PageView.margin) / viewer.page.height
            let middle = CGFloat(page) * height + PageView.margin / 2 + box.midY * scale
            return (viewer.offset.y...viewer.offset.y + viewer.visible.height).contains(middle)
        }

        /// Scrolls to the top of the note, as a person does who looks elsewhere.
        func scrollAway() async throws {
            viewer.scrollTarget = .zero
            #expect(try await window.until { viewer.offset.y <= 0 && viewer.scrollTarget == nil })
            #expect(try await window.shows(PageKeyTests.subtitle(1)))
        }

        /// Scrolls the page in view up, so that a result at its bottom is out of view.
        func scrollUp() async throws {
            let up = viewer.offset.y - viewer.visible.height / 2
            viewer.scrollTarget = CGPoint(x: 0, y: up)
            #expect(try await window.until { viewer.scrollTarget == nil && abs(viewer.offset.y - up) < 1 })
            #expect(!sees(FindRevealTests.bottom, page: 2))
        }

        func close() {
            window.close()
            try? FileManager.default.removeItem(at: folder)
        }
    }

    /// The fixture's window at Zoom to Width with a find for `query`, its pages holding the focus.
    func open(finding query: String) async throws -> Shown {
        let folder = try NoteIndexTests.scratch()
        let text = NoteText(
            indexer: NoteIndexer(
                store: NoteIndexStore(root: folder), recognizer: PlacedWords(), pageImage: WordsByPage([]).image))
        let note = try Fixtures.note("content.note")
        let pages = PageImages(note: note)
        await pages.loadPage(0)
        let viewer = PageViewer()
        let window = KeyedOffscreenWindow(size: NotebookWindow.portrait, dark: false)
        window.show(NotebookView(pages: pages, page: 0, viewer: viewer).environment(text))
        #expect(try await window.until { viewer.pagesFocused && viewer.content.height > viewer.visible.height })
        text.findShown = true
        text.query = query
        // The words come after the question, as for a note just opened.
        await text.run(note: note)
        // The window went to the first result, so no later step of a test races with it.
        #expect(try await window.until { viewer.reveal != nil })
        return Shown(window: window, viewer: viewer, text: text, note: note, folder: folder)
    }

    /// Goes forward to result `number`, from 1, and waits for its ink.
    func step(_ shown: Shown, to number: Int, box: CGRect, page: Int) async throws {
        while shown.text.search.current != number - 1 { shown.text.next() }
        #expect(
            try await shown.window.until { shown.sees(box, page: page) },
            "result \(number) not in view at \(shown.viewer.offset): \(shown.window.lastWait)")
        #expect(try await shown.window.shows(PageKeyTests.subtitle(page + 1)))
    }

    @Test func theNextResultOnThePageInViewScrollsIntoView() async throws {
        let shown = try await open(finding: "word")
        defer { shown.close() }
        try await step(shown, to: 2, box: Self.top, page: 1)
        #expect(!shown.sees(Self.bottom, page: 1), "the page fits the window, so nothing can scroll")
        try await step(shown, to: 3, box: Self.bottom, page: 1)
    }

    @Test func aStepToTheOnlyResultGoesBackToIt() async throws {
        let shown = try await open(finding: "last")
        defer { shown.close() }
        try await step(shown, to: 1, box: Self.bottom, page: 1)
        try await shown.scrollAway()
        shown.text.next()
        #expect(try await shown.window.until { shown.sees(Self.bottom, page: 1) })
        #expect(shown.text.status == Copy.matchOf(1, 1))
    }

    @Test func aRefreshOnResultFiveStaysThereAndShowsIt() async throws {
        let shown = try await open(finding: "word")
        defer { shown.close() }
        try await step(shown, to: 5, box: Self.bottom, page: 2)
        try await shown.scrollUp()
        await shown.text.refresh(note: shown.note, changed: [0])
        #expect(
            try await shown.window.until { shown.sees(Self.bottom, page: 2) },
            "at \(shown.viewer.offset): \(shown.window.lastWait)")
        #expect(shown.text.status == Copy.matchOf(5, 6))
        #expect(try await shown.window.shows(PageKeyTests.subtitle(3)))
    }

    /// An edit on another page, or a text box still typed on the result's page, keeps its place when
    /// the reading ends; the find keeps its result, and a step goes on from it.
    @Test(arguments: [false, true]) func aRefreshMovesNoOneFromTheirWork(typing: Bool) async throws {
        let shown = try await open(finding: "word")
        defer { shown.close() }
        try await step(shown, to: 5, box: Self.bottom, page: 2)
        if typing {
            try await shown.scrollUp()
            shown.viewer.textDraft = TextDraft.at(
                CGPoint(x: 300, y: 400), page: 2, pageSize: shown.viewer.page, fontSize: 40)
        } else {
            try await shown.scrollAway()
        }
        let place = shown.viewer.offset
        let revealed = shown.viewer.reveal
        await shown.text.refresh(note: shown.note, changed: [0])
        // A scroll of the test's own ends after any scroll the refresh asked for.
        shown.viewer.scrollTarget = CGPoint(x: 0, y: place.y + 1)
        #expect(
            try await shown.window.until {
                shown.viewer.scrollTarget == nil && abs(shown.viewer.offset.y - place.y - 1) < 0.5
            })
        #expect(shown.viewer.reveal == revealed)
        #expect(shown.window.subtitle == PageKeyTests.subtitle(typing ? 3 : 1))
        #expect(shown.text.status == Copy.matchOf(5, 6))
        shown.text.next()
        #expect(try await shown.window.until { shown.sees(Self.bottom, page: 3) })
    }

    /// Return opens the page at its own result, which becomes the current one.
    @Test func returnInTheContactSheetOpensThePageAtItsResult() async throws {
        let shown = try await open(finding: "word")
        defer { shown.close() }
        #expect(shown.text.status == Copy.matchOf(1, 6))
        shown.viewer.layout = .grid
        shown.window.press(.end)
        #expect(try await shown.window.shows(PageKeyTests.subtitle(4)))
        shown.window.pressKey("\r", keyCode: 36, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.layout == .scroll })
        #expect(
            try await shown.window.until { shown.sees(Self.bottom, page: 3) },
            "at \(shown.viewer.offset): \(shown.window.lastWait)")
        #expect(shown.text.status == Copy.matchOf(6, 6))
        #expect(shown.window.subtitle == PageKeyTests.subtitle(4))
    }

    /// The current result stays current when its own page opens, though it is not the page's first.
    @Test func thePageOfTheCurrentResultOpensAtThatResult() async throws {
        let shown = try await open(finding: "word")
        defer { shown.close() }
        try await step(shown, to: 5, box: Self.bottom, page: 2)
        shown.viewer.layout = .grid
        #expect(try await shown.window.until { shown.viewer.reveal == nil && shown.viewer.pagesInView.isEmpty })
        #expect(shown.text.results(on: 2) == 2 && shown.text.results(on: 3) == 1)
        shown.window.pressKey("\r", keyCode: 36, modifiers: [])
        #expect(
            try await shown.window.until { shown.viewer.layout == .scroll && shown.sees(Self.bottom, page: 2) },
            "at \(shown.viewer.offset): \(shown.window.lastWait)")
        #expect(shown.text.status == Copy.matchOf(5, 6))
    }
}

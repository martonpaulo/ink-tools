import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages

// The Keywords sidebar's renders (#346), beside RenderTests.swift to keep that file under
// SwiftLint's length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// The Keywords sidebar (#346): a tablet-made note's keywords by page with an added keyword on
    /// its way, and a note from a file with none.
    @Test func keywordStates() async throws {
        let (live, editor, drawn) = try await tabletNote("Tagged", pullWaits: true, fixture: "keywords-tablet.note")
        await drawn.loadPage(1)
        #expect(editor.insertKeyword(page: 1, text: "garden"))
        try await render("keywords-adding", Self.sizes) {
            NotebookView(pages: drawn, page: 1, sidebar: .keywords, live: live, editor: editor)
        }
        let plain = PageImages(note: try Fixtures.note("content.note"))
        await plain.loadPage(0)
        try await render("keywords-empty", Self.sizes) { NotebookView(pages: plain, sidebar: .keywords) }
    }

    /// A lassoed keyword chosen on a zoomed page: the scroll shows its box, not only its page.
    @Test func keywordReveal() async throws {
        let tagged = PageImages(note: try Fixtures.note("keywords-tablet.note"))
        let lassoed = try #require(try tagged.note.keywords().first { $0.box != nil })
        let box = try #require(lassoed.box)
        await tagged.loadPage(lassoed.page)
        try await render("keywords-reveal", Self.sizes) {
            let viewer = PageViewer(zoom: .magnification(2))
            let rect = CGRect(x: box.x, y: box.y, width: box.width, height: box.height)
            viewer.reveal(rect, on: lassoed.page, turning: false)
            return NotebookView(pages: tagged, page: lassoed.page, viewer: viewer, sidebar: .keywords)
        }
    }
}

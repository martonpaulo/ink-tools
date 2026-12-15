import Foundation
import InkPagesKit
import SwiftUI
import Testing

@testable import InkPages

// The Keywords sidebar's reveal render (#346), beside RenderTests.swift to keep that file under
// SwiftLint's length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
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

import Foundation
import InkPagesKit
import SwiftUI
import Testing

@testable import InkPages

// Find and Replace's renders (#344), beside RenderTests.swift to keep that file under SwiftLint's
// length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// Find and Replace (#344): the bar's two rows with the current text box marked, the boxes
    /// after Replace All drawn at once, and a query no text box holds.
    @Test func replaceStates() async throws {
        let (live, editor, drawn) = try await tabletNote("Replace", pullWaits: true)
        let box = try #require(editor.textBoxes().first)
        let word = try #require(box.text.split { !$0.isLetter }.first.map(String.init))
        await drawn.loadPage(box.page)
        let text = NoteText(indexer: NoteIndexer())
        text.showReplace(editor.textBoxes())
        text.query = word
        text.replacement = "Zebra"
        func view() -> some View {
            NotebookView(pages: drawn, page: box.page, viewer: PageViewer(), live: live, editor: editor)
                .environment(text)
        }
        try await render("replace-matches", Self.sizes) { view() }
        text.replaceAll(in: editor)
        // The lift of the old text draws the page off the main actor (#649), as in editTextStates.
        for _ in 0..<6000 where editor.deletions(on: box.page).isEmpty {
            // timing-independent: a poll on the lift with a deadline; the expectation fails a hang.
            try? await Task.sleep(for: .milliseconds(10))
        }
        #expect(editor.deletions(on: box.page).count == 1)
        try await render("replace-done", Self.sizes) { view() }
        text.query = "orchard"
        try await render("replace-none", Self.sizes) { view() }
    }
}

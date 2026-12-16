import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages

// Where a note lives (#896), beside RenderTests.swift to keep that file under SwiftLint's length;
// `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// The bar of a read-only note after an edit attempt; a note gone from the tablet, with an edit
    /// the saved copy does not hold; a note from the tablet whose backup cannot be kept.
    @Test func placeStates() async throws {
        let plain = PageImages(note: try Fixtures.note("content.note"))
        await plain.loadPage(0)
        let tried = PageViewer()
        tried.readOnlyNotice = true
        try await render("place-mac-notice", Self.sizes) { NotebookView(pages: plain, viewer: tried) }
        try await render("place-mac-no-headings", Self.sizes) { NotebookView(pages: plain, sidebar: .headings) }

        let (_, editor, drawn) = try await tabletNote("Garden", pullWaits: true)
        await drawn.loadPage(0)
        let box = EditRect(left: 200, top: 300, right: 1100, bottom: 460)
        #expect(editor.insertText(page: 0, text: "Water the beans", rect: box, fontSize: TextBoxSizes.defaultSize))
        editor.noteGone = true
        var watch = NoteWatch()
        watch.pulled(NoteStamp(bytes: 1, modified: "a"), at: Date())
        for _ in 0..<2 { watch.failed(.notFound("Note/Garden.note is not on the tablet.")) }
        let gone = LiveNote(
            tabletPath: editor.tabletPath, local: editor.copy, inkctl: Inkctl(executable: nil, environment: [:]),
            watch: watch)
        gone.watches = false
        try await render("place-gone", Self.sizes) { NotebookView(pages: drawn, live: gone, editor: editor) }
        let (live, _, pages) = try await tabletNote("Plan", pullWaits: true)
        await pages.loadPage(0)
        try await render("place-tablet-read-only", Self.sizes) {
            NotebookView(pages: pages, viewer: tried, live: live)
        }
    }
}

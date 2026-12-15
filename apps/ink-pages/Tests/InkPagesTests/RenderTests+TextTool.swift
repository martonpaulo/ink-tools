import Foundation
import InkPagesKit
import SwiftUI
import Testing

@testable import InkPages

// The Text tool's renders (#509), beside RenderTests.swift to keep that file under SwiftLint's
// length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// The Text tool (#509): the tool on with its hint, an empty box at a click, a box being typed
    /// with its format bar, and the committed box drawn at once while on its way.
    @Test func textToolStates() async throws {
        let (live, editor, drawn) = try await tabletNote("TextTool", pullWaits: true)
        await drawn.loadPage(1)
        let viewer = PageViewer()
        viewer.editor = editor
        viewer.textTool = true
        try await render("text-tool-on", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
        let size = editor.pageSize(1)
        let page = CGSize(width: size.width, height: size.height)
        viewer.textClick(page: 1, at: CGPoint(x: 240, y: 360), pageSize: page)
        try await render("text-tool-empty", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
        viewer.textDraft?.text = "Shopping\nPaper, ink, tea"
        viewer.textDraft?.fontSize = 60
        try await render("text-tool-typing", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
        viewer.commitText()
        viewer.textTool = false
        try await render("text-tool-committed", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
    }

    /// Markdown pasted and typed (#404): each block its own box in the style the tablet keeps, a
    /// Heading's box bold and larger, part emphasis plain, drawn at once while on its way.
    @Test func markdownStates() async throws {
        let (live, editor, drawn) = try await tabletNote("Markdown", pullWaits: true)
        await drawn.loadPage(1)
        let viewer = PageViewer()
        viewer.editor = editor
        #expect(
            editor.pasteText(
                "# Shopping\n\n**For today**\n\n- paper\n- ink with *some* care\n\n> Tea, if any is left", page: 1))
        try await render("markdown-pasted", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
        viewer.textTool = true
        let size = editor.pageSize(1)
        viewer.textClick(
            page: 1, at: CGPoint(x: 240, y: 200), pageSize: CGSize(width: size.width, height: size.height))
        viewer.textDraft?.text = "## Later\n*Call the shop*"
        viewer.commitText()
        viewer.textTool = false
        try await render("markdown-typed", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
    }
}

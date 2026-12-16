import AppKit
import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages
@testable import NoteFormat

/// The Text tool (#509): a text box typed in place on the page, with no sheet. A commit sends one
/// `insertText` at the box with its text, an empty or unchanged box sends nothing, and another tool
/// commits the open box. The window is the test's own and never ordered in; the test calls the
/// route the page's click calls and types through the text view's own method, so no event reaches
/// a window.
@MainActor
@Suite(.serialized) final class TextToolTests {
    let folder: URL
    let copy: URL
    let original: Data

    init() throws {
        (folder, copy, original) = try FakeTablet.fixtureCopy("text-tool-tests")
    }

    deinit {
        try? FileManager.default.removeItem(at: folder)
    }

    /// An editor whose sends wait, so each edit stays in `pending` for the test to read.
    func editor() throws -> EditSession {
        EditSession(
            tabletPath: FakeTablet.note, copy: copy, base: try NoteFile(data: original),
            tablet: RenderTests.SlowTablet(pullWaits: true),
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
    }

    func viewer(_ editor: EditSession) -> PageViewer {
        let viewer = PageViewer()
        viewer.editor = editor
        return viewer
    }

    func pageSize(_ editor: EditSession, _ page: Int) -> CGSize {
        let size = editor.pageSize(page)
        return CGSize(width: size.width, height: size.height)
    }

    /// The text boxes inserted so far, in order.
    func inserted(_ editor: EditSession) -> [(page: Int, text: String, rect: EditRect)] {
        editor.pending.compactMap { waiting in
            if case .insertText(let page, let text, let rect, _) = waiting.edit { return (page, text, rect) }
            return nil
        }
    }

    @Test func aCommitSendsOneInsertTextAtTheBoxWithItsText() throws {
        let editor = try editor()
        let viewer = viewer(editor)
        viewer.textTool = true
        let point = CGPoint(x: 300, y: 400)
        #expect(viewer.textClick(page: 0, at: point, pageSize: pageSize(editor, 0)))
        viewer.textDraft?.text = "Plan\nBuy paper"
        // A click outside the box commits it and opens no other.
        #expect(viewer.textClick(page: 0, at: CGPoint(x: 1500, y: 2200), pageSize: pageSize(editor, 0)))
        #expect(viewer.textDraft == nil && viewer.textTool)
        let sent = inserted(editor)
        #expect(sent.count == 1)
        #expect(sent.first?.page == 0 && sent.first?.text == "Plan\nBuy paper")
        #expect(sent.first?.rect.left == 300 && sent.first?.rect.top == 400)
    }

    @Test func escapeOnAnEmptyBoxSendsNothing() throws {
        let editor = try editor()
        let viewer = viewer(editor)
        viewer.textTool = true
        viewer.textClick(page: 0, at: CGPoint(x: 300, y: 400), pageSize: pageSize(editor, 0))
        viewer.textDraft?.text = "  \n"
        viewer.escapeText()
        #expect(viewer.textDraft == nil && editor.pending.isEmpty)
        // With text, Escape sends it.
        viewer.textClick(page: 0, at: CGPoint(x: 300, y: 400), pageSize: pageSize(editor, 0))
        viewer.textDraft?.text = "Kept"
        viewer.escapeText()
        #expect(inserted(editor).map(\.text) == ["Kept"])
    }

    @Test func anUnchangedTextBoxSendsNothing() throws {
        let editor = try editor()
        let viewer = viewer(editor)
        let element = try #require(try NoteFile(data: original).elements(page: 0).first { $0.kind == .textBox })
        let item = Selectable(
            id: 0, bounds: element.bounds, points: element.points, isArea: true, record: element.record)
        let draft = try #require(editor.textDraft([item], page: 0))
        viewer.textDraft = draft
        viewer.commitText()
        #expect(viewer.textDraft == nil && editor.pending.isEmpty)
    }

    @Test func pickingAnotherToolCommitsTheBox() throws {
        let editor = try editor()
        let viewer = viewer(editor)
        viewer.textTool = true
        viewer.textClick(page: 0, at: CGPoint(x: 300, y: 400), pageSize: pageSize(editor, 0))
        viewer.textDraft?.text = "Lasso next"
        viewer.tool = .lasso
        #expect(!viewer.textTool && viewer.textDraft == nil && viewer.shownTool == .lasso)
        #expect(inserted(editor).map(\.text) == ["Lasso next"])
        // A shape commits it too.
        viewer.textTool = true
        viewer.textClick(page: 0, at: CGPoint(x: 300, y: 900), pageSize: pageSize(editor, 0))
        viewer.textDraft?.text = "Shape next"
        viewer.shapeTool = .ellipse
        #expect(!viewer.textTool && inserted(editor).map(\.text) == ["Lasso next", "Shape next"])
    }

    /// A box that cannot be sent keeps its text open; a second Escape after the refusal drops it.
    @Test func aBoxThatCannotBeSentKeepsItsText() throws {
        let editor = try editor()
        let viewer = PageViewer()
        viewer.textDraft = TextDraft.at(
            CGPoint(x: 300, y: 400), page: 0, pageSize: pageSize(editor, 0), fontSize: TextBoxSizes.defaultSize)
        viewer.textDraft?.text = "Kept open"
        // No editor to send through: the box stays as typed.
        viewer.commitText()
        #expect(viewer.textDraft?.text == "Kept open" && viewer.textNotSent)
        // The bar that said so is closed, and the note takes edits again: Escape still drops the
        // box, never sends it (#896).
        viewer.editor = editor
        editor.refusal = nil
        viewer.escapeText()
        #expect(viewer.textDraft == nil && editor.pending.isEmpty)
    }

    /// Typing more after a refusal asks for another try: Escape sends the box again (#896).
    @Test func typingAfterARefusalSendsTheBoxOnEscape() throws {
        let editor = try editor()
        let viewer = PageViewer()
        viewer.textDraft = TextDraft.at(
            CGPoint(x: 300, y: 400), page: 0, pageSize: pageSize(editor, 0), fontSize: TextBoxSizes.defaultSize)
        viewer.textDraft?.text = "First"
        viewer.commitText()
        viewer.textDraft?.text = "Second"
        viewer.editor = editor
        viewer.escapeText()
        #expect(viewer.textDraft == nil && inserted(editor).map(\.text) == ["Second"])
    }

    /// The bar gives the reason the send gave, and says the general sentence only without one (#896).
    @Test func aBoxNotSentSaysTheRealReason() throws {
        let editor = try editor()
        let viewer = viewer(editor)
        viewer.textDraft = TextDraft.at(
            CGPoint(x: 300, y: 400), page: 0, pageSize: pageSize(editor, 0), fontSize: TextBoxSizes.defaultSize)
        viewer.textDraft?.text = (1...400).map { "# Line \($0)" }.joined(separator: "\n")
        viewer.commitText()
        #expect(viewer.textNotSent)
        #expect(editor.refusal == Copy.textLongerThanPage, "\(editor.refusal ?? "no bar")")
        editor.noteGone = true
        viewer.commitText()
        #expect(editor.refusal == Copy.textBoxNotSent)
    }

    @Test func theToolIsOffWhereTheNoteCannotTakeAnEdit() throws {
        let viewer = PageViewer()
        viewer.textTool = true
        #expect(!viewer.textClick(page: 0, at: .zero, pageSize: CGSize(width: 1920, height: 2560)))
        #expect(viewer.textDraft == nil)
    }

    /// In a notebook window: the click route on page 1 opens a box there, the window shows its text
    /// view and no sheet, typing fills it, a click outside sends one `insertText` at that point with
    /// the text, and the size control offers exactly the registry's sizes.
    @Test(arguments: [false, true])
    func aClickOpensABoxOnThePageAndAClickOutsideSendsIt(dark: Bool) async throws {
        let editor = try editor()
        let viewer = viewer(editor)
        let pages = PageImages(note: try NoteFile(data: original))
        await pages.loadPage(0)
        await pages.loadElements(0)
        let window = KeyedOffscreenWindow(size: NotebookWindow.portrait, dark: dark)
        window.show(NotebookView(pages: pages, page: 0, viewer: viewer, editor: editor))
        defer { window.close() }
        viewer.textTool = true
        let point = CGPoint(x: 240, y: 320)
        #expect(viewer.textClick(page: 0, at: point, pageSize: pageSize(editor, 0)))
        #expect(try await window.until { Self.textView(in: window.contentView) != nil }, "\(window.lastWait)")
        #expect(window.attachedSheet == nil)
        let field = try #require(Self.textView(in: window.contentView))
        field.insertText("Typed on the page", replacementRange: field.selectedRange())
        #expect(try await window.until { viewer.textDraft?.text == "Typed on the page" })
        // The size control lists exactly the registry's sizes, each by its title.
        #expect(InlineTextBox.sizeChoices.map(\.size) == Registry.NotefileTextBoxFontSizes.sizes)
        // The tablet's own text box list and the size a new box starts at (#509, device round).
        #expect(InlineTextBox.sizeChoices.map(\.size) == [36, 40, 44, 48, 52, 68, 72, 86])
        #expect(TextBoxSizes.defaultSize == 72)
        #expect(viewer.textClick(page: 0, at: CGPoint(x: 1500, y: 2200), pageSize: pageSize(editor, 0)))
        #expect(try await window.until { Self.textView(in: window.contentView) == nil })
        let sent = inserted(editor)
        #expect(sent.count == 1 && sent.first?.text == "Typed on the page")
        #expect(sent.first?.rect.left == 240 && sent.first?.rect.top == 320)
    }

    /// The first editable text view under `view`: the box being typed.
    static func textView(in view: NSView?) -> NSTextView? {
        guard let view else { return nil }
        if let text = view as? NSTextView, text.isEditable { return text }
        return view.subviews.lazy.compactMap { textView(in: $0) }.first
    }

}

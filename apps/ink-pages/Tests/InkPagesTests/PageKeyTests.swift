import AppKit
import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages
@testable import NoteFormat

/// The keys that more than one part of a notebook window reads (#940): an arrow moves the
/// selection, moves a focused size handle or moves the caret of the typed text box, and scrolls or
/// turns the page only when none of them takes it. The keys go to the test's own window, which is
/// never ordered in, so nothing reaches the screen or another app.
@MainActor
@Suite(.serialized) struct PageKeyTests {
    let fixture: FixtureNote

    init() throws {
        fixture = try FixtureNote("page-key-tests")
    }

    /// A notebook window on page 1 of the fixture, at Zoom to Width, its pages holding the focus.
    @MainActor struct Shown {
        let window: KeyedOffscreenWindow
        let viewer: PageViewer
        let pages: PageImages
        let editor: EditSession

        /// The moves sent so far, each as its offset in page pixels.
        var moves: [CGVector] {
            editor.pending.compactMap { waiting in
                guard case .moveElements(let move) = waiting.edit else { return nil }
                return CGVector(dx: move.dx, dy: move.dy)
            }
        }
    }

    /// The window's subtitle on page `number` of the fixture's four, a file on this Mac.
    static func subtitle(_ number: Int, selected: Int = 0) -> String {
        NotePlace.mac.subtitle(page: number - 1, count: 4, selected: selected)
    }

    /// `editable` false shows the note with no editor, as a note opened from a file; `selecting`
    /// selects the text box of page 1.
    func open(editable: Bool = true, selecting: Bool = false) async throws -> Shown {
        let editor = try fixture.editor()
        let viewer = PageViewer()
        viewer.editor = editable ? editor : nil
        let pages = PageImages(note: try NoteFile(data: fixture.original))
        await pages.loadPage(0)
        await pages.loadElements(0)
        let window = KeyedOffscreenWindow(size: NotebookWindow.portrait, dark: false)
        window.show(NotebookView(pages: pages, page: 0, viewer: viewer, editor: editable ? editor : nil))
        #expect(try await window.shows(Self.subtitle(1)))
        #expect(try await window.until { viewer.pagesFocused && viewer.content.height > viewer.visible.height })
        let shown = Shown(window: window, viewer: viewer, pages: pages, editor: editor)
        if selecting { try await selectTextBox(shown) }
        return shown
    }

    /// Selects the text box of page 1, which moves as one `moveElements`.
    func selectTextBox(_ shown: Shown) async throws {
        let textBox = try #require(try NoteFile(data: fixture.original).elements(page: 0).first { $0.kind == .textBox })
        let item = try #require(shown.pages.selectable(0)?.first { $0.record == textBox.record })
        shown.viewer.selection.selectAll([item.id], page: 0)
        #expect(try await shown.window.shows(Self.subtitle(1, selected: 1)))
    }

    @Test(arguments: [
        (PageKey.rightArrow, CGVector(dx: 1, dy: 0)), (.leftArrow, CGVector(dx: -1, dy: 0)),
        (.downArrow, CGVector(dx: 0, dy: 1)), (.upArrow, CGVector(dx: 0, dy: -1)),
    ])
    func anArrowMovesTheSelectionAndNotThePage(key: PageKey, direction: CGVector) async throws {
        let shown = try await open(selecting: true)
        defer { shown.window.close() }
        let offset = shown.viewer.offset
        shown.window.press(key)
        #expect(try await shown.window.until { !shown.moves.isEmpty }, "\(shown.window.lastWait)")
        let move = try #require(shown.moves.first)
        #expect(shown.moves.count == 1)
        #expect((move.dx != 0) == (direction.dx != 0) && (move.dy != 0) == (direction.dy != 0))
        #expect(move.dx * direction.dx + move.dy * direction.dy > 0)
        #expect(shown.viewer.offset == offset && shown.viewer.scrollTarget == nil)
        #expect(shown.window.subtitle == Self.subtitle(1, selected: 1))
        // Shift moves by ten steps, as a second move: the release ended the first.
        shown.window.press(key, modifiers: .shift)
        #expect(try await shown.window.until { shown.moves.count == 2 }, "\(shown.window.lastWait)")
        let long = try #require(shown.moves.last)
        #expect(abs(long.dx - move.dx * 10) < 0.01 && abs(long.dy - move.dy * 10) < 0.01, "\(move), \(long)")
        #expect(shown.viewer.offset == offset)
    }

    @Test func withNoSelectionTheArrowsScrollAndTurnThePage() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        let offset = shown.viewer.offset
        shown.window.press(.downArrow)
        #expect(try await shown.window.until { shown.viewer.offset.y > offset.y })
        // The page is as wide as the window, so Right turns it.
        shown.window.press(.rightArrow)
        #expect(try await shown.window.shows(Self.subtitle(2)))
        #expect(shown.editor.pending.isEmpty)
    }

    /// On a note that takes no edit, the arrow still scrolls and the bar says why nothing moved (#896).
    @Test func onAReadOnlyNoteAnArrowScrollsAndTheBarSaysWhy() async throws {
        let shown = try await open(editable: false)
        defer { shown.window.close() }
        let offset = shown.viewer.offset
        shown.window.press(.downArrow)
        #expect(try await shown.window.until { shown.viewer.offset.y > offset.y })
        #expect(!shown.viewer.readOnlyNotice, "no selection, so no edit was tried")
        try await selectTextBox(shown)
        shown.window.press(.upArrow)
        #expect(try await shown.window.until { shown.viewer.offset.y == offset.y })
        #expect(shown.viewer.readOnlyNotice)
        shown.viewer.readOnlyNotice = false
        shown.window.pressKey("\u{7F}", keyCode: 51, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.readOnlyNotice })
        #expect(!shown.viewer.selection.isEmpty && shown.editor.pending.isEmpty)
        // A held Delete says it once.
        shown.viewer.readOnlyNotice = false
        shown.window.pressKey("\u{7F}", keyCode: 51, modifiers: [], repeated: true)
        #expect(!shown.viewer.readOnlyNotice)
    }

    /// Page Down, Home and End have one meaning: they leave the selection where it is.
    @Test func thePageKeysScrollWithASelection() async throws {
        let shown = try await open(selecting: true)
        defer { shown.window.close() }
        let offset = shown.viewer.offset
        shown.window.press(.pageDown)
        #expect(try await shown.window.until { shown.viewer.offset.y > offset.y })
        shown.window.press(.end)
        #expect(try await shown.window.shows(Self.subtitle(4)))
        #expect(shown.editor.pending.isEmpty)
    }

    @Test func anArrowMovesTheFocusedCropHandle() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        let picture = try #require(try NoteFile(data: fixture.original).elements(page: 0).first { $0.kind == .picture })
        let item = try #require(shown.pages.selectable(0)?.first { $0.record == picture.record })
        shown.viewer.selection.selectAll([item.id], page: 0)
        let crop = try #require(shown.editor.cropStart(item, page: 0))
        shown.viewer.crop = crop
        #expect(try await shown.window.until { !shown.viewer.pagesFocused }, "the handle never took the focus")
        // The handle in focus is a left one, so Right makes the kept part narrower.
        shown.window.press(.rightArrow)
        #expect(try await shown.window.until { shown.viewer.crop != crop })
        #expect((shown.viewer.crop?.kept.width ?? .infinity) < crop.kept.width)
        #expect(shown.editor.pending.isEmpty && shown.window.subtitle == Self.subtitle(1, selected: 1))
        // Crop mode over, the pages have the keys again.
        shown.viewer.crop = nil
        try await expectPagesFocused(shown)
    }

    /// Places a picture on page 1, its first size handle taking the focus.
    func placePicture(_ shown: Shown) throws {
        let context = try #require(
            CGContext(
                data: nil, width: 48, height: 32, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
        let picture = try PictureImport.make(try #require(context.makeImage()), folder: fixture.folder)
        shown.viewer.placePicture(picture, page: 0, centre: CGPoint(x: 960, y: 500), editor: shown.editor)
    }

    @Test func anArrowMovesTheFocusedHandleOfAPlacedPicture() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        try placePicture(shown)
        let width = try #require(shown.viewer.pictureDraft?.draft.box.rect.width)
        #expect(try await shown.window.until { !shown.viewer.pagesFocused }, "the handle never took the focus")
        shown.window.press(.rightArrow)
        #expect(try await shown.window.until { shown.viewer.pictureDraft?.draft.box.rect.width != width })
        #expect(shown.window.subtitle == Self.subtitle(1))
        // Escape drops the picture and sends nothing.
        shown.window.pressKey("\u{1B}", keyCode: 53, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.pictureDraft == nil })
        #expect(shown.editor.pending.isEmpty)
        try await expectPagesFocused(shown)
    }

    /// In the typed text box every page key is the text's own: the caret moves, the page stays.
    @Test func thePageKeysStayInTheTypedTextBox() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        let field = try await openTextBox(shown)
        field.insertText("One\nTwo", replacementRange: field.selectedRange())
        #expect(try await shown.window.until { shown.viewer.textDraft?.text == "One\nTwo" })
        let offset = shown.viewer.offset
        shown.window.press(.leftArrow)
        #expect(try await shown.window.until { field.selectedRange().location == 6 })
        shown.window.press(.upArrow)
        #expect(try await shown.window.until { field.selectedRange().location < 4 })
        for key in [PageKey.rightArrow, .downArrow, .pageDown, .end, .home] { shown.window.press(key) }
        // Return adds a line, Space a space and Delete takes it back; none is the window's.
        field.setSelectedRange(NSRange(location: 7, length: 0))
        shown.window.pressKey("\r", keyCode: 36, modifiers: [])
        shown.window.pressKey(" ", keyCode: 49, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.textDraft?.text == "One\nTwo\n " })
        shown.window.pressKey("\u{7F}", keyCode: 51, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.textDraft?.text == "One\nTwo\n" })
        #expect(shown.viewer.offset == offset && shown.window.subtitle == Self.subtitle(1))
        #expect(shown.editor.pending.isEmpty)
        // Escape sends the box, and the pages have the keys again.
        shown.window.pressKey("\u{1B}", keyCode: 53, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.textDraft == nil })
        #expect(shown.editor.pending.count == 1)
        #expect(try await shown.window.until { shown.viewer.pagesFocused }, "the pages never took the focus back")
        shown.window.press(.downArrow)
        #expect(try await shown.window.until { shown.viewer.offset.y > offset.y })
    }

    @Test func returnPlacesTheWaitingShape() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        shown.viewer.shapeTool = .ellipse
        shown.window.pressKey("\r", keyCode: 36, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.shapeTool == nil })
        #expect(shown.editor.pending.count == 1 && shown.viewer.layout == .scroll)
    }

    /// Delete and Forward Delete, each as its character and key code (#883).
    nonisolated static let deleteKeys: [(String, UInt16)] = [("\u{7F}", 51), ("\u{F728}", 117)]

    @Test(arguments: deleteKeys)
    func deleteRemovesTheSelection(character: String, keyCode: UInt16) async throws {
        let shown = try await open()
        defer { shown.window.close() }
        // With no selection the key changes nothing.
        shown.window.pressKey(character, keyCode: keyCode, modifiers: [])
        #expect(shown.editor.pending.isEmpty)
        try await selectTextBox(shown)
        shown.window.pressKey(character, keyCode: keyCode, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.selection.isEmpty })
        #expect(shown.editor.pending.count == 1)
        #expect(shown.editor.pending.contains { if case .deleteElements = $0.edit { true } else { false } })
    }

    /// In the page list Delete asks about the page and leaves the selection on it alone.
    @Test func deleteInThePageListAsksToDeleteThePage() async throws {
        let shown = try await open(selecting: true)
        defer { shown.window.close() }
        try await focusPageList(shown)
        shown.window.pressKey("\u{7F}", keyCode: 51, modifiers: [])
        #expect(try await shown.window.until { shown.editor.removalAsked == [0] })
        #expect(shown.editor.pending.isEmpty && !shown.viewer.selection.isEmpty)
    }

    /// In the page list the arrows move through its rows.
    @Test func anArrowInThePageListShowsTheNextPage() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        try await focusPageList(shown)
        shown.window.press(.downArrow)
        #expect(try await shown.window.shows(Self.subtitle(2)), "offset \(shown.viewer.offset)")
        // The list keeps the keys, so a second press moves through it too.
        shown.window.press(.downArrow)
        #expect(try await shown.window.shows(Self.subtitle(3)), "offset \(shown.viewer.offset)")
        #expect(!shown.viewer.pagesFocused)
    }

    /// Gives the page list the focus.
    @discardableResult
    func focusPageList(_ shown: Shown) async throws -> NSTableView {
        #expect(try await shown.window.until { Self.table(in: shown.window.contentView) != nil })
        let table = try #require(Self.table(in: shown.window.contentView))
        shown.window.makeFirstResponder(table)
        #expect(try await shown.window.until { !shown.viewer.pagesFocused })
        return table
    }

    /// Opens an empty typed text box on page 1 with the Text tool, the caret in it.
    func openTextBox(_ shown: Shown) async throws -> NSTextView {
        shown.viewer.textTool = true
        let size = shown.editor.pageSize(0)
        shown.viewer.textClick(
            page: 0, at: CGPoint(x: 240, y: 320), pageSize: CGSize(width: size.width, height: size.height))
        #expect(try await shown.window.until { TextToolTests.textView(in: shown.window.contentView) != nil })
        let field = try #require(TextToolTests.textView(in: shown.window.contentView))
        #expect(try await shown.window.until { shown.window.firstResponder === field })
        return field
    }

    func expectPagesFocused(_ shown: Shown) async throws {
        #expect(
            try await shown.window.until { shown.viewer.pagesFocused },
            "the pages never took the focus: \(String(describing: shown.window.firstResponder))")
    }

    /// The first table view under `view`: the page list.
    static func table(in view: NSView?) -> NSTableView? {
        guard let view else { return nil }
        if let table = view as? NSTableView { return table }
        return view.subviews.lazy.compactMap { table(in: $0) }.first
    }

    @Test func inTheGridReturnOpensThePageAndAnArrowTurnsIt() async throws {
        let shown = try await open(selecting: true)
        defer { shown.window.close() }
        shown.viewer.layout = .grid
        shown.window.press(.rightArrow)
        #expect(try await shown.window.shows(Self.subtitle(2)))
        #expect(shown.editor.pending.isEmpty)
        // The focus may go to the page list as the page turns; the next arrow still moves by a cell.
        shown.window.press(.rightArrow)
        #expect(try await shown.window.shows(Self.subtitle(3)))
        shown.window.press(.leftArrow)
        #expect(try await shown.window.shows(Self.subtitle(2)))
        shown.window.pressKey("\r", keyCode: 36, modifiers: [])
        #expect(try await shown.window.until { shown.viewer.layout == .scroll })
        try await expectPagesFocused(shown)
    }
}

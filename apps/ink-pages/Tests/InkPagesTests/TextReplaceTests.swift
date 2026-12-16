import AppKit
import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages
@testable import NoteFormat

/// Find and Replace inside typed text boxes (#344), over the tablet's fixture note: each changed
/// box is one `editText`, and no stroke is touched.
@MainActor
@Suite(.serialized) final class TextReplaceTests {
    let note: FixtureNote

    init() throws {
        note = try FixtureNote("text-replace-tests")
    }

    func editor() throws -> EditSession { try note.editor() }

    func edits(_ editor: EditSession) -> [(page: Int, record: Int, text: String)] {
        editor.pending.compactMap { waiting in
            if case .editText(let page, let element, let text, _, _) = waiting.edit {
                return (page, element.record, text)
            }
            return nil
        }
    }

    func find(_ editor: EditSession, _ query: String, _ replacement: String) -> NoteText {
        let text = NoteText(indexer: NoteIndexer())
        text.showReplace(editor.textBoxes())
        text.query = query
        text.replacement = replacement
        return text
    }

    @Test func occurrencesIgnoreCaseAndDoNotOverlap() {
        #expect(TextReplacement.ranges(of: "aa", in: "AAaa a").count == 2)
        #expect(TextReplacement.ranges(of: "", in: "a").isEmpty)
        #expect(TextReplacement.replacing("a", with: "o", in: "Banana", occurrence: 1) == "Banona")
        #expect(TextReplacement.replacing("A", with: "aa", in: "Banana") == "Baanaanaa")
        #expect(TextReplacement.replacing("x", with: "o", in: "Banana", occurrence: 0) == "Banana")
    }

    @Test func replaceAllEditsTheTextBoxesAndNeverTheInk() throws {
        let editor = try editor()
        let box = try #require(editor.textBoxes().first)
        let word = try #require(box.text.split(whereSeparator: { !$0.isLetter }).first.map(String.init))
        let boxes = editor.textBoxes().filter { !TextReplacement.ranges(of: word, in: $0.text).isEmpty }
        let text = find(editor, word, "Zebra")
        #expect(text.hasMatch)
        text.replaceAll(in: editor)
        let sent = edits(editor)
        #expect(sent.count == boxes.count && editor.pending.count == sent.count)
        #expect(sent.allSatisfy { $0.text.contains("Zebra") })
        // Every edit names a text box, never a stroke.
        for edit in sent {
            let element = try #require(try editor.base.elements(page: edit.page).first { $0.record == edit.record })
            #expect(element.kind == .textBox)
        }
        // The boxes read back with the edits on their way, so nothing is left to replace.
        #expect(text.search.matches.isEmpty && !text.hasMatch)
        #expect(editor.textBoxes().contains { $0.text.contains("Zebra") })
    }

    @Test func replaceChangesOneOccurrenceAndMovesPastItsReplacement() throws {
        let editor = try editor()
        // A letter the boxes hold more than once, so there is a next match to move to.
        let all = editor.textBoxes().map(\.text).joined().lowercased()
        let letter = String(try #require(all.first { one in one.isLetter && all.filter { $0 == one }.count > 1 }))
        let text = find(editor, letter, letter + letter)
        let count = text.search.matches.count
        #expect(count > 1)
        text.replace(in: editor)
        #expect(edits(editor).count == 1)
        // One occurrence became two, and the current match is the one after them.
        #expect(text.search.matches.count == count + 1 && text.search.current == 2)
    }

    @Test func aReplaceThatWouldEmptyABoxLeavesItAndSaysSo() throws {
        let editor = try editor()
        let box = try #require(editor.textBoxes().first)
        let text = find(editor, box.text, "")
        text.replaceAll(in: editor)
        #expect(editor.refusal == Copy.replaceWouldEmptyBox)
        #expect(!edits(editor).contains { $0.record == box.editing?.record && $0.page == box.page })
    }

    @Test func spellingTakesTheNotesLanguageElseTheMacs() {
        let available = ["en", "en_GB", "pt_BR", "pt_PT"]
        #expect(SpellingLanguage.pick(note: "pt_BR", available: available) == "pt_BR")
        #expect(SpellingLanguage.pick(note: "en_US", available: available) == "en")
        #expect(SpellingLanguage.pick(note: "pt_AO", available: ["pt_PT"]) == "pt_PT")
        #expect(SpellingLanguage.pick(note: "none", available: available) == nil)
        #expect(SpellingLanguage.pick(note: nil, available: available) == nil)
        #expect(SpellingLanguage.pick(note: "ja_JP", available: available) == nil)
    }

    /// The text view that holds the open box checks spelling as it is typed. The window is the
    /// test's own and never ordered in.
    @Test func theOpenTextBoxChecksSpelling() async throws {
        let editor = try editor()
        let viewer = PageViewer()
        viewer.editor = editor
        let box = try #require(editor.textBoxes().first)
        viewer.textDraft = box
        let size = editor.pageSize(box.page)
        let window = KeyedOffscreenWindow(size: CGSize(width: 700, height: 940), dark: false)
        window.show(
            InlineTextBox(viewer: viewer, pixels: 2.8, pageSize: CGSize(width: size.width, height: size.height))
                .frame(width: 700, height: 940, alignment: .topLeading))
        defer { window.close() }
        #expect(
            try await window.until { (window.firstResponder as? NSTextView)?.isContinuousSpellCheckingEnabled == true })
    }
}

/// A copy of the fixture note in its own folder, removed with the suite that holds it.
@MainActor
final class FixtureNote {
    let folder: URL
    let copy: URL
    let original: Data

    init(_ name: String) throws {
        (folder, copy, original) = try FakeTablet.fixtureCopy(name)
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
}

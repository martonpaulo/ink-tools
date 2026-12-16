import CoreGraphics
import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

@testable import InkPages
@testable import NoteFormat

/// What the find bar says and finds (#322), and a Heading's label from the index (#331).
@MainActor
struct NoteTextTests {
    /// The note's text once a recognizer that reads «word» at the top left of every page is done.
    static func read(_ name: String = "content.note") async throws -> (NoteText, URL) {
        let folder = try NoteIndexTests.scratch()
        let text = NoteText(
            indexer: NoteIndexer(
                store: NoteIndexStore(root: folder), recognizer: FakeRecognizer(delay: .zero),
                pageImage: NoteIndexTests.blank))
        await text.run(note: try Fixtures.note(name))
        return (text, folder)
    }

    @Test func testTheBarSaysTheReadingThenTheCountThenNoResults() async throws {
        let waiting = NoteText(indexer: NoteIndexer(store: NoteIndexStore(root: URL(filePath: "/dev/null"))))
        waiting.showFind()
        #expect(waiting.status == "")
        waiting.query = "word"
        #expect(waiting.status == Copy.readingHandwritingStart)
        let (text, folder) = try await Self.read()
        defer { try? FileManager.default.removeItem(at: folder) }
        text.showFind()
        text.query = "WORD"
        #expect(text.status == Copy.matchOf(1, 4))
        text.previous()
        #expect(text.status == Copy.matchOf(4, 4))
        #expect(text.search.currentMatch?.page == 3)
        text.query = "orchard"
        #expect(text.status == Copy.noResults)
        text.closeFind()
        #expect(!text.findShown && text.query.isEmpty)
    }

    @Test func testAHeadingIsLabelledByTheWordsInsideItsBox() async throws {
        let (text, folder) = try await Self.read()
        defer { try? FileManager.default.removeItem(at: folder) }
        let over = Heading(
            page: 1, level: 1, box: PageRect(x: 0, y: 0, width: 100, height: 60), bitmapAddress: 0, encoding: nil)
        let elsewhere = Heading(
            page: 1, level: 1, box: PageRect(x: 500, y: 500, width: 100, height: 60), bitmapAddress: 0, encoding: nil)
        #expect(text.words(in: over) == "word")
        #expect(text.words(in: elsewhere) == nil)
        #expect(text.text(pages: [0, 2]) == "word\n\nword")
    }

    /// The bar's scope reads the note's own keywords and finds by their text; a scope changed
    /// while a find runs finds again (#359).
    @Test func testTheKeywordsScopeFindsTheNotesKeywordsByTheirText() async throws {
        let (text, folder) = try await Self.read("keywords-tablet.note")
        defer { try? FileManager.default.removeItem(at: folder) }
        let keyword = try #require(try Fixtures.note("keywords-tablet.note").keywords().first)
        // While the handwriting is still read, the keywords already answer.
        let scratch = try NoteIndexTests.scratch()
        defer { try? FileManager.default.removeItem(at: scratch) }
        let waiting = NoteText(
            indexer: NoteIndexer(
                store: NoteIndexStore(root: scratch), recognizer: FakeRecognizer(delay: .milliseconds(300)),
                pageImage: NoteIndexTests.blank))
        let note = try Fixtures.note("keywords-tablet.note")
        let reading = Task { await waiting.run(note: note) }
        while waiting.indexer.state == .idle { await Task.yield() }
        waiting.query = keyword.text
        waiting.scope = .keywords
        #expect(waiting.status == Copy.matchOfIn(1, waiting.search.matches.count, Copy.keywords))
        await reading.value
        text.showFind()
        text.query = keyword.text
        // The fake recognizer reads «word» on every page, so All Text finds no keyword.
        #expect(text.search.matches.isEmpty)
        text.scope = .keywords
        #expect(text.search.currentMatch?.page == keyword.page)
        #expect(text.status == Copy.matchOfIn(1, text.search.matches.count, Copy.keywords))
        text.scope = .stars
        #expect(text.search.matches.isEmpty)
        #expect(text.status == Copy.noStarsTitle, "the fixture has no star")
    }

    /// A scope whose places cannot be read says so by name, and the other scopes still find (#359).
    @Test func testAScopeThatCannotBeReadSaysSoAndTheOthersStillFind() async throws {
        let base = try Fixtures.note("content.note")
        var pairs = base.footer.pairs
        // A Heading whose block is the file's first bytes: no style, box or picture.
        pairs.append(.init(key: "TITLE_000100000000", value: "0"))
        let broken = try NoteFile(
            bytes: try NoteWriter.withFooter(
                base, prefix: Array(base.bytes[..<NoteWriter.footerAddress(base)]), pairs: pairs))
        let folder = try NoteIndexTests.scratch()
        defer { try? FileManager.default.removeItem(at: folder) }
        let text = NoteText(
            indexer: NoteIndexer(
                store: NoteIndexStore(root: folder), recognizer: FakeRecognizer(delay: .zero),
                pageImage: NoteIndexTests.blank))
        await text.run(note: broken)
        text.showFind()
        text.query = "word"
        text.scope = .headings
        #expect(text.search.matches.isEmpty && text.status == Copy.headingsFailedTitle)
        #expect(text.statusHelp == Copy.findScopeWayOut(Copy.headingsFailedTitle))
        text.scope = .stars
        #expect(text.status == Copy.noStarsTitle)
        text.scope = .allText
        #expect(text.status == Copy.matchOf(1, 4))
        #expect(text.statusHelp == text.status)
    }

    /// A page that could not be read is said beside the count, and beside «No results», where a
    /// missing word would look like a word that is not there (#900).
    @Test func testTheBarSaysHowManyPagesAreNotRead() async throws {
        let folder = try NoteIndexTests.scratch()
        defer { try? FileManager.default.removeItem(at: folder) }
        let pages = WordsByPage(["word", nil, "word", nil])
        let text = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: folder), recognizer: pages, pageImage: pages.image))
        let note = try Fixtures.note("content.note")
        await text.run(note: note)
        text.showFind()
        #expect(text.status.isEmpty)
        text.query = "word"
        #expect(text.status == "1 of 2, 2 pages not read")
        #expect(text.shortStatus == "1 of 2, 2 not read")
        #expect(text.statusHelp == Copy.findUnreadHelp(Copy.matchOf(1, 2), 2))
        text.query = "orchard"
        #expect(text.status == "No results, 2 pages not read")
        // The places of a note with none of them are read from the note itself.
        text.scope = .keywords
        #expect(!text.status.contains("not read"))
        text.scope = .allText

        // One of the two is read by the next reading, and then neither is missing.
        pages.set("orchard", on: 1)
        await text.refresh(note: note, changed: [])
        #expect(text.status == "1 of 1, 1 page not read")
        pages.set("word", on: 3)
        await text.refresh(note: note, changed: [])
        #expect(text.status == "1 of 1" && text.statusHelp == text.status)
    }

    /// Done with a scope on ends the find with no match, so the view stays on its page (#359).
    @Test func testDoneWithAScopeOnLeavesNoMatch() async throws {
        let (text, folder) = try await Self.read("keywords-tablet.note")
        defer { try? FileManager.default.removeItem(at: folder) }
        let keyword = try #require(try Fixtures.note("keywords-tablet.note").keywords().first)
        text.showFind()
        text.scope = .keywords
        text.query = keyword.text
        #expect(text.search.currentMatch != nil)
        text.closeFind()
        #expect(text.search.matches.isEmpty && text.search.currentMatch == nil)
        #expect(text.scope == .keywords, "the scope is kept while the window is open")
    }

    /// Export as Markdown (#364) over a note the tablet made with Headings: one `#` line per Heading,
    /// at its level, and the page's recognised words; a note whose words are not read yet has none.
    @Test func testTheMarkdownExportHasEveryHeadingAtItsLevelAndTheWords() async throws {
        let (text, folder) = try await Self.read("headings-tablet.note")
        defer { try? FileManager.default.removeItem(at: folder) }
        let note = try Fixtures.note("headings-tablet.note")
        let headings = try note.headings()
        #expect(!headings.isEmpty)
        let markdown = try ExportCommands.markdown(note, text: text)
        let marks = markdown.split(separator: "\n").filter { $0.hasPrefix("#") }
        #expect(marks.map { $0.prefix { $0 == "#" }.count } == headings.map(\.level))
        #expect(markdown.contains("word"), "the fake recognizer's word on each page")
    }
}

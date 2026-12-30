import Foundation
import Testing

@testable import NoteFormat

/// A page added, duplicated or deleted, and an empty note, written by the computer (#922).
@Suite struct NoteWriterPagesTests {
    static func note(_ name: String) throws -> NoteFile {
        try NoteFile(data: try FixtureTests.fixture("\(name).note"))
    }

    /// The fixtures of a Manta, with the pages they hold.
    static let mantaNotes = [
        "blank", "content", "custom-template-tablet", "elements-tablet", "headings-tablet", "keywords-tablet",
        "lasso-delete-tablet", "links-tablet", "pages54-tablet", "picture-tablet", "realtime-text-tablet",
        "shapes-tablet", "templates", "wrapped-text-tablet",
    ]

    static func ids(_ file: NoteFile) -> [String] { file.pages.map { $0.metadata["PAGEID"] ?? "" } }

    /// `file`'s page addresses, by `PAGEID`.
    static func blocks(_ file: NoteFile) throws -> [String: Int] {
        Dictionary(zip(ids(file), try NoteWriter.pageAddresses(file)), uniquingKeysWith: { first, _ in first })
    }

    struct Seeded: RandomNumberGenerator {
        var state: UInt64
        mutating func next() -> UInt64 {
            state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
            return state
        }
    }

    @Test func testALinkIntoADeletedPageIsNamed() throws {
        let file = try Self.note("links-tablet")
        // Page 1 holds a link to page 3, by its PAGEID.
        let links = try NoteWriter.linksInto(file, page: 2)
        #expect(links == [PageLink(page: 0, box: PageRect(x: 292, y: 393, width: 785, height: 171))])
        #expect(try NoteWriter.linksInto(file, page: 1).isEmpty)
        let removed = try NoteFile(bytes: try NoteWriter.removePage(file, at: 2))
        #expect(Self.ids(removed) == Array(Self.ids(file).prefix(2)))
        // The link's block stays where it was, so the page can name it.
        let link = try #require(file.footer.pairs.first { $0.key.hasPrefix("LINKO_00010393") })
        #expect(removed.footer[link.key] == link.value)
    }

    @Test func testTheLastPageIsNeverRemoved() throws {
        let file = try Self.note("headings-tablet")
        #expect(throws: NoteFormatError.lastPage) { try NoteWriter.removePage(file, at: 0) }
        #expect(throws: NoteFormatError.badPage(1)) { try NoteWriter.removePage(file, at: 1) }
    }

    @Test func testARemovedPageTakesItsKeywordsAndTheNextMovesUp() throws {
        let file = try Self.note("keywords-tablet")
        let second = try file.keywords().filter { $0.page == 1 }
        #expect(!second.isEmpty)
        let removed = try NoteFile(bytes: try NoteWriter.removePage(file, at: 0))
        #expect(Self.ids(removed) == [Self.ids(file)[1]])
        #expect(try removed.keywords().map(\.text) == second.map(\.text))
        #expect(try removed.keywords().allSatisfy { $0.page == 0 })
        // Only the footer changed, so the tablet's count of page saves did not.
        #expect(removed.footer[NoteWriter.dirtyKey] == file.footer[NoteWriter.dirtyKey])
    }

    @Test func testAnAddedPageKeepsItsTemplateAndHasNoInk() throws {
        let file = try Self.note("keywords-tablet")
        let added = try NoteFile(bytes: try NoteWriter.addPage(file, at: 1, like: 0, pageID: "P-new"))
        #expect(Self.ids(added) == [Self.ids(file)[0], "P-new", Self.ids(file)[1]])
        let page = added.pages[1].metadata
        #expect(page["PAGESTYLE"] == file.pages[0].metadata["PAGESTYLE"])
        #expect(page["BGLAYER"] == file.pages[0].metadata["BGLAYER"])
        #expect(page["TOTALPATH"] == "0")
        #expect(page["LAYERINFO"] == Registry.NotefileWriterByteEdit.blankPageLayerInfo)
        #expect(page["LAYERSEQ"] == Registry.NotefileWriterByteEdit.blankPageLayerSequence)
        #expect(try added.render(page: 1).pixels == file.render(page: 0, ink: false).pixels)
        // The keywords of the old page 2 are on page 3 now.
        #expect(try added.keywords().map(\.page) == file.keywords().map { $0.page == 1 ? 2 : 0 })
        let dirty = try #require(file.footer[NoteWriter.dirtyKey].flatMap { Int($0) })
        #expect(added.footer[NoteWriter.dirtyKey] == String(dirty + 1))
        #expect(NoteCheck.problem(in: added) == nil)
    }

    @Test func testADuplicateKeepsItsHeadingsKeywordsAndStars() throws {
        let headings = try Self.note("headings-tablet")
        let copy = try NoteFile(bytes: try NoteWriter.duplicatePage(headings, at: 0, pageID: "P-copy"))
        #expect(Self.ids(copy) == [Self.ids(headings)[0], "P-copy"])
        let boxes = try headings.headings().map(\.box)
        #expect(try copy.headings().filter { $0.page == 0 }.map(\.box) == boxes)
        #expect(try copy.headings().filter { $0.page == 1 }.map(\.box) == boxes)
        #expect(try copy.render(page: 1).pixels == headings.render(page: 0).pixels)
        #expect(NoteCheck.problem(in: copy) == nil)

        let keywords = try Self.note("keywords-tablet")
        let twice = try NoteFile(bytes: try NoteWriter.duplicatePage(keywords, at: 0, pageID: "P-copy"))
        let first = try keywords.keywords().filter { $0.page == 0 }.map(\.text)
        #expect(try twice.keywords().filter { $0.page == 1 }.map(\.text) == first)
        #expect(
            try twice.keywords().filter { $0.page == 2 }.map(\.text)
                == keywords.keywords().filter { $0.page == 1 }.map(\.text))

        // Stars are a page value and element records: the copy keeps them, a new page has none.
        let starred = try Self.starred(keywords)
        let starredCopy = try NoteFile(bytes: try NoteWriter.duplicatePage(starred, at: 0, pageID: "P-copy"))
        #expect(starredCopy.pages[1].metadata[NoteWriter.starsKey] == Self.stars)
        let blank = try NoteFile(bytes: try NoteWriter.addPage(starred, at: 1, like: 0, pageID: "P-new"))
        #expect(blank.pages[1].metadata[NoteWriter.starsKey] == nil)
    }

    @Test func testALinkIntoThePageFromAnotherNoteIsNotCopied() throws {
        let file = try Self.note("keywords-tablet")
        let address = try NoteWriter.pageAddresses(file)[0]
        let pairs = file.footer.pairs + [Metadata.Pair(key: "LINKI_00010000", value: String(address))]
        let linked = try NoteFile(
            bytes: try NoteWriter.withFooter(
                file, prefix: Array(file.bytes[..<NoteWriter.footerAddress(file)]), pairs: pairs))
        let copy = try NoteFile(bytes: try NoteWriter.duplicatePage(linked, at: 0, pageID: "P-copy"))
        #expect(copy.footer.pairs.filter { $0.key.hasPrefix("LINKI_") }.map(\.key) == ["LINKI_00010000"])
    }

    @Test(arguments: mantaNotes)
    func testUntouchedPagesKeepTheirBytes(note name: String) throws {
        let file = try Self.note(name)
        let before = try Self.blocks(file)
        let last = file.pages.count - 1
        var results = [
            try NoteWriter.addPage(file, at: 0, like: last, pageID: "P-new"),
            try NoteWriter.duplicatePage(file, at: last, pageID: "P-new"),
        ]
        if file.pages.count > 1 { results.append(try NoteWriter.removePage(file, at: 0)) }
        for bytes in results {
            let after = try NoteFile(bytes: bytes)
            #expect(
                Array(bytes[..<NoteWriter.footerAddress(file)]) == Array(file.bytes[..<NoteWriter.footerAddress(file)]))
            for (id, address) in try Self.blocks(after) where id != "P-new" {
                #expect(before[id] == address, "\(name): page \(id)")
            }
        }
    }

    @Test func testAnUnmeasuredNoteIsRefused() throws {
        for (name, page) in [("nomad", 0), ("landscape-tablet", 0)] {
            let file = try Self.note(name)
            #expect(throws: NoteFormatError.self) { try NoteWriter.addPage(file, at: 0, like: page, pageID: "P-new") }
            #expect(throws: NoteFormatError.self) { try NoteWriter.duplicatePage(file, at: page, pageID: "P-new") }
            #expect(throws: NoteFormatError.self) {
                try NoteWriter.emptyNote(like: file, fileID: "F-new", pageID: "P-new")
            }
        }
    }

    @Test func testAnEmptyNoteReadsAndDrawsItsTemplate() throws {
        let file = try Self.note("keywords-tablet")
        let empty = try NoteFile(bytes: try NoteWriter.emptyNote(like: file, fileID: "F-new", pageID: "P-new"))
        #expect(Self.ids(empty) == ["P-new"])
        #expect(empty.header["FILE_ID"] == "F-new")
        #expect(empty.pages[0].metadata["PAGESTYLE"] == file.pages[0].metadata["PAGESTYLE"])
        #expect(try empty.render(page: 0).pixels == file.render(page: 0, ink: false).pixels)
        #expect(try empty.keywords().isEmpty && empty.headings().isEmpty)
        #expect(empty.bytes.count < file.bytes.count)
        // No byte of the old pages' ink, as their element blocks, is in the new note.
        let elements = try #require(file.pages[0].metadata.address("TOTALPATH"))
        let ink = Array(try file.block(at: elements))
        #expect(!ink.isEmpty)
        #expect(empty.bytes.firstRange(of: ink) == nil)
    }

    @Test func testNewIdsHaveTheTabletsForm() throws {
        var random = Seeded(state: 7)
        let date = try #require(ISO8601DateFormatter().date(from: "2026-11-29T11:04:11Z"))
        let utc = try #require(TimeZone(identifier: "UTC"))
        let page = NoteIDs.page(at: date.addingTimeInterval(0.053_038), in: utc, random: &random)
        #expect(page.hasPrefix("P20261129110411053"))
        #expect(page.count == "P20261129110411053038aleUJ1BJXUnd".count)
        #expect(page.dropFirst(21).allSatisfy { $0.isLetter || $0.isNumber })
        let file = NoteIDs.file(at: date, in: utc, random: &random)
        #expect(file.hasPrefix("F20261129110411000000") && file.count == page.count)
        #expect(NoteIDs.page(at: date, in: utc, random: &random) != NoteIDs.page(at: date, in: utc, random: &random))
    }

    static let stars = "5642,8258,63"

    /// `file` with stars on its first page, in a page block of its own as the tablet writes one.
    static func starred(_ file: NoteFile) throws -> NoteFile {
        let addresses = try NoteWriter.pageAddresses(file)
        var out = Array(file.bytes[..<NoteWriter.footerAddress(file)])
        let page = out.count
        out += NoteWriter.lengthPrefixed(
            NoteWriter.text(file.pages[0].metadata.pairs + [Metadata.Pair(key: NoteWriter.starsKey, value: stars)]))
        let pairs = file.footer.pairs.map { pair in
            pair.value == String(addresses[0]) && NoteWriter.pageNumber(of: pair.key) == 1
                ? Metadata.Pair(key: pair.key, value: String(page)) : pair
        }
        return try NoteFile(bytes: try NoteWriter.withFooter(file, prefix: out, pairs: pairs))
    }
}

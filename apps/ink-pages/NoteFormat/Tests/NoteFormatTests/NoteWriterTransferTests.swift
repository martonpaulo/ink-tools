import Foundation
import Testing

@testable import NoteFormat

/// Pages of one note copied into another, as a join of two notes, written by the computer (#338).
@Suite struct NoteWriterTransferTests {
    static func note(_ name: String) throws -> NoteFile { try NoteWriterPagesTests.note(name) }
    static func ids(_ file: NoteFile) -> [String] { NoteWriterPagesTests.ids(file) }

    /// `source`'s pages `pages` copied into `target` at `index`, read back.
    static func copied(_ source: NoteFile, _ pages: [Int], into target: NoteFile, at index: Int) throws -> NoteFile {
        try NoteFile(bytes: try NoteWriter.copyPages(source, pages: pages, into: target, at: index))
    }

    @Test func testAJoinKeepsEveryPageOfBothNotes() throws {
        let target = try Self.note("links-tablet")
        let source = try Self.note("headings-tablet")
        let joined = try Self.copied(source, Array(source.pages.indices), into: target, at: target.pages.count)
        #expect(Self.ids(joined) == Self.ids(target) + Self.ids(source))
        // Every block of the note it joins keeps its bytes, and only new blocks follow.
        let end = NoteWriter.footerAddress(target)
        #expect(Array(joined.bytes[..<end]) == Array(target.bytes[..<end]))
        for page in source.pages.indices {
            let copy = target.pages.count + page
            #expect(try joined.render(page: copy).pixels == source.render(page: page).pixels)
            #expect(try joined.elements(page: copy) == source.elements(page: page))
        }
        for page in target.pages.indices {
            #expect(try joined.render(page: page).pixels == target.render(page: page).pixels)
        }
        // The Headings come along, at their new page, with their pictures.
        let headings = try source.headings()
        let moved = try joined.headings().filter { $0.page >= target.pages.count }
        #expect(moved.map(\.box) == headings.map(\.box))
        #expect(moved.map(\.level) == headings.map(\.level))
        #expect(moved.map(\.page) == headings.map { $0.page + target.pages.count })
        for (one, other) in zip(moved, headings) {
            #expect(try joined.image(of: one).pixels == source.image(of: other).pixels)
        }
        let dirty = try #require(target.footer[NoteWriter.dirtyKey].flatMap { Int($0) })
        #expect(joined.footer[NoteWriter.dirtyKey] == String(dirty + source.pages.count))
        #expect(NoteCheck.problem(in: joined) == nil)
    }

    @Test func testPagesPutInTheMiddleMoveTheLaterKeywordsOn() throws {
        let target = try Self.note("keywords-tablet")
        let source = try Self.note("links-tablet")
        let joined = try Self.copied(source, [1, 2], into: target, at: 1)
        let ids = Self.ids(target)
        #expect(Self.ids(joined) == [ids[0]] + Array(Self.ids(source)[1...]) + [ids[1]])
        #expect(try joined.keywords().map(\.text) == target.keywords().map(\.text))
        #expect(try joined.keywords().map(\.page) == target.keywords().map { $0.page == 1 ? 3 : 0 })
    }

    @Test func testTheKeywordsAndStarsOfACopiedPageComeAlong() throws {
        let source = try NoteWriterPagesTests.starred(try Self.note("keywords-tablet"))
        let target = try Self.note("links-tablet")
        let joined = try Self.copied(source, [0], into: target, at: 0)
        #expect(try joined.keywords().map(\.text) == source.keywords().filter { $0.page == 0 }.map(\.text))
        #expect(try joined.keywords().allSatisfy { $0.page == 0 })
        #expect(joined.pages[0].metadata[NoteWriter.starsKey] == NoteWriterPagesTests.stars)
    }

    @Test func testALinkBetweenCopiedPagesLeadsToTheCopy() throws {
        let source = try Self.note("links-tablet")
        let target = try Self.note("keywords-tablet")
        let joined = try Self.copied(source, Array(source.pages.indices), into: target, at: 0)
        // Page 1 holds a link to page 3, by its PAGEID: it now leads to page 3 of the joined note.
        let pair = try #require(joined.footer.pairs.first { $0.key.hasPrefix("LINKO_00010393") })
        let link = try NoteFile.metadata(joined.bytes, at: try #require(Metadata.address(text: pair.value)))
        #expect(link["LINKFILEID"] == target.header["FILE_ID"])
        #expect(link["OBJPAGE"] == "3")
        #expect(link["PAGEID"] == Self.ids(source)[2])
        // A link to another note or to a web page is copied as it is.
        #expect(joined.footer.pairs.filter { $0.key.hasPrefix("LINKO_") }.count == 4)
        #expect(try NoteWriter.linksInto(joined, page: 2) == NoteWriter.linksInto(source, page: 2))
    }

    @Test func testALinkToAPageLeftBehindIsNamed() throws {
        let file = try Self.note("links-tablet")
        let box = PageRect(x: 292, y: 393, width: 785, height: 171)
        #expect(try NoteWriter.linksLeaving(file, pages: [0]) == [PageLink(page: 0, box: box)])
        #expect(try NoteWriter.linksLeaving(file, pages: [2]) == [PageLink(page: 0, box: box)])
        #expect(try NoteWriter.linksLeaving(file, pages: [0, 2]).isEmpty)
        #expect(try NoteWriter.linksLeaving(file, pages: [1]).isEmpty)
        // A copy of page 1 alone keeps the link as it was: it still names the page of the other note.
        let target = try Self.note("keywords-tablet")
        let joined = try Self.copied(file, [0], into: target, at: 2)
        let pair = try #require(joined.footer.pairs.first { $0.key.hasPrefix("LINKO_00030393") })
        let link = try NoteFile.metadata(joined.bytes, at: try #require(Metadata.address(text: pair.value)))
        #expect(link["LINKFILEID"] == file.header["FILE_ID"])
        #expect(link["OBJPAGE"] == "3")
    }

    @Test func testACustomTemplateComesAlong() throws {
        let source = try Self.note("custom-template-tablet")
        let target = try Self.note("links-tablet")
        let joined = try Self.copied(source, [0], into: target, at: 1)
        #expect(joined.pages[1].style == source.pages[0].style)
        #expect(try joined.render(page: 1).pixels == source.render(page: 0).pixels)
        let styles = { (file: NoteFile) in Set(file.footer.pairs.map(\.key).filter { $0.hasPrefix("STYLE_") }) }
        #expect(styles(joined) == styles(target).union(styles(source)))
    }

    @Test func testTheReadBackTellsAnotherPage() throws {
        let file = try Self.note("headings-tablet")
        let joined = try Self.copied(file, [0], into: try Self.note("links-tablet"), at: 0)
        #expect(try !NoteWriter.copyUnproved(file, page: 0, joined, page: 0))
        #expect(try NoteWriter.copyUnproved(file, page: 0, joined, page: 1))
    }

    @Test func testNotesOfTwoPageSizesAreRefused() throws {
        let manta = try Self.note("links-tablet")
        let nomad = try Self.note("nomad")
        #expect(manta.pageSize != nomad.pageSize)
        #expect(NoteWriter.transferRefusal(from: nomad, pages: [0], into: manta) == .pageSize)
        #expect(throws: NoteFormatError.transferRefused(.pageSize)) {
            try NoteWriter.copyPages(nomad, pages: [0], into: manta, at: 0)
        }
        #expect(throws: NoteFormatError.transferRefused(.pageSize)) {
            try NoteWriter.copyPages(manta, pages: [0], into: nomad, at: 0)
        }
    }

    @Test func testANoteIsNotJoinedWithItsOwnCopy() throws {
        let file = try Self.note("links-tablet")
        #expect(throws: NoteFormatError.transferRefused(.samePages)) {
            try NoteWriter.copyPages(file, pages: [1], into: file, at: 0)
        }
    }

    @Test func testALandscapePageIsRefused() throws {
        let landscape = try Self.note("landscape-tablet")
        let target = try Self.note("links-tablet")
        let page = try #require(landscape.pages.indices.first { landscape.pages[$0].isHorizontal })
        #expect(NoteWriter.transferRefusal(from: landscape, pages: [page], into: target) == .unmeasured)
    }

    @Test func testABadPageListIsRefused() throws {
        let source = try Self.note("links-tablet")
        let target = try Self.note("keywords-tablet")
        #expect(throws: NoteFormatError.badPage(3)) {
            try NoteWriter.copyPages(source, pages: [3], into: target, at: 0)
        }
        #expect(throws: NoteFormatError.badPage(3)) {
            try NoteWriter.copyPages(source, pages: [0], into: target, at: 3)
        }
        #expect(throws: NoteFormatError.badPageList("no page to copy")) {
            try NoteWriter.copyPages(source, pages: [], into: target, at: 0)
        }
        #expect(throws: NoteFormatError.badPageList("a page is named twice")) {
            try NoteWriter.copyPages(source, pages: [0, 0], into: target, at: 0)
        }
    }

    @Test(arguments: NoteWriterPagesTests.mantaNotes)
    func testEveryMantaNoteJoinsTheBlankNote(note name: String) throws {
        let source = try Self.note(name)
        let target = try Self.note(name == "blank" ? "links-tablet" : "blank")
        let joined = try Self.copied(source, Array(source.pages.indices), into: target, at: target.pages.count)
        #expect(joined.pages.count == target.pages.count + source.pages.count)
        let last = source.pages.count - 1
        #expect(try joined.render(page: target.pages.count + last).pixels == source.render(page: last).pixels)
    }
}

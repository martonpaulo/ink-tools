import Foundation
import Testing

@testable import NoteFormat

/// Two copies of one note changed on both sides: the pages that differ, and a page of one taken into the other (#909).
@Suite struct NoteComparisonTests {
    static func content() throws -> NoteFile { try NoteWriterPagesTests.note("content") }
    static let stroke = PenStroke(points: (0..<16).map { CGPoint(x: 200 + 30 * $0, y: 400) }, thickness: 400)

    static func inked(_ file: NoteFile, page: Int) throws -> NoteFile {
        try NoteFile(bytes: try NoteWriter.addStrokes(file, page: page, strokes: [Self.stroke]))
    }

    static func newID(_ seed: UInt64) -> String {
        var random = NoteWriterPagesTests.Seeded(state: seed)
        return NoteIDs.page(at: Date(timeIntervalSince1970: 1_800_000_000), in: .gmt, random: &random)
    }

    @Test func theSameNoteHasNoDifference() throws {
        let note = try Self.content()
        #expect(NoteDiff.differences(note, note).isEmpty)
    }

    @Test func inkOnOnePageNamesThatPageAlone() throws {
        let note = try Self.content()
        let inked = try Self.inked(note, page: 1)
        #expect(NoteDiff.differences(note, inked) == [PageDifference(first: 1, second: 1, kinds: [.ink])])
    }

    @Test func aPageInOneCopyOnlyIsNamedOnItsSide() throws {
        let note = try Self.content()
        let removed = try NoteFile(bytes: try NoteWriter.removePage(note, at: 2))
        #expect(NoteDiff.differences(note, removed) == [PageDifference(first: 2, second: nil, kinds: [.onlyFirst])])
        #expect(NoteDiff.differences(removed, note) == [PageDifference(first: nil, second: 2, kinds: [.onlySecond])])
    }

    /// A page that moved is named alone, not the pages it passed, nor the pages after an added one.
    @Test func aMovedPageIsNamedAloneAndAnAddedOneMovesNoOther() throws {
        let note = try Self.content()
        let moved = try NoteFile(bytes: try NoteWriter.movePage(note, from: 0, to: 2))
        #expect(NoteDiff.differences(note, moved) == [PageDifference(first: 0, second: 2, kinds: [.moved])])
        let added = try NoteFile(bytes: try NoteWriter.addPage(note, at: 0, like: 0, pageID: Self.newID(1)))
        #expect(NoteDiff.differences(note, added) == [PageDifference(first: nil, second: 0, kinds: [.onlySecond])])
    }

    /// The keywords of a moved page take its new number: they are the same keywords, so only the move is named.
    @Test func aMovedPageKeepsItsKeywords() throws {
        let note = try NoteWriterPagesTests.note("keywords-tablet")
        #expect(try note.keywords().contains { $0.page == 0 })
        let moved = try NoteFile(bytes: try NoteWriter.movePage(note, from: 0, to: 1))
        #expect(NoteDiff.differences(note, moved) == [PageDifference(first: 0, second: 1, kinds: [.moved])])
        let removed = try NoteFile(bytes: try NoteWriter.removePage(note, at: 1))
        let kept = try NoteFile(
            bytes: try NoteWriter.copyPage(note, page: 1, into: removed, at: 1, pageID: Self.newID(3)))
        // The page taken back has a new id, so it is another page; the first page keeps its keywords.
        #expect(
            NoteDiff.differences(note, kept) == [
                PageDifference(first: 1, second: nil, kinds: [.onlyFirst]),
                PageDifference(first: nil, second: 1, kinds: [.onlySecond]),
            ])
    }

    @Test func bothSidesChangedNamesEachChange() throws {
        let note = try Self.content()
        let mine = try Self.inked(note, page: 0)
        let theirs = try NoteFile(bytes: try NoteWriter.removePage(try Self.inked(note, page: 3), at: 1))
        #expect(
            NoteDiff.differences(mine, theirs) == [
                PageDifference(first: 0, second: 0, kinds: [.ink]),
                PageDifference(first: 1, second: nil, kinds: [.onlyFirst]),
                PageDifference(first: 3, second: 2, kinds: [.ink]),
            ])
    }

    @Test func aPageOfTheOtherCopyComesInAsANewPageAndChangesNoOther() throws {
        let note = try Self.content()
        let theirs = try Self.inked(note, page: 1)
        let id = Self.newID(2)
        let taken = try NoteFile(
            bytes: try NoteWriter.copyPage(theirs, page: 1, into: note, at: note.pages.count, pageID: id))
        #expect(NoteWriterPagesTests.ids(taken) == NoteWriterPagesTests.ids(note) + [id])
        // Every block of the note it went into keeps its bytes.
        let end = NoteWriter.footerAddress(note)
        #expect(Array(taken.bytes[..<end]) == Array(note.bytes[..<end]))
        for page in note.pages.indices {
            #expect(try taken.render(page: page).pixels == note.render(page: page).pixels)
        }
        #expect(try taken.render(page: note.pages.count).pixels == theirs.render(page: 1).pixels)
        #expect(try taken.elements(page: note.pages.count) == theirs.elements(page: 1))
        #expect(NoteCheck.problem(in: taken) == nil)
        // Compared again, the new page is the one difference.
        #expect(NoteDiff.differences(note, taken) == [PageDifference(first: nil, second: 4, kinds: [.onlySecond])])
    }

    @Test func aPageTakenWithAnIdTheNoteHoldsIsRefused() throws {
        let note = try Self.content()
        let id = try #require(note.pages[0].metadata["PAGEID"])
        #expect(throws: NoteFormatError.transferRefused(.samePages)) {
            try NoteWriter.copyPage(note, page: 1, into: note, at: 0, pageID: id)
        }
        // Without a new id, a copy of the same note is still refused.
        #expect(throws: NoteFormatError.transferRefused(.samePages)) {
            try NoteWriter.copyPages(note, pages: [1], into: note, at: 0)
        }
    }
}

import Foundation
import ImageIO
import InkPagesTestSupport
import Testing

@testable import InkPages

/// What Share offers (#467): the note's file, and the page in view as PNG and PDF.
@MainActor
struct NoteShareTests {
    @Test func aNoteOffersItsFileAndThePageInView() throws {
        let file = Fixtures.folder.appending(path: "content.note")
        let note = try Fixtures.note("content.note")
        let share = try #require(NoteShare.offer(file: file, note: note, page: 1, name: "Meeting"))
        #expect(share.file == file)
        let page = try #require(share.page)
        #expect(page.page == 1)
        #expect(page.name == "Meeting page 2")
        let png = try page.png()
        let source = try #require(CGImageSourceCreateWithData(png as CFData, nil))
        #expect(CGImageSourceGetType(source) as String? == "public.png")
        let image = try #require(CGImageSourceCreateImageAtIndex(source, 0, nil))
        let drawn = try PageExport.image(of: note, page: 1)
        #expect(image.width == drawn.width && image.height == drawn.height)
        #expect(try page.pdf().starts(with: Data("%PDF".utf8)))
    }

    @Test func withNoPageInViewOnlyTheFileIsOffered() throws {
        let file = Fixtures.folder.appending(path: "content.note")
        let note = try Fixtures.note("content.note")
        let share = try #require(NoteShare.offer(file: file, note: note, page: nil, name: "Meeting"))
        #expect(share.page == nil)
    }

    /// While edits shown in the window are on their way, the file does not hold them: only the page,
    /// drawn as shown, is offered.
    @Test func editsOnTheirWayHoldBackTheFile() throws {
        let file = Fixtures.folder.appending(path: "content.note")
        let note = try Fixtures.note("content.note")
        let share = try #require(
            NoteShare.offer(file: file, note: note, page: 0, name: "Meeting", editsOnTheirWay: 1))
        #expect(share.file == nil)
        #expect(share.page != nil)
    }

    /// No note file, no Share: the toolbar item and File › Share stand disabled.
    @Test func withNoFileNothingIsOffered() throws {
        #expect(NoteShare.offer(file: nil, note: try Fixtures.note("content.note"), page: 0, name: "Meeting") == nil)
    }
}

import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages
@testable import NoteFormat

// The find's and the Headings sidebar's renders, beside RenderTests.swift to keep that file under
// SwiftLint's length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// Find in Note with matches, with none, narrowed to the Headings and to absent Stars (#359),
    /// and while the handwriting is read (#322), and the Headings sidebar with its outline and empty
    /// (#331). The note is `content.note` with typed words drawn in and two Headings added; Vision
    /// reads the words, as in the app.
    @Test func textStates() async throws {
        let note = try Self.noteWithText()
        // The Headings read, so the «headings» render shows the outline, not the failure state.
        #expect(try note.headings().map(\.level) == [1, 2])
        let drawn = PageImages(note: note)
        for index in note.pages.indices {
            await drawn.loadThumbnail(index, scale: 1)
            await drawn.loadPage(index)
        }
        let store = scratch.appending(path: "Index")
        let read = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: store), recognizer: VisionRecognizer(preferred: ["en-US"]))
        )
        await read.indexer.run(note: note)
        read.showFind()
        read.query = "harvest"
        try await render("find-matches", Self.sizes) { NotebookView(pages: drawn).environment(read) }
        // Each page of the Contact Sheet carries its results, the current one drawn as on the page (#900).
        for index in note.pages.indices { await drawn.loadThumbnail(index, .grid, scale: 1) }
        try await render("find-grid", Self.sizes) {
            NotebookView(pages: drawn, viewer: PageViewer(layout: .grid)).environment(read)
        }
        // The last page has no image to read, so the count says a page is missing from the result (#900).
        let unread = NoteText(
            indexer: NoteIndexer(
                store: NoteIndexStore(root: scratch.appending(path: "Unread")),
                recognizer: VisionRecognizer(preferred: ["en-US"]),
                pageImage: { try $1 == 3 ? nil : $0.render(page: $1).cgImage() }))
        await unread.run(note: note)
        unread.showFind()
        unread.query = "harvest"
        #expect(unread.unreadPages == 1)
        try await render("find-unread", Self.sizes) { NotebookView(pages: drawn).environment(unread) }
        // The scope and the missing page together, which the smallest window has no room for.
        unread.scope = .headings
        try await render("find-unread-headings", Self.sizes) { NotebookView(pages: drawn).environment(unread) }
        let none = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: store), recognizer: VisionRecognizer(preferred: ["en-US"]))
        )
        await none.indexer.run(note: note)
        none.showFind()
        none.query = "orchard"
        try await render("find-none", Self.sizes) { NotebookView(pages: drawn).environment(none) }
        // Narrowed to the Headings: only the «Harvest plan» Heading's word of the three (#359).
        let scoped = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: store), recognizer: VisionRecognizer(preferred: ["en-US"]))
        )
        await scoped.run(note: note)
        scoped.showFind()
        scoped.query = "harvest"
        scoped.scope = .headings
        try await render("find-headings", Self.sizes) { NotebookView(pages: drawn).environment(scoped) }
        // A scope the note holds nothing of says so: this note has no five-star mark.
        scoped.scope = .stars
        try await render("find-stars-none", Self.sizes) { NotebookView(pages: drawn).environment(scoped) }
        let reading = NoteText(indexer: NoteIndexer(store: NoteIndexStore(root: store)))
        reading.showFind()
        reading.query = "harvest"
        try await render("find-reading", Self.sizes) { NotebookView(pages: drawn).environment(reading) }
        let outline = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: store), recognizer: VisionRecognizer(preferred: ["en-US"]))
        )
        await outline.indexer.run(note: note)
        try await render("headings", Self.sizes) {
            NotebookView(pages: drawn, sidebar: .headings).environment(outline)
        }
        let plain = PageImages(note: try Fixtures.note("content.note"))
        await plain.loadPage(0)
        try await render("headings-empty", Self.sizes) {
            NotebookView(pages: plain, sidebar: .headings).environment(none)
        }
    }

    /// `content.note` with typed words on pages 1 and 3, and two Headings: one over the words on
    /// page 1, at level 1, and one on page 4 with only its handwriting, at level 2.
    static func noteWithText() throws -> NoteFile {
        var note = try Fixtures.note("content.note")
        let title = PageRect(x: 200, y: 300, width: 1300, height: 160)
        note = try NoteFile(
            bytes: try NoteWriter.drawText(note, page: 0, text: "Harvest plan", in: title, fontSize: 110))
        note = try NoteFile(
            bytes: try NoteWriter.drawText(
                note, page: 0, text: "Spring harvest notes", in: PageRect(x: 200, y: 700, width: 1500, height: 140),
                fontSize: 90))
        note = try NoteFile(
            bytes: try NoteWriter.drawText(
                note, page: 2, text: "Harvest day", in: PageRect(x: 200, y: 500, width: 1300, height: 140), fontSize: 90
            ))
        var bytes = Array(note.bytes[..<NoteWriter.footerAddress(note)])
        var pairs = note.footer.pairs
        let seeds = PageRect(x: 200, y: 200, width: 700, height: 120)
        for (page, level, rect, words) in [(0, 1, title, "Harvest plan"), (3, 2, seeds, "Seed list")] {
            let coverage = try PageDrawing.textCoverage(words, width: rect.width, height: rect.height, fontSize: 90)
            let pixels = coverage.map {
                $0 >= NoteWriter.halfCoverage ? RattaRLE.Grey.black : RattaRLE.Grey.transparent
            }
            let bitmap = bytes.count
            bytes += NoteWriter.lengthPrefixed(RattaRLE.encode(pixels, greyscale: note.storesGreyscale))
            let box = "\(rect.x),\(rect.y),\(rect.width),\(rect.height)"
            let block = bytes.count
            bytes += NoteWriter.lengthPrefixed(
                NoteWriter.text([
                    .init(key: "TITLELEVEL", value: String(level)),
                    // The level is the style's place: a block without one reads as a failure (#359).
                    .init(key: "TITLESTYLE", value: Registry.NotefileFormatVersions.headingStyles[level - 1]),
                    .init(key: "TITLERECTORI", value: box),
                    .init(key: "TITLEBITMAP", value: String(bitmap)), .init(key: "TITLEPROTOCOL", value: "RATTA_RLE"),
                ]))
            pairs.append(
                .init(key: String(format: "TITLE_%04d%04d%04d", page + 1, rect.y, rect.x), value: String(block)))
        }
        return try NoteFile(bytes: try NoteWriter.withFooter(note, prefix: bytes, pairs: pairs))
    }
}

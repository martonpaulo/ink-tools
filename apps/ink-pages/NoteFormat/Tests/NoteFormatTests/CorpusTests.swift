import Foundation
import Testing

@testable import NoteFormat

/// Every page of public sample notes of `philips/supernote-typescript` (Apache-2.0, the app's
/// NOTICE.md): A5X, A6X and Manta, format versions 11 to 16 and firmware 3.15 and 3.26, with ruler
/// lines, shapes, stars, erasers, Headings and a sticker. Each page's elements must read, so a record
/// the reader does not know fails here before it turns a page of a person's note unselectable
/// (#465, after #459). `Fixtures/corpus` holds 11 of the 29 samples, the smallest of each kind;
/// `NOTE_CORPUS=<folder>` reads every `.note` of another folder instead, such as all 29.
@Suite struct CorpusTests {
    static func samples() throws -> [URL] {
        let folder: URL
        if let given = ProcessInfo.processInfo.environment["NOTE_CORPUS"], !given.isEmpty {
            folder = URL(filePath: given, directoryHint: .isDirectory)
        } else {
            folder = try #require(Bundle.module.url(forResource: "Fixtures/corpus", withExtension: nil))
        }
        return try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "note" }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
    }

    @Test func everyPageOfEveryPublicSampleReadsItsElements() throws {
        let samples = try Self.samples()
        #expect(!samples.isEmpty)
        for sample in samples {
            let name = sample.lastPathComponent
            let file = try NoteFile(data: try Data(contentsOf: sample))
            for page in file.pages.indices {
                #expect(throws: Never.self, "\(name) page \(page + 1)") { _ = try file.elements(page: page) }
            }
        }
    }

    /// The eraser sample's page keeps two lasso loops in its log, after its ink; they are no ink,
    /// so the page has only the nine strokes the tablet draws, elements 9 to 17 (#465).
    @Test func aLassoLoopIsNoElement() throws {
        let url = try #require(
            Bundle.module.url(forResource: "Fixtures/corpus/erase-n5-20260016-all-mechanisms", withExtension: "note"))
        let file = try NoteFile(data: try Data(contentsOf: url))
        #expect(try file.elements(page: 0).map { $0.record + 1 } == Array(9...17))
    }

    /// The firmware 3.15 sample's second page holds a record whose data is not where the reader
    /// looks: it is stepped over and counted, and the page's other elements read (#465).
    @Test func aRecordWithoutItsDataIsSteppedOverNotThePage() throws {
        let url = try #require(
            Bundle.module.url(forResource: "Fixtures/corpus/blank-a6x-3.15.27-two-pages", withExtension: "note"))
        let file = try NoteFile(data: try Data(contentsOf: url))
        let page = try file.readElements(page: 1)
        #expect(!page.skipped.isEmpty)
        #expect(!page.elements.isEmpty)
    }

    /// The shapes sample holds a five-star mark drawn on the tablet: the reader names it a star
    /// and its page starred, and keeps it as ink too; no other bundled sample holds one (#359).
    @Test func aFiveStarMarkIsReadAsAStar() throws {
        let folder = try #require(Bundle.module.url(forResource: "Fixtures/corpus", withExtension: nil))
        let samples = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
        for sample in samples where sample.pathExtension == "note" {
            let name = sample.lastPathComponent
            let starred = try NoteFile(data: try Data(contentsOf: sample)).starredPages()
            #expect(starred == (name == "blank-a6x-3.15.27-shapes-rtr.note" ? [0] : []), "\(name)")
        }
        let url = try #require(
            Bundle.module.url(forResource: "Fixtures/corpus/blank-a6x-3.15.27-shapes-rtr", withExtension: "note"))
        let page = try NoteFile(data: try Data(contentsOf: url)).readElements(page: 0)
        #expect(page.stars == [32])
        #expect(page.elements.contains { $0.record == 32 && $0.kind == .stroke })
    }

    /// Each five-star mark with its page and the box of its ink, the list the Stars view shows (#349).
    @Test func eachFiveStarMarkHasItsPageAndBox() throws {
        let url = try #require(
            Bundle.module.url(forResource: "Fixtures/corpus/blank-a6x-3.15.27-shapes-rtr", withExtension: "note"))
        let file = try NoteFile(data: try Data(contentsOf: url))
        let marks = try file.starMarks()
        let ink = try #require(try file.elements(page: 0).first { $0.record == 32 })
        #expect(marks == [StarMark(page: 0, record: 32, box: ink.bounds)])
        #expect(try file.starredPages() == Set(marks.map(\.page)))
    }
}

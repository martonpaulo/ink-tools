import Foundation
import Testing

@testable import NoteFormat

/// The check every note passes before the app edits it, and the proof of a file the Mac wrote (#891).
@Suite struct NoteCheckTests {
    /// A two-page note with `header`, `footer`, `page` (the second page) and `layer` pairs beside the usual
    /// ones. A value of `"block"` becomes the address of a block of three bytes.
    static func note(
        header headerPairs: [(String, String)] = [], footer: [(String, String)] = [], page: [(String, String)] = [],
        layer: [(String, String)] = [], raw: String = ""
    ) throws -> NoteFile {
        var builder = NoteBuilder()
        let block = String(builder.block([1, 2, 3]))
        let filled = { (pairs: [(String, String)]) in pairs.map { ($0.0, $0.1 == "block" ? block : $0.1) } }
        let header = builder.metadata([("FILE_TYPE", "NOTE")] + headerPairs)
        let main = builder.metadata([("LAYERNAME", "MAINLAYER"), ("LAYERBITMAP", block)] + filled(layer))
        let first = builder.metadata([("PAGEID", "P1"), ("MAINLAYER", "0")])
        let text = [("PAGEID", "P2"), ("MAINLAYER", String(main))] + filled(page)
        let second = builder.block(Array((text.map { "<\($0.0):\($0.1)>" }.joined() + raw).utf8))
        let end = builder.metadata(
            [("PAGE1", String(first)), ("PAGE2", String(second)), ("FILE_FEATURE", String(header))] + filled(footer))
        builder.bytes += NoteWriter.tailMarker + NoteWriter.word(end)
        return try NoteFile(bytes: builder.bytes)
    }

    @Test(arguments: try DamagedCopiesTests.notes()) func everySampleSurvivesAnUnchangedRewrite(note url: URL) throws {
        #expect(NoteCheck.problem(in: try NoteFile(data: try Data(contentsOf: url))) == nil)
    }

    @Test func anUnknownBlockIsNamedWithItsPage() throws {
        #expect(NoteCheck.problem(in: try Self.note()) == nil)
        #expect(
            NoteCheck.problem(in: try Self.note(page: [("AUDIOTRACK", "block")]))
                == .unknownPart("AUDIOTRACK", page: 2))
        #expect(
            NoteCheck.problem(in: try Self.note(layer: [("LAYERDEPTH", "block")]))
                == .unknownPart("LAYERDEPTH", page: 2))
        #expect(
            NoteCheck.problem(in: try Self.note(footer: [("AUDIO_0002", "block")]))
                == .unknownPart("AUDIO_0002", page: nil))
        // A title whose page number this reader cannot read would stay behind on a page move.
        #expect(
            NoteCheck.problem(in: try Self.note(footer: [("TITLE_X", "block")])) == .unknownPart("TITLE_X", page: nil))
    }

    /// A note of a tablet model the reader does not know is read, never written, and names its model (#928).
    @Test func anUnknownModelIsNamedAndTheNoteStaysReadOnly() throws {
        for model in Registry.NotefileFormatVersions.models {
            let known = try Self.note(header: [("APPLY_EQUIPMENT", model)])
            #expect(known.knowsModel)
            #expect(NoteCheck.readOnlyReason(in: known) == nil, "\(model)")
        }
        #expect(try Self.note(header: [("APPLY_EQUIPMENT", "N5")]).pageSize.width == 1920)
        let unknown = try Self.note(header: [("APPLY_EQUIPMENT", "N7")])
        #expect(unknown.pages.count == 2)
        #expect(unknown.pageSize.width == 1404)
        #expect(NoteCheck.readOnlyReason(in: unknown) == .unknownModel("N7"))
        #expect(NoteCheck.readOnlyReason(in: try Self.note()) == .unknownModel(nil))
        // A model it knows keeps the reasons of the rewrite check.
        let notKept = try Self.note(header: [("APPLY_EQUIPMENT", "N6")], raw: "left over")
        #expect(NoteCheck.readOnlyReason(in: notKept) == .notKept(page: 2))
    }

    /// A note whose pages cannot be read still names, from its header, a tablet model the reader does not know (#928).
    @Test func aNoteThatCannotBeReadNamesAnUnknownModel() throws {
        func unreadable(_ header: [(String, String)]) throws -> [UInt8] {
            var bytes = try Self.note(header: header).bytes
            let mark = Array("<PAGEID:P2>".utf8)
            let at = try #require(bytes.indices.first { bytes[$0...].starts(with: mark) })
            // The second page's length now runs past the end of the file.
            bytes.replaceSubrange(at - 4..<at, with: [0xf0, 0xff, 0xff, 0x7f])
            #expect(throws: (any Error).self) { try NoteFile(bytes: bytes) }
            return bytes
        }
        let unknown = try unreadable([("APPLY_EQUIPMENT", "N7")])
        #expect(NoteCheck.unknownModel(inUnreadable: unknown) == .unknownModel("N7"))
        #expect(NoteCheck.unknownModel(inUnreadable: try unreadable([])) == .unknownModel(nil))
        #expect(NoteCheck.unknownModel(inUnreadable: try unreadable([("APPLY_EQUIPMENT", "N6")])) == nil)
        #expect(NoteCheck.unknownModel(inUnreadable: Array("not a note at all".utf8)) == nil)
    }

    @Test(arguments: try DamagedCopiesTests.notes()) func everySampleIsOfAKnownModel(note url: URL) throws {
        #expect(try NoteFile(data: try Data(contentsOf: url)).knowsModel)
    }

    /// An unknown key that names no block is a plain value: the writer keeps it, so the note is edited.
    @Test func anUnknownKeyWithNoBlockIsNoProblem() throws {
        let page = [("AUDIOTRACK", "0"), ("AUDIONAME", ""), ("AUDIOSTATE", "none"), ("AUDIOSIZE", "99999999")]
        #expect(NoteCheck.problem(in: try Self.note(footer: [("AUDIO", "0")], page: page)) == nil)
    }

    /// Text between two pairs is lost when the block is written again.
    @Test func aBlockThatDoesNotComeBackIsNamed() throws {
        #expect(NoteCheck.problem(in: try Self.note(raw: "left over")) == .notKept(page: 2))
    }

    @Test func aPageMoveIsProvedAndAWrongOneIsNot() throws {
        let file = try NoteWriterTests.content()
        let count = file.pages.count
        let moved = try NoteFile(bytes: try NoteWriter.movePage(file, from: 0, to: count - 1))
        let order = Array(1..<count) + [0]
        #expect(NoteCheck.unproved(file, moved, order: order) == nil)
        #expect(NoteCheck.unproved(file, file, order: order) == 1)
        #expect(NoteCheck.unproved(file, moved, order: Array(order.dropLast())) == count)
        #expect(NoteCheck.unproved(file, moved, order: order + [0]) == count + 1)
        var damaged = moved.bytes
        let address = try NoteWriter.pageAddresses(file)[0]
        damaged[address + NoteFile.wordSize + 1] ^= 1
        #expect(NoteCheck.unproved(file, try NoteFile(bytes: damaged), order: order) != nil)
    }

    @Test func aTemplateChangeIsProvedOnItsPagesOnly() throws {
        let file = try NoteWriterStyleTests.templates()
        let template = try #require(file.pages[2].style)
        let changed = try NoteFile(bytes: try NoteWriter.changeStyle(file, pages: [0], like: 2, droppingSource: true))
        #expect(NoteCheck.unproved(file, changed, order: [0, 1], restyled: [0], template: template) == nil)
        #expect(NoteCheck.unproved(file, changed, order: [0, 1], restyled: [0], template: "another") == 1)
        #expect(NoteCheck.unproved(file, changed, order: [0, 1], restyled: [1], template: template) == 1)
        #expect(NoteCheck.unproved(file, changed, order: [0, 1, 2], restyled: [0], template: template) == 3)
    }

    /// The refusal reads as its own sentence wherever an error is shown, never as «error 5».
    @Test func aRefusedWriteSaysWhy() throws {
        let unknown = try Self.note(footer: [("AUDIO_0002", "block")])
        let kept = #expect(throws: InternalFailure.self) { try NoteCheck.requireKept(unknown) }
        #expect(kept?.localizedDescription == InternalFailure.copy["noteNotKept"])
        #expect(kept?.agentLog.contains("AUDIO_0002") == true)
        let file = try NoteWriterTests.content()
        let wrong = #expect(throws: InternalFailure.self) {
            try NoteCheck.proved(file.bytes, from: file, order: [1, 0])
        }
        #expect(wrong?.localizedDescription == InternalFailure.copy["writeNotProved"])
        #expect(NoteFormatError.badPage(1).localizedDescription == NoteFormatError.badPage(1).description)
    }
}

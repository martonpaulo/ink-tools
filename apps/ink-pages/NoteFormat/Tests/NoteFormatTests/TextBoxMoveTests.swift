import Foundation
import Testing

@testable import NoteFormat

/// The lasso's move of a text box (#911), as the Manta writes it on firmware 3.32.46, measured on the
/// owner's reference notes (private; only their byte layout is in
/// `docs/research/2026-11-note-format.md` › Element records): the box's record leaves its place and
/// a copy at the new place comes last, its pixels move with it, and `DISABLE` names the new frame.
/// Every note here is synthetic.
@Suite struct TextBoxMoveTests {
    static let shift = (dx: 100.0, dy: 300.0)

    static func note() throws -> (NoteFile, PageElement) {
        let file = try StrokeWriterTests.note("content.note")
        return (file, try #require(try file.elements(page: 0).first { $0.kind == .textBox }))
    }

    static func moved(_ file: NoteFile, _ box: PageElement, dx: Double = shift.dx, dy: Double = shift.dy) throws
        -> NoteFile
    {
        try NoteFile(bytes: try NoteWriter.change(file, page: 0, records: [box.record], .move(dx: dx, dy: dy)))
    }

    /// The frame `x,y,width,height` of the record's data, field 4.
    static func frame(_ record: RawRecords.Record) throws -> [Int] {
        let reader = ElementRecord.Reader(bytes: record.bytes, page: 0)
        let field = try reader.dataFields(number: 0)[4]
        return String(decoding: field, as: UTF8.self).split(separator: ",").compactMap { Int($0) }
    }

    // MARK: - The marks

    @Test func theCopyComesLastAndTheBoxLeavesItsPlace() throws {
        let (before, box) = try Self.note()
        let after = try Self.moved(before, box)
        let old = try RawRecords(before, page: 0)
        let new = try RawRecords(after, page: 0)
        let number = box.record + 1
        #expect(new.records.count == old.records.count)
        #expect(!new.records.contains { $0.number == number })
        #expect(new.records.dropLast().map(\.bytes) == old.records.filter { $0.number != number }.map(\.bytes))
        let copy = try #require(new.records.last)
        #expect(copy.number == (try #require(old.records.map(\.number).max())) + 1)
        #expect(copy.mark.operation == 97)
    }

    /// The copy is the box's record moved: its box, its points, its outline and the two frames of its
    /// data; every other byte is the same.
    @Test func theCopyIsTheBoxsRecordMoved() throws {
        let (before, box) = try Self.note()
        let after = try Self.moved(before, box)
        let original = try #require(try RawRecords(before, page: 0).records.first { $0.number == box.record + 1 })
        let copy = try #require(try RawRecords(after, page: 0).records.last)
        let (dx, dy) = (Int(Self.shift.dx), Int(Self.shift.dy))
        let frame = try Self.frame(original)
        #expect(try Self.frame(copy) == [frame[0] + dx, frame[1] + dy, frame[2], frame[3]])
        let (old, new) = (original.sections, copy.sections)
        for (at, by) in [(0, dx), (4, dy), (16, dx), (20, dy)] {
            #expect(new.signed(ElementRecord.box + at) == old.signed(ElementRecord.box + at) + by)
        }
        // Every point moves by the same screen units, as the tablet's own copy does.
        let points = (0..<old.pointCount).map { index in
            (0..<2).map {
                new.signed(new.points + 4 + 8 * index + 4 * $0) - old.signed(old.points + 4 + 8 * index + 4 * $0)
            }
        }
        #expect(Set(points).count == 1)
        let read = try #require(try after.elements(page: 0).first { $0.kind == .textBox })
        #expect(abs(read.bounds.minX - box.bounds.minX - Self.shift.dx) <= 1)
        #expect(abs(read.bounds.minY - box.bounds.minY - Self.shift.dy) <= 1)
        #expect(read.content == box.content)
        #expect(new.links == old.links && new.tenBytes == old.tenBytes && new.names == old.names)
        #expect(new.status == 0 && new.trailTail == old.trailTail)
    }

    @Test func disableNamesTheNewFrame() throws {
        let (before, box) = try Self.note()
        let after = try Self.moved(before, box)
        let frame = try Self.frame(
            try #require(try RawRecords(before, page: 0).records.first { $0.number == box.record + 1 }))
        let old = "\(frame[0]),\(frame[1]),\(frame[2]),\(frame[3])"
        let new = "\(frame[0] + Int(Self.shift.dx)),\(frame[1] + Int(Self.shift.dy)),\(frame[2]),\(frame[3])"
        let disabled = try #require(before.pages[0].metadata["DISABLE"])
        #expect(disabled.contains(old))
        #expect(after.pages[0].metadata["DISABLE"] == disabled.replacingOccurrences(of: old, with: new))
    }

    /// The frame's pixels move by the shift: the old frame is clear, the new one holds them.
    @Test func thePixelsMoveWithTheBox() throws {
        let (before, box) = try Self.note()
        let after = try Self.moved(before, box)
        let old = try ElementChangeTests.mainLayer(before, page: 0)
        let new = try ElementChangeTests.mainLayer(after, page: 0)
        let frame = try Self.frame(
            try #require(try RawRecords(before, page: 0).records.first { $0.number == box.record + 1 }))
        let (dx, dy) = (Int(Self.shift.dx), Int(Self.shift.dy))
        var inked = 0
        for row in frame[1]..<(frame[1] + frame[3]) {
            for column in frame[0]..<(frame[0] + frame[2]) {
                let from = row * 1920 + column
                #expect(new[(row + dy) * 1920 + column + dx] == old[from])
                if old[from] != RattaRLE.Grey.transparent { inked += 1 }
            }
        }
        #expect(inked > 0)
        let inNew = { (index: Int) in
            let (column, row) = (index % 1920 - dx, index / 1920 - dy)
            return (frame[0]..<(frame[0] + frame[2])).contains(column)
                && (frame[1]..<(frame[1] + frame[3])).contains(row)
        }
        let inOld = { (index: Int) in
            (frame[0]..<(frame[0] + frame[2])).contains(index % 1920)
                && (frame[1]..<(frame[1] + frame[3])).contains(index / 1920)
        }
        #expect(
            old.indices.allSatisfy {
                inNew($0) || (inOld($0) ? new[$0] == RattaRLE.Grey.transparent : new[$0] == old[$0])
            })
    }

    @Test func aMovedNotePassesTheNoteCheck() throws {
        let (before, box) = try Self.note()
        let after = try Self.moved(before, box)
        ElementChangeTests.expectOnly(page: 0, changedFrom: before, to: after)
    }

    // MARK: - What is refused

    /// One move the writer refuses, and the words its sentence holds.
    struct Refused {
        let note: NoteFile, page: Int, records: [Int], change: ElementChange, words: String
    }

    @Test func aMoveTheMarksDoNotCoverIsRefused() throws {
        let (file, box) = try Self.note()
        let picture = try #require(try file.elements(page: 0).first { $0.kind == .picture })
        let inked = try ElementChangeTests.inked()
        let stroke = try #require(try inked.elements(page: 1).first).record
        let onto = ElementChange.move(
            dx: (picture.bounds.minX - box.bounds.minX).rounded(), dy: (picture.bounds.minY - box.bounds.minY).rounded()
        )
        let cases = [
            Refused(note: inked, page: 1, records: [stroke], change: .move(dx: 10, dy: 0), words: "not measured"),
            Refused(
                note: file, page: 0, records: [picture.record], change: .move(dx: 10, dy: 0), words: "not measured"),
            Refused(
                note: file, page: 0, records: [box.record, picture.record], change: .move(dx: 10, dy: 0),
                words: "not measured"),
            Refused(note: file, page: 0, records: [box.record], change: .move(dx: 10.5, dy: 0), words: "whole pixels"),
            Refused(note: file, page: 0, records: [box.record], change: .move(dx: 0, dy: 0), words: "whole pixels"),
            Refused(note: file, page: 0, records: [box.record], change: .move(dx: 0, dy: 2500), words: "off the page"),
            Refused(note: file, page: 0, records: [box.record], change: onto, words: "over"),
        ]
        for refused in cases {
            let refusal = #expect(throws: NoteFormatError.self) {
                try NoteWriter.change(refused.note, page: refused.page, records: refused.records, refused.change)
            }
            #expect(refusal?.description.contains(refused.words) == true, "\(refusal?.description ?? "no refusal")")
        }
    }
}

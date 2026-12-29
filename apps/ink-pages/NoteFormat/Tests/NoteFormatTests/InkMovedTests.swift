import Foundation
import Testing

@testable import NoteFormat

/// What a tablet that applied a move or a resize must leave (#701): every element the edit did not name, the same
/// ink in the same place, whatever its record number. Every note here is synthetic.
@Suite struct InkMovedTests {
    static func strokes(_ strokes: [PenStroke]) throws -> NoteFile {
        let file = try StrokeWriterTests.note("content.note")
        return try NoteFile(bytes: try NoteWriter.addStrokes(file, page: 1, strokes: strokes))
    }

    static func first(_ file: NoteFile) throws -> PageElement {
        try #require(try file.elements(page: 1).first { ElementChangeTests.starts($0, ElementChangeTests.first) })
    }

    @Test func anUnchangedPageMovesNoInk() throws {
        let note = try ElementChangeTests.inked()
        #expect(try NoteCheck.inkMoved(note, page: 1, note, page: 1, except: []) == nil)
    }

    @Test func aDeletedStrokeIsInkMoved() throws {
        let before = try ElementChangeTests.inked()
        let target = try Self.first(before)
        let after = try ElementChangeTests.changed(
            before, page: 1, records: [target.record], .delete(loop: ElementChangeTests.loop))
        #expect(try NoteCheck.inkMoved(before, page: 1, after, page: 1, except: []) == target.record + 1)
    }

    @Test func aNamedElementMayChange() throws {
        let before = try ElementChangeTests.inked()
        let target = try Self.first(before)
        let after = try ElementChangeTests.changed(
            before, page: 1, records: [target.record], .delete(loop: ElementChangeTests.loop))
        #expect(try NoteCheck.inkMoved(before, page: 1, after, page: 1, except: [target.record]) == nil)
    }

    @Test func aStrokeInAnotherPlaceIsInkMoved() throws {
        let before = try ElementChangeTests.inked()
        let shifted = PenStroke(
            points: ElementChangeTests.first.points.map { CGPoint(x: $0.x + 40, y: $0.y) }, thickness: 600)
        let after = try Self.strokes([shifted, ElementChangeTests.second])
        let target = try Self.first(before)
        #expect(try NoteCheck.inkMoved(before, page: 1, after, page: 1, except: []) == target.record + 1)
    }

    @Test func aRenumberedStrokeIsTheSameInk() throws {
        let before = try ElementChangeTests.inked()
        let after = try Self.strokes([ElementChangeTests.second, ElementChangeTests.first])
        #expect(try Self.first(after).record != (try Self.first(before)).record)
        #expect(try NoteCheck.inkMoved(before, page: 1, after, page: 1, except: []) == nil)
    }

    @Test func aPageWithoutTheStrokesIsInkMoved() throws {
        let note = try ElementChangeTests.inked()
        let other = try StrokeWriterTests.note("content.note")
        #expect(try NoteCheck.inkMoved(note, page: 1, other, page: 1, except: []) != nil)
    }
}

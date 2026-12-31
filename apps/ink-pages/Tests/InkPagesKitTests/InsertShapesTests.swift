import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
// The shapes and the table of Insert (#351): each is written as pen strokes the writer reads back, from one list.
import PortableFoundation
import Testing

@Suite struct InsertShapesTests {
    static let page = (width: 1920, height: 2560)

    @Test func theListHoldsEveryShapeAndTheTableLast() {
        #expect(InsertShapes.ids.count == Set(InsertShapes.ids).count)
        #expect(InsertShapes.ids.last == InsertShapes.tableID)
        for id in ["line", "arrow", "rectangle", "ellipse", "pentagon", "hexagon", "star", "bracketLeft"] {
            #expect(InsertShapes.ids.contains(id))
        }
    }

    @Test(arguments: InsertShapes.ids.filter { $0 != InsertShapes.tableID })
    func everyShapeIsOneStrokeThatFitsTheSafeAreaOnceLanded(id: String) throws {
        let made = try #require(InsertShapes.elements(id: id, page: Self.page))
        #expect(made.count == 1)
        let point = InsertPlace.Point(page: 0, x: 960, y: 1200)
        let placed = try #require(InsertPlace.clipping(made, at: point, page: Self.page))
        let area = PageSafeArea.of(width: Self.page.width, height: Self.page.height)
        let box = try #require(placed.first?.box)
        #expect(box.left >= area.left && box.right <= area.right && box.bottom <= area.bottom)
    }

    @Test func anUnknownIdMakesNothing() {
        #expect(InsertShapes.elements(id: "spiral", page: Self.page) == nil)
        #expect(InsertShapes.elements(id: InsertShapes.tableID, page: Self.page) == nil)
    }

    @Test func aStarHasTenCornersAndAClosedOutline() throws {
        let star = try #require(InsertShapes.elements(id: "star", page: Self.page)?.first)
        guard case .stroke(let points, _, _) = star else {
            Issue.record("not a stroke")
            return
        }
        #expect(points.count == 11 && points.first == points.last)
    }

    @Test func aTableHasEqualCellsAndOneLinePerEdge() throws {
        let made = try #require(InsertShapes.table(rows: 3, columns: 4, page: Self.page))
        #expect(made.count == (3 + 1) + (4 + 1))
        let horizontals = made.prefix(4).compactMap { element -> Int? in
            guard case .stroke(let points, _, _) = element else { return nil }
            return points[0][1]
        }
        let verticals = made.suffix(5).compactMap { element -> Int? in
            guard case .stroke(let points, _, _) = element else { return nil }
            return points[0][0]
        }
        #expect(Set(zip(horizontals, horizontals.dropFirst()).map { $1 - $0 }).count == 1)
        #expect(Set(zip(verticals, verticals.dropFirst()).map { $1 - $0 }).count == 1)
    }

    @Test func aTableStaysWithinOneEditAndTheSafeArea() throws {
        let most = InsertShapes.mostLines
        #expect(InsertShapes.table(rows: 0, columns: 3, page: Self.page) == nil)
        #expect(InsertShapes.table(rows: 3, columns: 0, page: Self.page) == nil)
        #expect(InsertShapes.table(rows: most, columns: 1, page: Self.page) == nil)
        let widest = try #require(InsertShapes.table(rows: 1, columns: most - 3, page: Self.page))
        #expect(widest.count == most)
        let point = InsertPlace.Point(page: 0, x: 960, y: 1200)
        #expect(InsertPlace.clipping(widest, at: point, page: Self.page) != nil)
        let tall = try #require(InsertShapes.table(rows: 20, columns: 20, page: Self.page))
        #expect(InsertPlace.clipping(tall, at: point, page: Self.page) != nil)
    }

    @Test func aTableIsWrittenAsStrokesAndReadsBack() throws {
        let note = try Fixtures.note("content.note")
        let made = try #require(InsertShapes.table(rows: 2, columns: 3, page: Self.page))
        let strokes = made.compactMap { element -> PenStroke? in
            guard case .stroke(let points, _, let thickness) = element else { return nil }
            return PenStroke(points: points.map { CGPoint(x: $0[0] + 300, y: $0[1] + 600) }, thickness: thickness)
        }
        let written = try NoteFile(bytes: try NoteWriter.addStrokes(note, page: 1, strokes: strokes))
        #expect(NoteDiff.untouchedChanged(note, written, edited: [1]).isEmpty)
        #expect(try written.elements(page: 1).count == note.elements(page: 1).count + strokes.count)
    }
}

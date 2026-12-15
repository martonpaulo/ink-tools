import CoreGraphics
import Foundation
import InkPagesKit
import NoteFormat
import Testing

@testable import InkPages

/// The Style panel's geometry, summary and edits (#510): dash pieces along a stroke, fill lines
/// inside a closed outline, «Mixed» for strokes that differ, one send and one undo step per
/// change, and every list from the registry.
@Suite struct StrokeStyleTests {
    static let units = Double(Registry.NotefileWriterByteEdit.widthUnitsPerPixel)

    static func rectangle(_ box: CGRect) -> [CGPoint] {
        [
            box.origin, CGPoint(x: box.maxX, y: box.minY), CGPoint(x: box.maxX, y: box.maxY),
            CGPoint(x: box.minX, y: box.maxY), box.origin,
        ]
    }

    static func ellipse(center: CGPoint, rx: Double, ry: Double) -> [CGPoint] {
        (0...72).map { step in
            let angle = Double(step) / 72 * 2 * .pi
            return CGPoint(x: center.x + rx * cos(angle), y: center.y + ry * sin(angle))
        }
    }

    /// Whether `point` is inside `ring` by the even-odd rule.
    static func inside(_ point: CGPoint, _ ring: [CGPoint]) -> Bool {
        var inside = false
        for (a, b) in zip(ring, ring.dropFirst()) where (a.y > point.y) != (b.y > point.y) {
            if point.x < a.x + (point.y - a.y) / (b.y - a.y) * (b.x - a.x) { inside.toggle() }
        }
        return inside
    }

    static func stroke(_ record: Int, _ points: [CGPoint], colour: Int = 0, thickness: Int = 400) -> StyledStroke {
        StyledStroke(
            element: MovedElement(record: record, box: EditRect(around: points), points: points, isArea: false),
            penColor: colour, thickness: thickness)
    }

    @Test func theListsAreTheRegistryItems() {
        #expect(StyleLists.tones.map(\.rawValue) == Registry.PenPenTonesAndSizes.tones)
        #expect(StyleLists.widths == Registry.PenPenTonesAndSizes.widths)
        #expect(StyleLists.patterns.map(\.rawValue) == Registry.NotefileStrokeStyles.patterns)
        #expect(LinePattern.allCases.map(\.rawValue) == Registry.NotefileStrokeStyles.patterns)
        #expect(StyleLists.densities == Registry.NotefileStrokeStyles.hatchDensities)
        #expect(StyleLists.lengths(of: .line(.dashDot)) == Registry.NotefileStrokeStyles.dashDot)
    }

    @Test func aDashedLineIsItsPiecesAlongThePath() throws {
        let line = [CGPoint(x: 0, y: 100), CGPoint(x: 400, y: 100)]
        // Width 4 px: dashes of 12 and gaps of 8.
        let pieces = StrokeStyle.segments(of: line, lengths: [3, 2], width: 4)
        #expect(pieces.count == 20)
        #expect(pieces.allSatisfy { $0.count >= 2 && $0.allSatisfy { $0.y == 100 } })
        let end = try #require(pieces[0].last)
        let start = try #require(pieces[1].first)
        #expect(abs(end.x - 12) < 0.001 && abs(start.x - 20) < 0.001)
        // A path with a corner keeps each piece on it.
        let corner = [CGPoint(x: 0, y: 0), CGPoint(x: 10, y: 0), CGPoint(x: 10, y: 10)]
        let turned = StrokeStyle.segments(of: corner, lengths: [3, 2], width: 4)
        #expect(turned.first == [CGPoint(x: 0, y: 0), CGPoint(x: 10, y: 0), CGPoint(x: 10, y: 2)])
    }

    @Test func aShortStrokeKeepsOnePiece() {
        let short = [CGPoint(x: 0, y: 0), CGPoint(x: 5, y: 0)]
        #expect(StrokeStyle.segments(of: short, lengths: [8, 3], width: 4) == [short])
        #expect(StrokeStyle.segments(of: short, lengths: [], width: 4) == [short])
    }

    @Test func aSolidAndAHatchFillStayInsideTheOutline() {
        let shapes = [
            Self.rectangle(CGRect(x: 100, y: 200, width: 600, height: 300)),
            Self.ellipse(center: CGPoint(x: 900, y: 900), rx: 300, ry: 180),
        ]
        let fills: [Fill] = [
            .solid(.grey), .hatch(.forward, .black, density: 30), .hatch(.backward, .darkGrey, density: 10),
        ]
        for outline in shapes {
            for fill in fills {
                let lines = ShapeFill.lines(inside: outline, fill: fill, width: 4)
                #expect(!lines.isEmpty)
                #expect(lines.allSatisfy { $0.count >= 2 && $0.count <= ShapeFill.rowsPerStroke * 2 })
                for line in lines {
                    for point in line { #expect(Self.inside(point, outline)) }
                    // Each join between two lines stays inside too.
                    for (a, b) in zip(line, line.dropFirst()) {
                        #expect(Self.inside(CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2), outline))
                    }
                }
            }
        }
        // A solid fill's lines lie closer than their width, so no paper shows.
        let solid = ShapeFill.lines(inside: shapes[0], fill: .solid(.black), width: 4)
        #expect(solid.count == 1 && solid[0].count / 2 > Int(300 / 4))
    }

    @Test func anOpenStrokeTakesNoFill() {
        let open = [CGPoint(x: 0, y: 0), CGPoint(x: 300, y: 0), CGPoint(x: 300, y: 300)]
        #expect(!ShapeFill.isClosed(open))
        #expect(ShapeFill.lines(inside: open, fill: .solid(.black), width: 4).isEmpty)
        #expect(
            Restyle(page: 0, strokes: [Self.stroke(1, open)], kind: .fill(.solid(.grey)), unitsPerPixel: Self.units)
                == nil)
    }

    @Test func twoStrokesOfDifferentWidthsAreMixed() {
        let line = [CGPoint(x: 0, y: 0), CGPoint(x: 100, y: 0)]
        let summary = StyleSummary(
            strokes: [Self.stroke(0, line, thickness: 400), Self.stroke(1, line, thickness: 800)], skipped: 1)
        #expect(summary.width == .mixed && summary.colour == .one(.black))
        #expect(summary.strokes == 2 && summary.skipped == 1 && !summary.canFill)
        #expect(StyleSummary(strokes: [], skipped: 2).width == .none)
    }

    @Test func choosingASizeSendsOneChangeOfExactlyThoseStrokes() throws {
        let line = [CGPoint(x: 0, y: 0), CGPoint(x: 100, y: 0)]
        let strokes = [Self.stroke(4, line, thickness: 400), Self.stroke(9, line, thickness: 800)]
        let restyle = try #require(Restyle(page: 2, strokes: strokes, kind: .width(800), unitsPerPixel: Self.units))
        // Only the stroke whose width changes.
        let operation = try #require(TabletOperation(.restyleElements(restyle), note: "Note/A.note", baseHash: "h"))
        #expect(operation.helperOperations == [.restyleElements(page: 2, nums: [5], penColor: nil, thickness: 800)])
        let colour = try #require(Restyle(page: 2, strokes: strokes, kind: .colour(.grey), unitsPerPixel: Self.units))
        let both = try #require(TabletOperation(.restyleElements(colour), note: "Note/A.note", baseHash: "h"))
        #expect(both.helperOperations == [.restyleElements(page: 2, nums: [5, 10], penColor: .grey, thickness: nil)])
        let json = try JSONEncoder().encode(both.helperOperations[0])
        let read = try JSONSerialization.jsonObject(with: json) as? [String: Any]
        #expect(read?["op"] as? String == "restyleElements" && read?["penColor"] as? Int == 0xC9)
        #expect(read?["thickness"] == nil)
        // A width every stroke has already changes nothing.
        #expect(Restyle(page: 2, strokes: [strokes[1]], kind: .width(800), unitsPerPixel: Self.units) == nil)
    }

    @Test func aDashOrAFillIsOneSendAndOneUndoStep() throws {
        let box = Self.rectangle(CGRect(x: 100, y: 100, width: 400, height: 200))
        let strokes = [Self.stroke(3, box)]
        let dashed = try #require(
            Restyle(page: 0, strokes: strokes, kind: .line(.dashed), lengths: [3, 2], unitsPerPixel: Self.units))
        let line = try #require(TabletOperation(.restyleElements(dashed), note: "Note/A.note", baseHash: "h"))
        guard case .replaceElements(let deleted, let inserted) = line.change else {
            Issue.record("a pattern replaces the strokes")
            return
        }
        #expect(deleted == [4] && inserted.count > 1)
        #expect(Restyle(page: 0, strokes: strokes, kind: .line(.solid), unitsPerPixel: Self.units) == nil)
        // The pieces go in first, then the stroke goes, in the one send.
        #expect(line.helperOperations.count == 2)
        #expect(line.helperOperations.last == .deleteElements(page: 0, nums: [4]))
        #expect(NoteEdit.restyleElements(dashed).inverse == .restoreElements(page: 0))
        #expect(NoteEdit.restyleElements(dashed).undoneByBackup)

        let fill = try #require(
            Restyle(page: 0, strokes: strokes, kind: .fill(.solid(.grey)), unitsPerPixel: Self.units))
        #expect(fill.elements.isEmpty)
        let filled = try #require(TabletOperation(.restyleElements(fill), note: "Note/A.note", baseHash: "h"))
        #expect(filled.helperOperations.count == 1)
        #expect(NoteEdit.restyleElements(fill).inverse == .restoreElements(page: 0))

        var history = EditHistory()
        _ = history.record(.restyleElements(fill))
        #expect(history.undo() != nil && history.undo() == nil)
    }

    @Test func aPasteOrADeleteOfMoreThanOneCallHoldsIsSplit() {
        let strokes = (0..<130).map { index in
            HelperElement.stroke(
                points: [CGPoint(x: index, y: 0), CGPoint(x: index, y: 10)], penColor: .black, thickness: 400)
        }
        let paste = TabletOperation(note: "Note/A.note", baseHash: "h", page: 0, change: .insertElements(strokes))
        #expect(paste.helperOperations.count == 3)
        let delete = TabletOperation(
            note: "Note/A.note", baseHash: "h", page: 0, change: .deleteElements(Array(1...65)))
        #expect(
            delete.helperOperations == [
                .deleteElements(page: 0, nums: Array(1...64)), .deleteElements(page: 0, nums: [65]),
            ])
    }
}

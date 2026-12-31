import Foundation
import InkPagesKit
import Testing

/// Where a selection is now (#893): its elements' boxes on the copy the edits were made on, moved, resized
/// and deleted by every edit still on its way, in order, so a second edit of the same selection starts from
/// where the first one left it.
@Suite struct EditPlaceTests {
    static let ink = EditRect(left: 10, top: 20, right: 110, bottom: 220)
    static let text = EditRect(left: 300, top: 400, right: 700, bottom: 480)
    static let onB = EditTarget(page: "B", elements: [ink])

    static func move(_ target: EditTarget, _ dx: Double, _ dy: Double) -> WaitingEdit {
        WaitingEdit(target: target, effect: .mapped(PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: dx, ty: dy)))
    }

    static func moved(_ box: EditRect, _ dx: Int, _ dy: Int) -> EditRect {
        EditRect(left: box.left + dx, top: box.top + dy, right: box.right + dx, bottom: box.bottom + dy)
    }

    @Test func twoMovesOfOneElementAddUp() throws {
        let first = Self.move(Self.onB, 30, 40)
        #expect(Self.onB.placed(after: []) == [Self.ink])
        #expect(Self.onB.placed(after: [first]) == [Self.moved(Self.ink, 30, 40)])
        #expect(Self.onB.placed(after: [first, Self.move(Self.onB, -5, 7)]) == [Self.moved(Self.ink, 25, 47)])
    }

    @Test func aResizeAfterAMoveStartsFromTheMovedBox() throws {
        let first = Self.move(Self.onB, 30, 40)
        let now = try #require(Self.onB.placed(after: [first]).first ?? nil)
        // The resize is made on the selection where the move left it, as the page shows it.
        let resize = ElementTransform.resize(
            page: 0, elements: [MovedElement(record: 0, box: now)], to: CGRect(x: 100, y: 200, width: 200, height: 400))
        let second = WaitingEdit(target: Self.onB, effect: .mapped(resize.matrix))
        #expect(Self.onB.placed(after: [first, second]) == [EditRect(left: 100, top: 200, right: 300, bottom: 600)])
    }

    @Test func aDeleteAfterAMoveLeavesTheElementNowhere() throws {
        let first = Self.move(Self.onB, 30, 40)
        #expect(Self.onB.placed(after: [first, WaitingEdit(target: Self.onB, effect: .removed)]) == [nil])
    }

    @Test func onlyAnEditOfTheSameElementOnTheSamePageMovesIt() throws {
        let both = EditTarget(page: "B", elements: [Self.text, Self.ink])
        let otherPage = Self.move(EditTarget(page: "A", elements: [Self.ink]), 30, 40)
        let textOnly = Self.move(EditTarget(page: "B", elements: [Self.text]), 1, 2)
        let noEffect = WaitingEdit(target: both, effect: nil)
        #expect(both.placed(after: [otherPage, textOnly, noEffect]) == [Self.moved(Self.text, 1, 2), Self.ink])
    }

    /// Align and Distribute (#336): each element moves by its own shift, found by its box in the edit's target, and
    /// the inverse takes each one back.
    @Test func eachElementMovesByItsOwnShift() throws {
        let both = EditTarget(page: "B", elements: [Self.text, Self.ink])
        let aligned = ElementEffect.shifted([ElementShift(dx: -290, dy: 0), ElementShift(dx: 0, dy: 5)])
        let inkFirst = EditTarget(page: "B", elements: [Self.ink, Self.text])
        #expect(
            inkFirst.placed(after: [WaitingEdit(target: both, effect: aligned)])
                == [Self.moved(Self.ink, 0, 5), Self.moved(Self.text, -290, 0)])
        let back = try #require(aligned.inverse)
        let movedTarget = EditTarget(page: "B", elements: [Self.moved(Self.text, -290, 0), Self.moved(Self.ink, 0, 5)])
        #expect(movedTarget.placed(after: [WaitingEdit(target: movedTarget, effect: back)]) == both.elements)
        #expect(UndoChoice.of(.applied, effect: aligned) == .reverse(back))
    }

    @Test func anEffectIsReadAsTheExtensionWritesIt() throws {
        let decode = { (json: String) in try JSONDecoder().decode(ElementEffect.self, from: Data(json.utf8)) }
        #expect(try decode("\"removed\"") == .removed)
        #expect(try decode("[1,0,0,1,30,40]") == .mapped(PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: 30, ty: 40)))
        #expect(try decode("[[3,-4],[0,2]]") == .shifted([ElementShift(dx: 3, dy: -4), ElementShift(dx: 0, dy: 2)]))
        #expect(throws: DecodingError.self) { try decode("[]") }
        #expect(throws: DecodingError.self) { try decode("[[3,-4,1]]") }
        #expect(throws: DecodingError.self) { try decode("[1,0,0,1,30]") }
        #expect(throws: DecodingError.self) { try decode("\"moved\"") }
        let edit = try JSONDecoder().decode(
            WaitingEdit.self, from: Data(#"{"target":{"page":"B","elements":[]},"effect":null}"#.utf8))
        #expect(edit == WaitingEdit(target: EditTarget(page: "B", elements: []), effect: nil))
    }
}

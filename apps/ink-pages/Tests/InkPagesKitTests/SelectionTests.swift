import Foundation
import InkPagesKit
import Testing

/// What a selection marquee touches (#1010), by `HitTest.touched`, and how `PageSelection.take` keeps it.
@Suite struct SelectionTests {
    /// A picture, a straight stroke across and a stroke that bends around a corner of its box.
    static let picture = Selectable(
        id: 1, bounds: CGRect(x: 100, y: 100, width: 100, height: 100), points: [], isArea: true, isPicture: true)
    static let across = Selectable(
        id: 2, bounds: CGRect(x: 300, y: 148, width: 400, height: 4),
        points: [CGPoint(x: 300, y: 150), CGPoint(x: 700, y: 150)], isArea: false)
    static let corner = Selectable(
        id: 3, bounds: CGRect(x: 100, y: 400, width: 200, height: 200),
        points: [CGPoint(x: 100, y: 400), CGPoint(x: 300, y: 400), CGPoint(x: 300, y: 600)], isArea: false)
    static let items = [picture, across, corner]

    @Test func anAreaIsTouchedWhenItsFrameMeetsTheRectangle() {
        #expect(HitTest.touched(CGRect(x: 180, y: 180, width: 10, height: 10), in: Self.items) == [1])
        #expect(HitTest.touched(CGRect(x: 0, y: 0, width: 50, height: 50), in: Self.items) == [])
    }

    @Test func aStrokeIsTouchedWhenItsPathCrossesTheRectangleWithNoPointInside() {
        #expect(HitTest.touched(CGRect(x: 480, y: 100, width: 20, height: 100), in: Self.items) == [2])
    }

    @Test func aStrokeWhoseBoxButNotItsInkMeetsTheRectangleIsNotTouched() {
        #expect(HitTest.touched(CGRect(x: 120, y: 500, width: 50, height: 50), in: Self.items) == [])
    }

    @Test func aRectangleDrawnUpAndLeftTouchesTheSame() {
        let forward = CGRect(x: 150, y: 120, width: 400, height: 300)
        let backward = CGRect(x: 550, y: 420, width: -400, height: -300)
        #expect(HitTest.touched(forward, in: Self.items) == [1, 2, 3])
        #expect(HitTest.touched(backward, in: Self.items) == HitTest.touched(forward, in: Self.items))
    }

    @Test func takeReplacesAndWithShiftAddsOnTheSamePageOnly() {
        var selection = PageSelection()
        selection.take([3], page: 0, adding: false)
        selection.take([1, 2], page: 0, adding: true)
        #expect(selection.ids == [1, 2, 3] && selection.page == 0)
        selection.take([1], page: 1, adding: true)
        #expect(selection.ids == [1] && selection.page == 1)
        selection.take([], page: 1, adding: false)
        #expect(selection.isEmpty && selection.page == nil)
    }
}

import Foundation
import InkPagesKit
import Testing

/// A picture placed on the page and sized in place (#511): it starts at the default width around
/// its centre inside the page, a handle keeps its aspect, a drag past the page's edge stops there,
/// and the width never goes under the narrowest share.
@Suite struct PictureDraftTests {
    static let page = CGSize(width: 1920, height: 2560)
    static let pixels = CGSize(width: 800, height: 400)

    static func draft(_ centre: CGPoint = CGPoint(x: 960, y: 1280), pixels: CGSize = pixels) -> PictureDraft {
        PictureDraft.at(centre, page: 1, pixels: pixels, pageSize: page)
    }

    static func aspect(_ box: EditRect) -> Double {
        Double(box.right - box.left) / Double(box.bottom - box.top)
    }

    @Test func itStartsAtTheDefaultWidthAroundItsCentre() {
        let draft = Self.draft()
        #expect(draft.page == 1)
        #expect(draft.box == EditRect(left: 560, top: 1080, right: 1360, bottom: 1480))
        #expect(
            draft.box == PicturePlacement.box(pixels: Self.pixels, centredOn: CGPoint(x: 960, y: 1280), page: Self.page)
        )
    }

    @Test func aPictureLargerThanThePageStartsInsideIt() {
        let draft = Self.draft(CGPoint(x: 1900, y: 2550), pixels: CGSize(width: 4000, height: 6000))
        #expect(draft.box.left >= 0 && draft.box.top >= 0)
        #expect(draft.box.right <= 1920 && draft.box.bottom <= 2560)
        #expect(draft.widthShare(pageSize: Self.page) <= PicturePlacement.widestShare + 0.001)
    }

    @Test func aCornerDragKeepsTheAspectAndTheOppositeCorner() {
        let draft = Self.draft().resized(.bottomRight, to: CGPoint(x: 1560, y: 1500), pageSize: Self.page)
        #expect(draft.box.left == 560 && draft.box.top == 1080)
        #expect(draft.box.right == 1560 && draft.box.bottom == 1580)
        #expect(Self.aspect(draft.box) == 2)
        let shrunk = Self.draft().resized(.topLeft, to: CGPoint(x: 960, y: 1280), pageSize: Self.page)
        #expect(shrunk.box == EditRect(left: 960, top: 1280, right: 1360, bottom: 1480))
        #expect(Self.aspect(shrunk.box) == 2)
    }

    @Test func aSideDragKeepsTheAspectAndTheOtherAxisCentred() {
        let draft = Self.draft().resized(.right, to: CGPoint(x: 1760, y: 1280), pageSize: Self.page)
        #expect(draft.box.left == 560 && draft.box.right == 1760)
        #expect(draft.box.top == 980 && draft.box.bottom == 1580)
    }

    @Test func aDragPastThePageEdgeStopsThere() {
        let draft = Self.draft().resized(.bottomRight, to: CGPoint(x: 5000, y: 5000), pageSize: Self.page)
        #expect(draft.box.right == 1920 && draft.box.left == 560)
        #expect(Self.aspect(draft.box) == 2)
        let up = Self.draft().resized(.topLeft, to: CGPoint(x: -3000, y: -3000), pageSize: Self.page)
        #expect(up.box.left == 0 && up.box.right == 1360 && up.box.top >= 0)
    }

    @Test func theWidthNeverGoesUnderTheNarrowestShare() {
        let draft = Self.draft().resized(.bottomRight, to: CGPoint(x: 560, y: 1080), pageSize: Self.page)
        let narrowest = Int((Self.page.width * PicturePlacement.narrowestShare).rounded())
        #expect(draft.box.right - draft.box.left == narrowest)
        #expect(draft.box.left == 560 && draft.box.top == 1080)
        #expect(abs(draft.widthShare(pageSize: Self.page) - PicturePlacement.narrowestShare) < 0.001)
    }

    @Test func aMoveKeepsTheSizeAndStopsAtThePageEdge() {
        let moved = Self.draft().moved(dx: -100, dy: 50, pageSize: Self.page)
        #expect(moved.box == EditRect(left: 460, top: 1130, right: 1260, bottom: 1530))
        let far = Self.draft().moved(dx: 5000, dy: -5000, pageSize: Self.page)
        #expect(far.box == EditRect(left: 1120, top: 0, right: 1920, bottom: 400))
    }

    @Test func anArrowNudgeMovesTheHandleByItsStep() {
        let draft = Self.draft().nudged(.right, dx: 10, dy: 0, pageSize: Self.page)
        #expect(draft.box.right - draft.box.left == 810)
        #expect(draft.contains(CGPoint(x: 1365, y: 1280)) && !draft.contains(CGPoint(x: 100, y: 100)))
    }

    /// Its page moved or was removed (#895): the box is the same, and fits a smaller page whole.
    @Test func itGoesToAnotherPageInsideIt() {
        let same = Self.draft().following(to: 0, pageSize: Self.page)
        #expect(same.page == 0 && same.box == Self.draft().box)
        let small = CGSize(width: 400, height: 600)
        let fitted = Self.draft().following(to: 0, pageSize: small)
        #expect(fitted.box.left >= 0 && fitted.box.right <= 400 && fitted.box.top >= 0 && fitted.box.bottom <= 600)
        #expect(abs(Self.aspect(fitted.box) - Self.aspect(Self.draft().box)) < 0.05)
    }
}

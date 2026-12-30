import Foundation
import InkPagesKit
import Testing

/// Where an inserted element lands (#264, #881): one rule for a pick, a drop and a paste. The page that fills more
/// of the view takes it, in the middle of what is seen of that page, and the element stays in the page's safe area.
@Suite struct InsertPlaceTests {
    static let manta = (width: 1920, height: 2560)

    @Test func theSafeAreaKeepsClearOfThePageBarAndBothToolbarBands() {
        let area = PageSafeArea.of(width: Self.manta.width, height: Self.manta.height)
        #expect(area == EditRect(left: 128, top: 0, right: 1792, bottom: 2444))
        // A page narrower than both bands keeps its middle.
        #expect(PageSafeArea.of(width: 200, height: 100).left == 100)
    }

    @Test func thePageThatFillsMoreOfTheViewTakesItInTheMiddleOfWhatIsSeen() {
        let pages = [
            SeenPage(page: 0, seen: EditRect(left: 0, top: 1800, right: 1920, bottom: 2560), area: 30_000),
            SeenPage(page: 1, seen: EditRect(left: 0, top: 0, right: 1920, bottom: 1400), area: 55_000),
        ]
        let place = InsertPlace.inView(pages)
        #expect(place == InsertPlace.Point(page: 1, x: 960, y: 700))
        // On a tie, the first page in the note.
        let tie = [pages[1], SeenPage(page: 2, seen: EditRect(left: 0, top: 0, right: 100, bottom: 100), area: 55_000)]
        #expect(InsertPlace.inView(tie)?.page == 1)
        #expect(InsertPlace.inView([]) == nil)
        #expect(InsertPlace.inView([SeenPage(page: 0, seen: pages[0].seen, area: 0)]) == nil)
    }

    @Test func aPictureIsCentredOnItsPointAndKeptInsideTheSafeArea() throws {
        let page = Self.manta
        let middle = try #require(
            InsertPlace.picture(width: 400, height: 300, at: InsertPlace.Point(page: 0, x: 960, y: 1280), page: page))
        #expect(middle == EditRect(left: 760, top: 1130, right: 1160, bottom: 1430))
        // A drop near the corner keeps the whole picture past the toolbar band and above the page bar.
        let corner = try #require(
            InsertPlace.picture(width: 400, height: 300, at: InsertPlace.Point(page: 0, x: 5, y: 2555), page: page))
        #expect(corner == EditRect(left: 128, top: 2144, right: 528, bottom: 2444))
    }

    @Test func aLargePictureIsMadeSmallerToHalfThePageAndKeepsItsAspect() throws {
        let page = Self.manta
        let at = InsertPlace.Point(page: 0, x: 960, y: 1280)
        let wide = try #require(InsertPlace.picture(width: 4000, height: 3000, at: at, page: page))
        #expect(wide.right - wide.left == 960)
        #expect(wide.bottom - wide.top == 720)
        // A tall one stops at the safe area's height.
        let tall = try #require(InsertPlace.picture(width: 100, height: 10_000, at: at, page: page))
        #expect(tall.bottom - tall.top == 2444)
        #expect(tall.right - tall.left == 24)
        // `widest` makes it smaller still, for the size limit of an edit.
        let limited = try #require(InsertPlace.picture(width: 4000, height: 3000, at: at, page: page, widest: 400))
        #expect(limited == EditRect(left: 760, top: 1130, right: 1160, bottom: 1430))
        #expect(InsertPlace.picture(width: 0, height: 10, at: at, page: page) == nil)
    }

    /// A paste of Ink Pages' own clipping (#327) moves every element by one offset, so the layout stays, keeps the
    /// whole of it in the safe area, and is never made smaller.
    @Test func aClippingKeepsItsLayoutAndLandsInsideTheSafeArea() throws {
        let page = Self.manta
        let ink = InsertedElement.stroke(points: [[100, 100], [300, 140]], penColor: 0, thickness: 400)
        let picture = InsertedElement(
            picture: EditRect(left: 200, top: 200, right: 400, bottom: 300), png: "iVBORw0KGgo=")
        let middle = try #require(
            InsertPlace.clipping([ink, picture], at: InsertPlace.Point(page: 0, x: 960, y: 1280), page: page))
        #expect(
            middle == [
                .stroke(points: [[810, 1180], [1010, 1220]], penColor: 0, thickness: 400),
                InsertedElement(
                    picture: EditRect(left: 910, top: 1280, right: 1110, bottom: 1380), png: "iVBORw0KGgo="),
            ])
        // A drop in the corner keeps the whole clipping past the toolbar band and above the page bar.
        let corner = try #require(
            InsertPlace.clipping([ink, picture], at: InsertPlace.Point(page: 0, x: 0, y: 2560), page: page))
        #expect(corner.first?.box == EditRect(left: 128, top: 2244, right: 328, bottom: 2284))
        #expect(corner.last?.box == EditRect(left: 228, top: 2344, right: 428, bottom: 2444))
        // One wider than the safe area, or none, lands nowhere.
        let wide = InsertedElement.stroke(points: [[0, 10], [1700, 10]], penColor: 0, thickness: 400)
        #expect(InsertPlace.clipping([wide], at: InsertPlace.Point(page: 0, x: 960, y: 1280), page: page) == nil)
        #expect(InsertPlace.clipping([], at: InsertPlace.Point(page: 0, x: 960, y: 1280), page: page) == nil)
    }
}

import CoreGraphics
import InkPagesKit
import Testing

/// The least scroll that shows crop mode's image and bar (#651).
@Suite struct ScrollRevealTests {
    let visible = CGRect(x: 100, y: 200, width: 400, height: 300)

    @Test func aTargetBelowTheViewScrollsDownUntilItsBottomShows() {
        let target = CGRect(x: 150, y: 450, width: 100, height: 120)
        #expect(ScrollReveal.origin(showing: target, in: visible) == CGPoint(x: 100, y: 270))
    }

    @Test func aTargetAboveTheViewScrollsUpToItsTop() {
        let target = CGRect(x: 150, y: 120, width: 100, height: 50)
        #expect(ScrollReveal.origin(showing: target, in: visible) == CGPoint(x: 100, y: 120))
    }

    @Test func aTargetInViewMovesNothing() {
        let target = CGRect(x: 150, y: 250, width: 100, height: 100)
        #expect(ScrollReveal.origin(showing: target, in: visible) == visible.origin)
    }

    @Test func aTargetTallerThanTheViewShowsItsTop() {
        let target = CGRect(x: 150, y: 300, width: 100, height: 500)
        #expect(ScrollReveal.origin(showing: target, in: visible) == CGPoint(x: 100, y: 300))
    }

    @Test func aTargetPastTheRightEdgeScrollsRightAlone() {
        let target = CGRect(x: 450, y: 250, width: 200, height: 100)
        #expect(ScrollReveal.origin(showing: target, in: visible) == CGPoint(x: 250, y: 200))
    }

    @Test func onAViewShorterThanTheTargetItsFirstPartShows() {
        let target = CGRect(x: 150, y: 300, width: 100, height: 500)
        let bar = CGRect(x: 150, y: 770, width: 100, height: 30)
        #expect(ScrollReveal.origin(showing: target, first: bar, in: visible) == CGPoint(x: 100, y: 500))
    }
}

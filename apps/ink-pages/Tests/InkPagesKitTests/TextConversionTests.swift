import Foundation
import InkPagesKit
import Testing

/// Convert to Text (#342): the font size the handwriting gives, and where the text box goes.
@Suite struct TextConversionTests {
    static let sizes = [36, 40, 44, 48, 52, 68, 72, 86]
    static let page = CGSize(width: 1404, height: 1872)

    @Test func theFontSizeIsTheOfferedOneNearestTheMiddleWordHeight() {
        #expect(TextConversion.fontSize(wordHeights: [50, 66, 70], offered: Self.sizes, fallback: 72) == 68)
        #expect(TextConversion.fontSize(wordHeights: [200], offered: Self.sizes, fallback: 72) == 86)
        #expect(TextConversion.fontSize(wordHeights: [10, 12], offered: Self.sizes, fallback: 72) == 36)
        // Two as near: the smaller.
        #expect(TextConversion.fontSize(wordHeights: [60], offered: Self.sizes, fallback: 72) == 52)
        #expect(TextConversion.fontSize(wordHeights: [], offered: Self.sizes, fallback: 72) == 72)
        #expect(TextConversion.fontSize(wordHeights: [0], offered: Self.sizes, fallback: 72) == 72)
        #expect(TextConversion.fontSize(wordHeights: [40], offered: [], fallback: 72) == 72)
    }

    @Test func aReplacingBoxTakesTheSelectionsTopLeftAndWidth() {
        let selection = EditRect(left: 100, top: 200, right: 700, bottom: 320)
        let box = TextConversion.box(for: selection, keepingInk: false, lines: 2, fontSize: 40, page: Self.page)
        #expect(box == EditRect(left: 100, top: 200, right: 700, bottom: 320))
    }

    @Test func aBoxBesideKeptInkGoesUnderIt() {
        let selection = EditRect(left: 100, top: 200, right: 700, bottom: 320)
        let box = TextConversion.box(for: selection, keepingInk: true, lines: 1, fontSize: 40, page: Self.page)
        #expect(box == EditRect(left: 100, top: 336, right: 700, bottom: 396))
    }

    @Test func aNarrowSelectionGivesABoxOfAtLeastThreeFontSizes() {
        let selection = EditRect(left: 1300, top: 1800, right: 1340, bottom: 1860)
        let box = TextConversion.box(for: selection, keepingInk: false, lines: 1, fontSize: 40, page: Self.page)
        // 120 wide, kept inside the page: moved left and up.
        #expect(box == EditRect(left: 1284, top: 1800, right: 1404, bottom: 1860))
        let below = TextConversion.box(for: selection, keepingInk: true, lines: 1, fontSize: 40, page: Self.page)
        #expect(below.bottom == 1872)
    }

    @Test func aBoxIsAtLeastAsWideAsItsWidestWord() {
        let selection = EditRect(left: 100, top: 200, right: 200, bottom: 260)
        #expect(TextConversion.width(of: selection, fontSize: 40, unbroken: 333, page: Self.page) == 333)
        #expect(TextConversion.width(of: selection, fontSize: 40, unbroken: 5000, page: Self.page) == 1404)
    }
}

// Convert to Text (#342): the typed text box that takes a handwritten selection's place, from the words the
// tablet recognized inside it. Pure: the lines a text takes are the writer's to count (`PageDrawing.lineCount`).
import PortableFoundation

public enum TextConversion {
    /// The least width of the box, in font sizes, so a selection of one short word still holds a word a line.
    public static let leastWidth = 3.0
    /// The space between the kept ink and a text box put under it, in page pixels.
    public static let gap = 16

    /// The font size of the box: the size of `offered`, the Note app's own list, nearest the middle height of the
    /// recognized words' boxes, in page pixels, the smaller of two as near; `fallback` when no word was recognized
    /// or `offered` is empty.
    /// shortcut: a handwritten word's box is taken as one font size tall, ascenders and descenders in it; measure
    /// it against the tablet's own conversion once a device round converts a fixture.
    public static func fontSize(wordHeights: [Int], offered: [Int], fallback: Int) -> Int {
        let heights = wordHeights.filter { $0 > 0 }.sorted()
        guard !heights.isEmpty, !offered.isEmpty else { return fallback }
        let middle = heights[heights.count / 2]
        return offered.sorted().min { abs($0 - middle) < abs($1 - middle) } ?? fallback
    }

    /// How wide the box is: the selection's width, at least `leastWidth` font sizes and `unbroken`, the width that
    /// breaks no word, at most the page's.
    public static func width(of selection: EditRect, fontSize: Int, unbroken: Int = 0, page: CGSize) -> Double {
        let wide = Double(selection.right - selection.left)
        return min(max(wide, leastWidth * Double(fontSize), Double(unbroken)), page.width)
    }

    /// The box of `lines` lines at `fontSize` for the selection `selection`, as wide as `width` gives, in page pixels:
    /// at its top-left when the ink is replaced, `gap` under it when the ink is kept, so the two do not lie one over the other; kept
    /// inside a page of `page` pixels and moved up only when it would pass the bottom (`TextBoxPlacement`).
    public static func box(
        for selection: EditRect, keepingInk: Bool, lines: Int, fontSize: Int, unbroken: Int = 0, page: CGSize
    ) -> EditRect {
        let top = keepingInk ? selection.bottom + gap : selection.top
        let wide = width(of: selection, fontSize: fontSize, unbroken: unbroken, page: page)
        return TextBoxPlacement.box(
            topLeft: CGPoint(x: Double(selection.left), y: Double(top)), width: wide, lines: lines,
            fontSize: fontSize, page: page)
    }
}

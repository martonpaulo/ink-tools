// The grid and the rulers of a page (#336). The grid's step is the one the page's template names
// (`style_5mm_grid_a5x2` is 5 mm, `style_8mm_ruled_line_a5x2` 8 mm), else the registry's default
// (`notefile.page-grid`), which the app layer passes in; no step is written here. The rulers count
// millimeters at the page's own dots per inch, the unit of its recognition boxes
// (`docs/supernote.md` › Note file format).
import PortableFoundation

/// A page's grid and the size of its millimeter, in page pixels.
public struct PageGrid: Sendable, Equatable, Encodable {
    /// The grid's step in millimeters.
    public let millimeters: Int
    /// Whether the step is the one the page's template names, rather than the registry's default.
    public let fromTemplate: Bool
    /// Page pixels in one millimeter: the page's dots per inch over 25.4.
    public let pixelsPerMillimeter: Double
    /// The grid's step in page pixels.
    public let step: Double

    static let millimetersPerInch = 25.4

    /// The grid of a page of template `style` (nil when the page names none), at `dotsPerInch`, with
    /// `defaultMillimeters` for a template that names no step.
    public init(style: String?, defaultMillimeters: Int, dotsPerInch: Int) {
        let named = style.flatMap(Self.millimeters(ofStyle:))
        millimeters = named ?? defaultMillimeters
        fromTemplate = named != nil
        pixelsPerMillimeter = Double(dotsPerInch) / Self.millimetersPerInch
        step = Double(millimeters) * pixelsPerMillimeter
    }

    /// The step a system template's name gives: the whole millimeters right after `style_`, followed by
    /// `mm_` or ending in `mm`. Nil for a blank, custom (`user_`) or any other template that names none.
    public static func millimeters(ofStyle style: String) -> Int? {
        guard style.hasPrefix("style_") else { return nil }
        let rest = style.dropFirst("style_".count)
        let digits = rest.prefix { $0.isASCII && $0.isNumber }
        let after = rest.dropFirst(digits.count)
        guard !digits.isEmpty, after == "mm" || after.hasPrefix("mm_"), let value = Int(digits), value > 0 else {
            return nil
        }
        return value
    }
}

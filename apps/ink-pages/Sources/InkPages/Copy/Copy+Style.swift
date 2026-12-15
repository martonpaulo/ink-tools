import Foundation
import InkPagesKit

/// The Style inspector's words (#510): a selection's stroke and fill, as Keynote's Format › Style.
nonisolated extension Copy {
    static let showStyle = String(localized: "Show Style", comment: "View menu item that shows the Style inspector")
    static let hideStyle = String(localized: "Hide Style", comment: "View menu item that hides the Style inspector")
    static let style = String(localized: "Style", comment: "The Style inspector's title")
    static let styleSelection = String(localized: "Selection", comment: "Style inspector section")
    static let styleStroke = String(localized: "Stroke", comment: "Style inspector section")
    static let styleFill = String(localized: "Fill", comment: "Style inspector section")
    static let styleColour = String(localized: "Colour", comment: "Style inspector control")
    static let styleWidth = String(localized: "Width", comment: "Style inspector control")
    static let styleLine = String(localized: "Line", comment: "Style inspector control")
    static let styleFillKind = String(localized: "Fill type", comment: "Style inspector control")
    static let styleDirection = String(localized: "Direction", comment: "Style inspector control of a hatch")
    static let styleDensity = String(localized: "Density", comment: "Style inspector control of a hatch")
    static let styleAddFill = String(localized: "Add Fill", comment: "Style inspector button")
    static let styleMixed = String(localized: "Mixed", comment: "A Style inspector value the selection does not share")
    static let styleApplyLine = String(localized: "Apply Pattern", comment: "The Line control's menu")
    static let styleLineHelp = String(
        localized: "Cuts the selected strokes into the pattern's pieces. Undo makes them one solid stroke again.")
    static let styleNoValue = String(localized: "None", comment: "A Style inspector value with no stroke selected")
    static let styleFillColour = String(localized: "Fill Colour", comment: "Style inspector control")
    static let styleNothing = String(localized: "Select strokes on the page to change their style.")
    static let styleNoClosed = String(localized: "A fill goes inside a closed shape: select one whose ends meet.")
    static let styleWarnTitle = String(localized: "Change the strokes in place?")
    static let styleWarnMessage = String(
        localized:
            "The tablet changes a stroke's colour or width in place, which clears the tablet's own undo history for this note. Undo in Ink Pages still puts the strokes back."
    )
    static func styleWarnConfirm(_ kind: Restyle.Kind) -> String {
        if case .width = kind { String(localized: "Change Width") } else { String(localized: "Change Colour") }
    }
    static let styleDensityHelp = String(localized: "The share of the shape the hatch lines cover.")
    static func styleSummary(strokes: Int, skipped: Int) -> String {
        let ink =
            strokes == 1
            ? String(localized: "1 stroke")
            : String(localized: "\(strokes) strokes", comment: "Style inspector selection")
        let other =
            skipped == 1
            ? String(localized: "1 text box or picture, left as it is")
            : String(localized: "\(skipped) text boxes or pictures, left as they are")
        switch (strokes, skipped) {
        case (0, 0): return String(localized: "Nothing selected")
        case (_, 0): return ink
        case (0, _): return other
        default: return String(localized: "\(ink); \(other)", comment: "Style inspector selection: strokes; others")
        }
    }
    static func styleWidthValue(_ thickness: Int, unitsPerPixel: Int) -> String {
        let pixels = Double(thickness) / Double(unitsPerPixel)
        return String(
            localized: "\(pixels.formatted(.number.precision(.fractionLength(0...1)))) px",
            comment: "A pen width in page pixels")
    }
    static func styleDensityValue(_ density: Int) -> String {
        (Double(density) / 100).formatted(.percent)
    }
    static func tone(_ tone: PenTone) -> String {
        switch tone {
        case .black: String(localized: "Black", comment: "Pen tone")
        case .darkGrey: String(localized: "Dark Grey", comment: "Pen tone")
        case .grey: String(localized: "Light Grey", comment: "Pen tone")
        case .white: String(localized: "White", comment: "Pen tone")
        }
    }
    static func linePattern(_ pattern: LinePattern) -> String {
        switch pattern {
        case .solid: String(localized: "Solid", comment: "Line pattern or fill type")
        case .dashed: String(localized: "Dashed")
        case .longDashes: String(localized: "Long Dashes")
        case .dotted: String(localized: "Dotted")
        case .dashDot: String(localized: "Dash Dot")
        }
    }
    static func fillKind(_ kind: FillKind) -> String {
        switch kind {
        case .solid: String(localized: "Solid", comment: "Line pattern or fill type")
        case .hatch: String(localized: "Hatch", comment: "Fill type")
        }
    }
    static func hatchDirection(_ direction: HatchDirection) -> String {
        switch direction {
        case .forward: String(localized: "Forward (/)", comment: "Hatch direction")
        case .backward: String(localized: "Backward (\\)", comment: "Hatch direction")
        }
    }
}

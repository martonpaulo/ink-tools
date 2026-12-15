import Foundation
import InkPagesKit

extension Copy {
    static let formatMenu = String(localized: "Format")

    static func headingLevel(_ level: Int) -> String {
        String(localized: "Heading \(level)")
    }

    static let headingHoldsPicture = String(
        localized: "The tablet makes a Heading only of strokes, shapes and text. Leave images out of the selection.")

    static func headingTooLarge(_ limit: Int) -> String {
        String(localized: "A Heading takes up to \(limit) strokes, shapes and text boxes. Select fewer.")
    }

    static let headingOnItsWay = String(localized: "Wait until the Heading reaches the tablet, then try again.")
}

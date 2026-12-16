import Foundation
import InkPagesKit

/// The Insert menu's words and a shape's.
nonisolated extension Copy {
    // MARK: Insert (#264)

    /// The File, Edit and View menus' names, as Help › Keyboard Shortcuts groups them (#521).
    static let fileMenu = String(localized: "File", comment: "A group of Keyboard Shortcuts: the File menu")
    static let editMenu = String(localized: "Edit", comment: "A group of Keyboard Shortcuts: the Edit menu")
    static let viewMenu = String(localized: "View", comment: "A group of Keyboard Shortcuts: the View menu")
    static let insertMenu = String(localized: "Insert")
    static let insertPictureEllipsis = String(localized: "Image…")
    static let insertScreenshot = String(localized: "Screenshot")
    static let insertTextBox = String(localized: "Text Box", comment: "Insert menu item: the Text tool and a box")
    /// Insert › Date and Time: today's date and the time as a text box (#354).
    static let insertDateAndTime = String(
        localized: "Date and Time", comment: "Insert menu item: the date and time as a text box")
    /// Edit › Edit Text Box, opening the box in place (#264, #509).
    static let editTextBox = String(
        localized: "Edit Text Box", comment: "Edit menu item, undo name and accessibility action")
    static let editTextBoxHelp = String(
        localized: "Select one text box to edit its text.", comment: "Why Edit Text Box is off")
    static let textBoxNeedsText = String(
        localized: "A text box needs text. To remove it, press Escape, select the text box and choose Edit › Delete.",
        comment: "Why Done is off for an opened text box with no text")
    static let newTextBoxNeedsText = String(
        localized: "Type text to send the text box. Escape removes it.",
        comment: "Why Done is off for a new text box with no text")
    static let endTextTool = String(localized: "End Text Tool")
    static let textBoxNotSent = String(
        localized: "The text box was not sent: the note cannot take an edit now. Press Escape to drop it.")
    /// Typed or pasted text whose boxes need more than one page (#896).
    static let textLongerThanPage = String(
        localized: "This text does not fit on one page. Split it into shorter parts and insert each one.")
    /// The Text tool and the box typed in place (#509).
    static let textTool = String(localized: "Text", comment: "Toolbar: the Text tool")
    static let textToolHint = String(
        localized: "Click on the page where the text goes, or drag to set its width. Escape ends the Text tool.")
    static let textBoxDraft = String(localized: "Text box", comment: "Accessibility label of a text box being typed")
    static let textBoxSize = String(localized: "Font size", comment: "The size control of a text box being typed")
    static let textBoxDoneHelp = String(
        localized: "Send the text box to the tablet. Command-Return or a click outside the box does the same.")
    static func fontSizeValue(_ size: Int) -> String {
        String(localized: "\(size) px", comment: "A text box font size in page pixels")
    }
    /// A picture placed on the page and sized in place before it is sent (#511).
    static let pictureWidth = String(
        localized: "Image width", comment: "Accessibility label of the width in a placed image's bar")
    static let insertPictureHelp = String(
        localized: "Send the image to the tablet at this size. Return or a click outside it does the same.")
    static let pictureNotSent = String(
        localized: "The image was not sent: the note cannot take an edit now. Press Escape to drop it.")
    static let placedPictureHint = String(
        localized:
            "Drag the image to move it, or a handle to size it. It keeps its shape and is shown in the tablet's grays."
    )
    static let placedPicture = String(
        localized: "Placed image", comment: "Accessibility label of an image placed on the page")
    static let placedPictureKeys = String(
        localized:
            "Use a size handle to resize the image. It keeps its shape and is shown in the tablet's grays. Press Return to insert it or Escape to cancel."
    )

    /// A placed picture's resize handle, for VoiceOver and the keyboard (#511).
    static func pictureHandle(_ handle: ResizeHandle) -> String {
        switch handle {
        case .topLeft: String(localized: "Top left size handle")
        case .top: String(localized: "Top size handle")
        case .topRight: String(localized: "Top right size handle")
        case .right: String(localized: "Right size handle")
        case .bottomRight: String(localized: "Bottom right size handle")
        case .bottom: String(localized: "Bottom size handle")
        case .bottomLeft: String(localized: "Bottom left size handle")
        case .left: String(localized: "Left size handle")
        }
    }

    // MARK: Insert › Shape (#350)

    /// A shape's name in Insert › Shape, as Pages and Keynote name theirs.
    static func shapeName(_ kind: ShapeKind) -> String {
        switch kind {
        case .line: String(localized: "Line")
        case .arrow: String(localized: "Arrow")
        case .rectangle: String(localized: "Rectangle")
        case .roundedRectangle: String(localized: "Rounded Rectangle")
        case .ellipse: String(localized: "Ellipse")
        case .triangle: String(localized: "Triangle")
        case .diamond: String(localized: "Diamond")
        }
    }

    static let insertShape = String(localized: "Shape")
    /// The toolbar's Markup items and their help (#460).
    static let insertShapeTool = String(localized: "Insert Shape")

    /// The bar over the pages while a shape waits for its drag.
    static func shapeHint(_ kind: ShapeKind) -> String {
        switch kind {
        case .line:
            String(
                localized: "Drag on the page to draw a line; hold Shift for 45° steps. Return puts one in the middle.")
        case .arrow:
            String(
                localized: "Drag on the page to draw an arrow; hold Shift for 45° steps. Return puts one in the middle."
            )
        case .rectangle:
            String(
                localized:
                    "Drag on the page to draw a rectangle; hold Shift for a square. Return puts one in the middle.")
        case .roundedRectangle:
            String(
                localized:
                    "Drag on the page to draw a rounded rectangle; hold Shift for a square. Return puts one in the middle."
            )
        case .ellipse:
            String(
                localized:
                    "Drag on the page to draw an ellipse; hold Shift for a circle. Return puts one in the middle.")
        case .triangle:
            String(
                localized:
                    "Drag on the page to draw a triangle; hold Shift to keep its box square. Return puts one in the middle."
            )
        case .diamond:
            String(
                localized:
                    "Drag on the page to draw a diamond; hold Shift to keep its box square. Return puts one in the middle."
            )
        }
    }

    /// Why an image was not read, converted or kept (#896); each says what to do.
    static func imageFailed(_ failure: PictureImport.Failure) -> String {
        switch failure {
        case .unreadable(let name):
            String(localized: "“\(name)” could not be read. Use a PNG, JPEG or PDF file.")
        case .notConverted:
            String(localized: "The image is too large for this Mac to convert. Use a smaller image.")
        case .notWritten:
            String(
                localized:
                    "The image could not be saved on this Mac. Check that the disk has free space, then try again.")
        case .noPicture, .pageUnreadable: refusal(.imageNotRead)
        }
    }

    static func cannotInsert(_ reason: String) -> String {
        // «image», never «picture», in visible words (#529).
        String(localized: "The image could not be inserted: \(reason)")
    }

    static func percentOfPage(_ share: Double) -> String {
        String(localized: "\(share.formatted(.percent.precision(.fractionLength(0)))) of the page's width")
    }
}

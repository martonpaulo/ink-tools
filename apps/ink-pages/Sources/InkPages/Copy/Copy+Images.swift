import Foundation
import InkPagesKit

/// The words of an image's edits.
nonisolated extension Copy {
    // MARK: Crop, trim and invert an image (#355)

    /// An image edit's name in Tools, in VoiceOver's actions and in Undo.
    static func name(of change: PictureChange) -> String {
        switch change {
        case .crop: cropImage
        case .trimMargins: String(localized: "Trim Image Margins")
        case .invert: String(localized: "Invert Image")
        case .removeBackground: String(localized: "Remove Image Background")
        case .straighten: String(localized: "Straighten Image")
        case .replace: String(localized: "Replace Image")
        }
    }

    /// The menu item that chooses the file to put in the selected image's place, and its open
    /// panel's words (#358).
    static let replaceImageItem = String(localized: "Replace Image…")
    static let replaceImagePanel = String(localized: "Choose an image to put in the selected image's place.")
    static let replace = String(localized: "Replace")

    /// A chosen file that cannot be read as an image (#358).
    static func replacementNotRead(_ name: String) -> String {
        String(localized: "“\(name)” could not be read as an image. Nothing changed.")
    }

    static let cropImage = String(localized: "Crop Image")

    // MARK: Remove an image's background and straighten an image (#357)

    /// The menu item that opens the preview of what Vision finds.
    static func previewItem(_ finding: EditSession.ImageFinding) -> String {
        switch finding {
        case .subject: String(localized: "Remove Image Background…")
        case .page: String(localized: "Straighten Image…")
        }
    }

    /// The sync line while Vision looks at the selected image, before its preview opens.
    static func looking(for finding: EditSession.ImageFinding) -> String {
        switch finding {
        case .subject: String(localized: "Finding the subject of the image…")
        case .page: String(localized: "Finding the page in the image…")
        }
    }

    /// The caption under the image before or after the change.
    static func imageCaption(after: Bool) -> String {
        after ? String(localized: "After") : String(localized: "Before")
    }

    /// What Apply does, by the change the preview shows.
    static func imageChangeNote(_ change: PictureChange) -> String {
        if case .removeBackground = change {
            return String(
                localized:
                    "The background becomes white. Apply replaces the image with this version in 16 greys. Edit › Undo restores the original."
            )
        }
        return String(
            localized: "Apply replaces the image with this version in 16 greys. Edit › Undo restores the original.")
    }
    static let apply = String(localized: "Apply")
    static let crop = String(localized: "Crop")
    static let cropHint = String(
        localized: "Drag a handle, or press Tab and the arrow keys, to choose the part of the image to keep.")

    /// Where a crop handle is, in image pixels from the image's top left.
    static func cropHandlePlace(x: Int, y: Int) -> String {
        String(localized: "At \(x), \(y) in the image")
    }

    /// What crop mode keeps, in image pixels.
    static func keepsPixels(width: Int, height: Int) -> String {
        String(localized: "Keeps \(width) × \(height) pixels")
    }

    /// A crop handle's name for VoiceOver and the keyboard.
    static func cropHandle(_ handle: ResizeHandle) -> String {
        switch handle {
        case .topLeft: String(localized: "Top left crop handle")
        case .top: String(localized: "Top crop handle")
        case .topRight: String(localized: "Top right crop handle")
        case .right: String(localized: "Right crop handle")
        case .bottomRight: String(localized: "Bottom right crop handle")
        case .bottom: String(localized: "Bottom crop handle")
        case .bottomLeft: String(localized: "Bottom left crop handle")
        case .left: String(localized: "Left crop handle")
        }
    }
}

import Foundation
import InkPagesKit

/// Get Info's words (#468): a note's facts, as Preview's Inspector names a document's.
nonisolated extension Copy {
    static let getInfo = String(localized: "Get Info", comment: "The toolbar button that shows a note's facts")
    static let showInspector = String(localized: "Show Inspector", comment: "Tools menu item that shows Get Info")
    static let hideInspector = String(localized: "Hide Inspector", comment: "Tools menu item that hides Get Info")
    static let getInfoHelp = String(localized: "Shows the note's pages, size, templates and dates")

    static let infoPages = String(localized: "Pages", comment: "Get Info: how many pages the note has")
    static let infoSize = String(localized: "Size", comment: "Get Info: the note file's size")
    static let infoPageSize = String(localized: "Page Size")
    static let infoOrientation = String(localized: "Orientation")
    static let infoTemplates = String(localized: "Templates")
    static let infoDevice = String(localized: "Device")
    static let infoFirmware = String(localized: "Firmware")
    static let infoCreated = String(localized: "Created")
    static let infoModified = String(localized: "Modified")
    /// A fact the note file does not hold, never an empty or zero value.
    static let unknown = String(localized: "Unknown")

    static func pixels(_ width: Int, _ height: Int) -> String {
        String(localized: "\(width) × \(height) pixels")
    }

    static func orientation(_ orientation: NoteInfo.Orientation) -> String {
        switch orientation {
        case .portrait: String(localized: "Portrait")
        case .landscape: String(localized: "Landscape")
        case .mixed: String(localized: "Portrait and landscape")
        }
    }

    /// A model code's name: only the Manta's code is measured (`docs/supernote.md`, Note file format).
    /// shortcut: one known code; add a model's name once a note from it is measured.
    static func deviceName(_ code: String) -> String {
        code == "N5" ? String(localized: "Manta (\(code))") : code
    }
}

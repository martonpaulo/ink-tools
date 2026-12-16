import Foundation
import InkPagesKit

/// The menus' words, Help › Keyboard Shortcuts and Undo and Redo.
nonisolated extension Copy {
    // MARK: Menus

    static let openFromTablet = String(localized: "Open from Tablet…")
    static let openFromTabletTitle = String(localized: "Open from Tablet")
    static let goMenu = String(localized: "Go")
    static let previousPage = String(localized: "Previous Page")
    static let nextPage = String(localized: "Next Page")
    static let firstPage = String(localized: "First Page")
    static let lastPage = String(localized: "Last Page")
    static let continuousScroll = String(localized: "Continuous Scroll")
    static let contactSheet = String(localized: "Contact Sheet")
    static let viewLayout = String(localized: "Show Pages As")
    static let actualSize = String(localized: "Actual Size")
    static let zoomIn = String(localized: "Zoom In")
    static let zoomOut = String(localized: "Zoom Out")
    static let zoomToFit = String(localized: "Zoom to Fit")
    static let zoomToWidth = String(localized: "Zoom to Width")
    static let zoom = String(localized: "Zoom")
    static let selectionTool = String(localized: "Selection Tool")
    static let rectangularSelection = String(localized: "Rectangular Selection")
    static let lassoSelection = String(localized: "Lasso Selection")
    static let copyReport = String(localized: "Copy Report")
    static let copyReportHelp = String(localized: "Copies what went wrong, to paste into a bug report")
    static let reportCopied = String(localized: "Report copied")
    static let elementBlockUnreadable = String(localized: "its element block cannot be read")

    // MARK: Help › Keyboard Shortcuts (#521)

    static let keyboardShortcuts = String(localized: "Keyboard Shortcuts")
    static let nudgeSelection = String(localized: "Move Selection")
    static let nudgeSelectionFar = String(localized: "Move Selection Ten Steps")
    static let openPageFromSheet = String(localized: "Open Page from Contact Sheet")
    static let clearSelection = String(localized: "Clear Selection")
    static let deleteSelection = String(localized: "Delete Selection")
    static let arrowsMove = String(localized: "With a selection, the arrows move it; else they turn pages.")
    static let whileEditing = String(
        localized: "While Editing", comment: "A group of Keyboard Shortcuts: a mode's keys")
    static let sendTextBox = String(localized: "Send Text Box")
    static let placeShape = String(localized: "Put Shape in Middle of Page")
    static let applyBar = String(localized: "Crop or Insert Image")
    static let cancelBar = String(localized: "Cancel Crop or Image")
    static let moveHandle = String(localized: "Move Size Handle")
    static let moveHandleFar = String(localized: "Move Size Handle Ten Steps")
    static let modeKeysFooter = String(
        localized:
            "A text box, a shape, a crop or an image also names its keys in its own bar, and Tab reaches a size handle. Escape sends a text box, and cancels a shape, a crop or an image."
    )

    /// A key's spoken name, for VoiceOver in Help › Keyboard Shortcuts (#521).
    static let keyControl = String(localized: "Control", comment: "A modifier key's name for VoiceOver")
    static let keyOption = String(localized: "Option", comment: "A modifier key's name for VoiceOver")
    static let keyShift = String(localized: "Shift", comment: "A modifier key's name for VoiceOver")
    static let keyCommand = String(localized: "Command", comment: "A modifier key's name for VoiceOver")
    static let keyUpArrow = String(localized: "Up Arrow", comment: "A key's name for VoiceOver")
    static let keyDownArrow = String(localized: "Down Arrow", comment: "A key's name for VoiceOver")
    static let keyLeftArrow = String(localized: "Left Arrow", comment: "A key's name for VoiceOver")
    static let keyRightArrow = String(localized: "Right Arrow", comment: "A key's name for VoiceOver")
    static let keyPageUp = String(localized: "Page Up", comment: "A key's name for VoiceOver")
    static let keyPageDown = String(localized: "Page Down", comment: "A key's name for VoiceOver")
    static let keyHome = String(localized: "Home", comment: "A key's name for VoiceOver")
    static let keyEnd = String(localized: "End", comment: "A key's name for VoiceOver")
    static let keyReturn = String(localized: "Return", comment: "A key's name for VoiceOver")
    static let keyEscape = String(localized: "Escape", comment: "A key's name for VoiceOver")
    static let keyDelete = String(localized: "Delete", comment: "A key's name for VoiceOver")
    static let keyForwardDelete = String(localized: "Forward Delete", comment: "A key's name for VoiceOver")
    static let cannotBeDrawn = String(localized: "cannot be drawn")
    static let tryAgain = String(localized: "Try Again")
    static let refresh = String(localized: "Refresh")
    static let enclosingFolder = String(localized: "Enclosing Folder")
    static let open = String(localized: "Open")
    static let cancel = String(localized: "Cancel")
    static let ok = String(localized: "OK")
    static let cancelled = String(localized: "The copy was canceled.")
    static let folderKind = String(localized: "Folder")
    static let tabletHint = String(localized: "Your edits are sent to the tablet. A backup is kept before each one.")

    // MARK: Undo and Redo (#328)

    static let undoBare = String(localized: "Undo")
    static let redoBare = String(localized: "Redo")

    /// The Edit menu's Undo item for the newest edit, or the bare item with nothing to undo.
    static func undo(_ edit: NoteEdit?, duplicate isDuplicate: Bool = false) -> String {
        guard let edit else { return undoBare }
        return String(localized: "Undo \(isDuplicate ? Self.duplicate : name(of: edit))")
    }

    static func redo(_ edit: NoteEdit?, duplicate isDuplicate: Bool = false) -> String {
        guard let edit else { return redoBare }
        return String(localized: "Redo \(isDuplicate ? Self.duplicate : name(of: edit))")
    }

    /// What VoiceOver says once Undo showed the page it changed (#889).
    static func undone(_ edit: NoteEdit, duplicate isDuplicate: Bool, page: Int) -> String {
        String(localized: "\(isDuplicate ? Self.duplicate : name(of: edit)) undone. Page \(page).")
    }

    /// What VoiceOver says once Redo showed the page it changed (#889).
    static func redone(_ edit: NoteEdit, duplicate isDuplicate: Bool, page: Int) -> String {
        String(localized: "\(isDuplicate ? Self.duplicate : name(of: edit)) done again. Page \(page).")
    }
}

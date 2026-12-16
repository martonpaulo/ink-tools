import Foundation
import InkPagesKit

/// The words of an edit on its way to the tablet, of a change to a selection, and of Cut, Copy and Paste.
nonisolated extension Copy {
    // MARK: Edits (#313, #314, #330)

    static let movePageUp = String(localized: "Move Page Up")
    static let movePageDown = String(localized: "Move Page Down")
    static let revertToBackup = String(localized: "Revert to Backup")
    static let revertMessage = String(
        localized:
            "The note on the tablet is replaced by this backup. A backup of the note as it is now is kept first, and Undo starts over."
    )
    static let noBackups = String(localized: "No Backups Yet")
    static let backupsUnreadable = String(
        localized: "The backups on this Mac could not be read.", comment: "File › Revert to Backup (#896)")
    static let revert = String(localized: "Revert")
    static let dismiss = String(localized: "Dismiss")
    static let openConflictNote = String(localized: "Open Conflict Note", comment: "Refusal bar button (#475)")

    /// The notice while edits cannot be sent (#520, #695, #316): why, how many edits wait, what
    /// happens to them, and the step that sends them.
    static func editsWaiting(_ count: Int, for reason: HoldReason = .unreachable) -> String {
        switch reason {
        case .unreachable: editsWaitingForTablet(count)
        case .helperOff: editsWaitingForHelper(count)
        case .noteOpen: editsWaitingForClose(count)
        case .tabletAsleep: editsWaitingForWake(count)
        case .noteGone: editsWaitingForNote(count)
        }
    }

    /// The first look that misses the note, before the second says it is gone (#896).
    private static func editsWaitingForNote(_ count: Int) -> String {
        count == 1
            ? String(localized: "This note is not on the tablet. 1 edit waits on this Mac.")
            : String(localized: "This note is not on the tablet. \(count) edits wait on this Mac.")
    }

    /// The bar of a note moved or deleted on the tablet (#896): the one step that keeps it, and the
    /// edits that step does not keep.
    static func noteGone(_ name: String, leftOut: Int) -> String {
        let gone = String(localized: "“\(name)” was moved or deleted on the tablet. Save a copy to keep it.")
        guard leftOut > 0 else { return gone }
        return "\(gone) \(leftOutOfCopy(leftOut))"
    }

    /// The waiting edits a saved copy does not hold (#896); #887 writes them into it.
    static func leftOutOfCopy(_ count: Int) -> String {
        count == 1
            ? String(localized: "The copy does not include 1 edit that did not reach the tablet.")
            : String(localized: "The copy does not include \(count) edits that did not reach the tablet.")
    }

    private static func editsWaitingForTablet(_ count: Int) -> String {
        let waiting =
            count == 1
            ? String(
                localized:
                    "The tablet cannot be reached. 1 edit waits on this Mac and is sent when the tablet is back.")
            : String(
                localized:
                    "The tablet cannot be reached. \(count) edits wait on this Mac and are sent when the tablet is back."
            )
        return "\(waiting) \(reconnectStep)"
    }

    private static func editsWaitingForHelper(_ count: Int) -> String {
        let waiting =
            count == 1
            ? String(
                localized:
                    "Import & Export is turned off on the tablet. 1 edit waits on this Mac and is sent when it is on.")
            : String(
                localized:
                    "Import & Export is turned off on the tablet. \(count) edits wait on this Mac and are sent when it is on."
            )
        return "\(waiting) \(helperOnStep)"
    }

    /// A page move or a template change rewrites the whole note, which the tablet's next save of
    /// the open note would undo, so it waits until the note is closed there (#316).
    private static func editsWaitingForClose(_ count: Int) -> String {
        let waiting =
            count == 1
            ? String(
                localized:
                    "This note is open on the tablet. 1 edit waits on this Mac and is sent when it is closed there."
            )
            : String(
                localized:
                    "This note is open on the tablet. \(count) edits wait on this Mac and are sent when it is closed there."
            )
        return "\(waiting) \(closeNoteStep)"
    }

    /// The tablet sleeps with a note on screen, perhaps this one, and is not woken to name it (#316).
    private static func editsWaitingForWake(_ count: Int) -> String {
        let waiting =
            count == 1
            ? String(
                localized:
                    "The tablet is asleep with a note open. 1 edit waits on this Mac and is sent when this note is not open there."
            )
            : String(
                localized:
                    "The tablet is asleep with a note open. \(count) edits wait on this Mac and are sent when this note is not open there."
            )
        return "\(waiting) \(wakeStep)"
    }

    /// How the person closes the note on the tablet (#316).
    static let closeNoteStep = String(localized: "Press the Back key on the tablet, or open another note.")

    /// How the person lets the Mac see which note the sleeping tablet shows (#316).
    static let wakeStep = String(localized: "Wake the tablet; if this note is open there, press the Back key.")

    /// Where the person turns the plugin back on.
    static let helperOnStep = String(localized: "Turn it on in the tablet's Settings › Apps › Plugins.")

    /// The step that brings the tablet back over Advanced mode's route, cable or Wi-Fi (#496).
    static let reconnectStep = String(localized: "Connect the tablet by cable or Wi-Fi and unlock it.")

    static let saveHeldCopy = String(
        localized: "Save a Copy…", comment: "Notice button while edits wait to be sent (#520, #695, #316)")
    static let dropHeldEdits = String(
        localized: "Drop Edits…", comment: "Notice button while edits wait to be sent (#520, #695, #316)")

    static func dropHeldTitle(_ count: Int) -> String {
        count == 1
            ? String(localized: "Drop the edit that waits to be sent?")
            : String(localized: "Drop the \(count) edits that wait to be sent?")
    }

    /// What Drop Edits… does. With one `inDoubt`, the page alone can take it back (#888).
    static func dropHeldMessage(leftOut: Int, inDoubt: Bool) -> String {
        let message = dropHeldMessage(leftOut: leftOut)
        guard inDoubt else { return message }
        let check = String(
            localized: "The tablet may already have one edit. Check the note there.",
            comment: "Drop Edits… with an edit whose answer was lost (#888)")
        return "\(message) \(check)"
    }

    /// A copy is offered as the way to keep them only when it holds them all (#896).
    private static func dropHeldMessage(leftOut: Int) -> String {
        guard leftOut > 0 else {
            return String(
                localized: "Each edit is taken back from the page. Save a copy first to keep them in a note of its own."
            )
        }
        return leftOut == 1
            ? String(localized: "Each edit is taken back from the page. A saved copy does not include one of them.")
            : String(
                localized: "Each edit is taken back from the page. A saved copy does not include \(leftOut) of them.")
    }

    static func dropEdits(_ count: Int) -> String {
        count == 1 ? String(localized: "Drop Edit") : String(localized: "Drop \(count) Edits")
    }

    static func heldEditsDropped(_ count: Int) -> String {
        count == 1
            ? String(localized: "The edit that waited to be sent was taken back.")
            : String(localized: "The \(count) edits that waited to be sent were taken back.")
    }

    static let openingConflictNote = String(localized: "Opening…", comment: "Refusal bar button while the note copies")

    static func cannotOpenConflict(_ name: String, _ reason: String) -> String {
        String(localized: "The conflict note “\(name)” could not be opened: \(reason)")
    }

    static func revertTitle(_ date: String) -> String {
        String(localized: "Revert the note to the backup of \(date)?")
    }

    static let editOnlyFromTablet = String(localized: "Open the note from the tablet to edit it.")
    static let waitForRestore = String(localized: "Wait until the backup is put back.")
    static let waitForSends = String(localized: "Wait until every edit reached the tablet.")

    static func sendingEdits(_ count: Int) -> String {
        String(localized: "Edits on their way to the tablet: \(count)")
    }

    /// The sync line while Revert to Backup sends the backup (#530).
    static let revertingToBackup = String(localized: "Reverting the note on the tablet to the backup")

    // MARK: Resize, rotate and flip (#326)

    /// A change's name in Tools and in VoiceOver's actions, as Preview's Tools menu names them.
    static func name(of change: SelectionChange) -> String {
        switch change {
        case .rotateLeft: String(localized: "Rotate Left")
        case .rotateRight: String(localized: "Rotate Right")
        case .flipHorizontal: String(localized: "Flip Horizontal")
        case .flipVertical: String(localized: "Flip Vertical")
        case .makeLarger: String(localized: "Make Larger")
        case .makeSmaller: String(localized: "Make Smaller")
        }
    }

    /// Why a change of a selection did not start, and what to do.
    enum ChangeRefusal {
        case tooLarge, textBoxTurned, pictureNotPrepared, pictureOnItsWay, noMargins, noSubject, noPage, noBackground,
            imageNotRead
    }

    static func refusal(_ refusal: ChangeRefusal) -> String {
        switch refusal {
        case .tooLarge: String(localized: "The selection does not fit on the page after this change. Nothing changed.")
        case .textBoxTurned:
            String(localized: "A text box can be resized but not rotated or flipped: the tablet keeps it upright.")
        case .pictureNotPrepared: String(localized: "The image could not be prepared for the tablet. Try again.")
        case .pictureOnItsWay: String(localized: "Wait until the image's change reaches the tablet, then try again.")
        case .noMargins: String(localized: "This image has no margins to trim.")
        case .noSubject: String(localized: "No subject was found in this image. Nothing changed.")
        case .noPage: String(localized: "No page was found in this image. Nothing changed.")
        case .noBackground: String(localized: "The subject fills this image, so there is no background to remove.")
        case .imageNotRead: String(localized: "This image could not be read. Nothing changed.")
        }
    }

    // MARK: Cut, Copy and Paste of elements (#327)

    static let duplicate = String(localized: "Duplicate")
    static let cannotDuplicate = String(
        localized: """
            This selection cannot be duplicated: it holds ink in a color the tablet's pens do not use.
            """)

    static let addToClipboard = String(localized: "Add to Clipboard")
    static let addToClipboardHelp = String(
        localized: """
            Select ink, text boxes or images on a note opened from the tablet. Ink in a color the \
            tablet's pens do not use can be copied only as an image.
            """)
    static let cannotCut = String(
        localized: "This selection holds ink in a color the tablet's pens do not use: copy it as an image instead.")

    static func refusal(_ refusal: PasteRefusal) -> String {
        switch refusal {
        case .imageOnItsWay: Self.refusal(ChangeRefusal.pictureOnItsWay)
        case .largerThanThePage: String(localized: "The copied elements are larger than this page.")
        case .tooLargeToSend: tooLargeToSend
        }
    }

    /// An edit past what the tablet takes in one request (#884).
    static let tooLargeToSend = String(
        localized: """
            This edit is too large to send to the tablet. Nothing changed. Try fewer elements, less text, \
            or a simpler line or fill.
            """)

    /// An edit's name in the menu.
    static func name(of edit: NoteEdit) -> String {
        switch edit {
        case .movePage: String(localized: "Move Page")
        case .insertPage: String(localized: "Insert Page")
        case .removePages(let at) where at.count > 1: String(localized: "Delete Pages")
        case .removePages: String(localized: "Delete Page")
        case .restorePages(let at) where at.count > 1: String(localized: "Restore Pages")
        case .restorePages: String(localized: "Restore Page")
        case .moveElements: String(localized: "Move")
        case .insertPicture: String(localized: "Insert Image")
        case .insertText: String(localized: "Insert Text Box")
        case .insertShape: String(localized: "Insert Shape")
        case .pasteElements: String(localized: "Paste")
        case .editText: editTextBox
        case .revertInsert: String(localized: "Remove Insert")
        case .transformElements(let transform) where transform.pictureChange != nil:
            transform.pictureChange.map(name(of:)) ?? ""
        case .transformElements(let transform):
            switch transform.kind {
            case .resize: String(localized: "Resize")
            case .rotate: String(localized: "Rotate")
            case .flip: String(localized: "Flip")
            }
        case .deleteElements: String(localized: "Delete")
        case .setHeading: heading
        case .restyleElements(let restyle):
            switch restyle.kind {
            case .colour: String(localized: "Change Color")
            case .width: String(localized: "Change Width")
            case .line: String(localized: "Change Line")
            case .fill: String(localized: "Fill")
            }
        case .restoreElements: String(localized: "Restore")
        case .changeTemplate: String(localized: "Change Template")
        case .insertKeyword: String(localized: "Add Keyword")
        case .removeKeyword: String(localized: "Remove Keyword")
        case .restoreKeywords: String(localized: "Restore Keyword")
        case .restoreTemplates: String(localized: "Restore Template")
        }
    }
}

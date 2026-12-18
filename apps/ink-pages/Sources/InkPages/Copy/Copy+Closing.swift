import Foundation
import InkPagesKit

/// The notes the question before quitting names: those with unsent work, and those of them with an edit
/// in doubt (#886).
nonisolated struct UnsentNotes: Equatable {
    var names: [String]
    var inDoubt: [String] = []
}

// The question before a window closes, or the app quits, with work the tablet does not have (#886).
nonisolated extension Copy {
    static func unsentTitle(_ work: UnsentWork) -> String {
        let count = work.count
        if work.inDoubt > 0 {
            return count == 1
                ? String(localized: "1 edit is not known to have reached the tablet")
                : String(localized: "\(count) edits are not known to have reached the tablet")
        }
        return count == 1
            ? String(localized: "1 edit has not reached the tablet")
            : String(localized: "\(count) edits have not reached the tablet")
    }

    /// What the edits are and what the tablet may have of them; then what each button does. `notes` is
    /// nil for the question on a note's own window.
    static func unsentMessage(_ work: UnsentWork, notes: UnsentNotes?) -> String {
        let edits = [
            (notes?.names).map(unsentNotes), unsentTextBoxes(work), unsentPictures(work),
            unsentInDoubt(work, notes: notes), unsentOnTheirWay(work),
        ].compactMap(\.self)
        let buttons = [unsentCopy(work, notes: notes), String(localized: "Discarding cannot be undone.")]
        return [edits, buttons].filter { !$0.isEmpty }.map { $0.joined(separator: " ") }.joined(separator: "\n\n")
    }

    static func discardEdits(_ count: Int) -> String {
        count == 1 ? String(localized: "Discard Edit") : String(localized: "Discard \(count) Edits")
    }

    /// How many notes the question names before it counts the rest, so it fits the smallest window
    /// however many notes are open.
    private static let notesNamed = 3

    private static func quoted(_ names: [String]) -> String {
        var list = names.prefix(notesNamed).map { "“\($0)”" }
        if names.count > notesNamed {
            list.append(
                String(
                    localized: "\(names.count - notesNamed) more",
                    comment: "Ends a list of notes: “A”, “B”, “C”, and 2 more")
            )
        }
        return list.formatted(.list(type: .and))
    }

    private static func unsentNotes(_ names: [String]) -> String {
        names.count == 1
            ? String(
                localized: "The note is \(quoted(names)).",
                comment: "The note that holds edits when the app quits (#886)")
            : String(
                localized: "They are in \(names.count) notes: \(quoted(names)).",
                comment: "The notes that hold edits when the app quits (#886)")
    }

    private static func unsentTextBoxes(_ work: UnsentWork) -> String? {
        switch (work.textBoxes, work.count) {
        case (0, _): nil
        case (_, 1): String(localized: "It is an open text box.")
        case (1, _): String(localized: "One is an open text box.")
        default: String(localized: "\(work.textBoxes) are open text boxes.")
        }
    }

    private static func unsentPictures(_ work: UnsentWork) -> String? {
        switch (work.pictures, work.count) {
        case (0, _): nil
        case (_, 1): String(localized: "It is an image that is not inserted yet.")
        case (1, _): String(localized: "One is an image that is not inserted yet.")
        default: String(localized: "\(work.pictures) are images that are not inserted yet.")
        }
    }

    private static func unsentInDoubt(_ work: UnsentWork, notes: UnsentNotes?) -> String? {
        let may: String
        switch (work.inDoubt, work.count) {
        case (0, _): return nil
        case (_, 1): may = String(localized: "The tablet may already have it.")
        case (1, _): may = String(localized: "The tablet may already have one edit.")
        default: may = String(localized: "The tablet may already have \(work.inDoubt) edits.")
        }
        guard let notes, notes.names.count > 1 else { return "\(may) \(String(localized: "Check the note there."))" }
        let check = String(
            localized: "Check \(quoted(notes.inDoubt)) there.", comment: "The notes to look at on the tablet (#886)")
        return "\(may) \(check)"
    }

    private static func unsentOnTheirWay(_ work: UnsentWork) -> String? {
        switch (work.onTheirWay, work.count) {
        case (0, _): nil
        case (_, 1): String(localized: "It is being sent now and may still arrive.")
        case (1, _): String(localized: "One edit is being sent now and may still arrive.")
        default: String(localized: "\(work.onTheirWay) edits are being sent now and may still arrive.")
        }
    }

    /// The truth about the copy: while it leaves edits out, saving it closes nothing (#887 makes it
    /// hold them all), and no copy can be sent to the tablet later (#504).
    private static func unsentCopy(_ work: UnsentWork, notes: UnsentNotes?) -> String {
        if let notes, notes.names.count > 1 {
            return "\(String(localized: "Ink Pages asks where to save a copy of each note.")) \(unsentCopies(work))"
        }
        guard work.leftOutOfCopy > 0 else {
            return work.count == 1
                ? String(localized: "A saved copy keeps the edit, but you cannot send the copy to the tablet later.")
                : String(localized: "A saved copy keeps the edits, but you cannot send the copy to the tablet later.")
        }
        let stays =
            notes == nil
            ? String(localized: "The window stays open after you save a copy.")
            : String(localized: "Ink Pages stays open after you save a copy.")
        if work.count == 1 { return "\(String(localized: "A saved copy does not include it.")) \(stays)" }
        if work.leftOutOfCopy == work.count {
            return "\(String(localized: "A saved copy does not include them.")) \(stays)"
        }
        let some = String(
            localized:
                "A saved copy does not include \(work.leftOutOfCopy) of them, and you cannot send the copy to the tablet later."
        )
        return "\(some) \(stays)"
    }

    /// The same for several notes, each with a copy of its own.
    private static func unsentCopies(_ work: UnsentWork) -> String {
        guard work.leftOutOfCopy > 0 else {
            return String(localized: "The copies keep the edits, but you cannot send the copies to the tablet later.")
        }
        let stays = String(localized: "Ink Pages stays open after you save the copies.")
        if work.leftOutOfCopy == work.count {
            return "\(String(localized: "The copies do not include the edits.")) \(stays)"
        }
        let some = String(
            localized:
                "The copies do not include \(work.leftOutOfCopy) of the edits, and you cannot send the copies to the tablet later."
        )
        return "\(some) \(stays)"
    }
}

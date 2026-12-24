// An edit whose answer was lost while the tablet is out of reach (#888): what was sent, so the write
// path can ask what became of it once the tablet is back, before anything else is sent.
import PortableFoundation

/// What the write path keeps of an edit the tablet may have.
public struct EditInDoubt: Sendable, Equatable {
    /// Where the send stopped, which says how to settle it.
    enum Step: Sendable, Equatable {
        /// Device Link has this request or not: its ledger says, else the note's bytes do.
        case edit(TabletOperation)
        /// The note has the edit, and only its read back is missing; `beside` are the pages
        /// the send may have saved besides the edit's own.
        case readBack(beside: Set<Int>)
        /// The scratch page of a template change was asked for, and the Mac's bytes were not sent.
        case scratch(TabletOperation)
        /// The Mac's bytes were to replace the note: `before` and `written` are the hashes of the
        /// two, and `scratch` the page added for them.
        case push(before: String, written: String, scratch: TabletOperation?)
    }

    /// The operation as it was sent.
    public let operation: TabletOperation
    /// Whether it was aimed at a newer note than the one it was made on.
    let retargeted: Bool
    /// The tablet's note before the send.
    let backup: URL
    var step: Step
}

/// How an edit in doubt ended.
public enum SettledEdit: Sendable, Equatable {
    /// The note has it.
    case applied(SendResult)
    /// The note does not have it: send it, by `key`, as an edit that never left.
    case notApplied(key: EditKey)
}

/// Why one step of a send stopped.
enum StepFailure: Error {
    /// The tablet or the Mac said why.
    case failed(WriteFailure)
    /// Nobody can say whether the note has the edit.
    case unknown
    /// The note is another one than the Mac read, so nothing replaced it: it is read again (#891).
    case changed
    /// The same as `unknown`, until the tablet can be asked.
    case outOfReach(HoldReason, EditInDoubt.Step)
}

extension ConnectionFailure {
    /// Why a question about the note waits: the tablet cannot be asked now.
    var outOfReach: HoldReason? {
        if case .notFound = self { .noteGone } else { WriteFailure.tablet(self).hold }
    }
}

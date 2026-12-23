// What a call that reaches the tablet can fail with, named after `inkctl`, whose words it carries, so
// the rules that read a failure build where no program runs (#969).
import PortableFoundation

/// Why a call to inkctl gave no answer, each with a plain message and its next step.
public indirect enum InkctlFailure: Error, Sendable, Equatable {
    /// No `inkctl` in any folder it is looked for in.
    case missing
    /// inkctl ran but reached no tablet (its exit 3, `unreachable`).
    case notConnected(String)
    /// The folder or note is not on the tablet (exit 4).
    case notFound(String)
    /// Anything else, with inkctl's own words.
    case failed(String)
    /// The owner cancelled the call; inkctl was stopped.
    case cancelled
    /// Device Link, which applies the Mac's edits and reads its requests, is turned off on the tablet:
    /// inkctl's `plugin_off`, read from the plugin list before it sends, so no call waits its limit (#579).
    case helperOff
    /// Device Link took the edit and stopped it, with how much of it the note holds and its words (#888).
    case refused(EditRefusal, String)
    /// The call can have changed the tablet and its answer was lost, so nobody knows what it did
    /// until the tablet is asked (#888). The failure inside is how the answer was lost; `ended` says
    /// Device Link knows the edit and runs it no more, so the note's bytes no longer change by it.
    case unanswered(InkctlFailure, ended: Bool)

    /// Whether the call can have changed the tablet with no answer that says so.
    var lostItsAnswer: Bool {
        switch self {
        case .unanswered, .cancelled: true
        default: false
        }
    }
}

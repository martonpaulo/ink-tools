// The one way a whole note the computer wrote replaces the one at its destination (#891): written beside
// it, read back, compared, and only then put in its place, while the note is still the one the computer
// read. A cut connection leaves the old note or the new one, and ink the owner added in between stays.
// The extension's steps are the same, in extension/save.js; a change to one is made to the other.
import PortableFoundation

/// A place that keeps a note. A new destination conforms to this and takes `WritePath.replaceNote` as
/// it is; none has a way to write straight over a note.
public protocol NoteDestination: Sendable {
    /// Writes `local` beside `note`, hidden, over what an earlier try left there, and answers the
    /// digest of the copy as read back. The note itself is not touched, whatever fails.
    func stage(_ local: URL, for note: String) async throws(ConnectionFailure) -> String
    /// Puts the staged copy, which must still have the digest `part`, in the place of `note` in one
    /// step, only while the note has the digest `replacing`, or is absent for nil. False when the note
    /// is another one by now, which it then stays.
    func swap(_ note: String, part: String, replacing: String?) async throws(ConnectionFailure) -> Bool
    /// Removes the copy a stopped try left beside `note`, if any.
    func discard(for note: String) async throws(ConnectionFailure)
}

extension WritePath {
    /// How often one request is sent: again once, when its answer was lost and the note does not have it.
    static let tries = 2

    /// Replaces `note` with `file`; `before` is the digest of the note the file was written from, nil
    /// for a new note. False when the note changed since, so the caller reads it again.
    func replaceNote(_ note: String, with file: URL, before: String?, work: URL) async throws(StepFailure) -> Bool {
        let written: String
        do {
            written = try hash(file)
        } catch {
            throw .failed(.macWrite(error.localizedDescription))
        }
        var stopped = ConnectionFailure.cancelled
        // A swap whose answer was lost: from then on only the note's bytes say what happened.
        var doubtful = false
        for _ in 0..<Self.tries {
            do throws(ConnectionFailure) {
                guard try await tablet.stage(file, for: note) == written else {
                    throw .failed(String(localized: "inkctl reported a copy, but no file arrived."))
                }
            } catch {
                // The note is untouched, so nothing is in doubt: the edit waits or is refused.
                let failure = Self.notSent(error)
                if error == .missing || error == .cancelled || failure.hold != nil { throw .failed(failure) }
                stopped = error
                continue
            }
            do throws(ConnectionFailure) {
                if try await tablet.swap(note, part: written, replacing: before) { return true }
                if !doubtful {
                    try? await tablet.discard(for: note)
                    return false
                }
            } catch {
                if error == .missing { throw .failed(.tablet(error)) }
                stopped = error
                doubtful = true
            }
            if try await replaced(note, before: before, written: written, work: work) { return true }
        }
        try? await tablet.discard(for: note)
        throw .failed(Self.notSent(stopped))
    }

    /// Whether the note now is the computer's: false when it is the one before it.
    func replaced(_ note: String, before: String?, written: String, work: URL) async throws(StepFailure) -> Bool {
        let now = work.appending(path: "now.note")
        do throws(ConnectionFailure) {
            try await tablet.pull(note, to: now)
        } catch {
            if case .notFound = error, before == nil { return false }
            if let hold = error.outOfReach {
                throw .outOfReach(hold, .push(before: before ?? "", written: written, scratch: nil))
            }
            throw .unknown
        }
        guard let found = try? hash(now) else { throw .unknown }
        if found == written { return true }
        guard found == before else { throw .unknown }
        return false
    }

    /// A failure that left the note as it was, in the write path's words: a lost answer says only how
    /// it was lost.
    static func notSent(_ failure: ConnectionFailure) -> WriteFailure {
        switch failure {
        case .notFound: .noteGone
        case .unanswered(let cause, _): notSent(cause)
        default: .tablet(failure)
        }
    }
}

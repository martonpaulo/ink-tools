import InkPagesKit

/// Undo and Redo while the tablet may have an edit whose answer was lost (#888): nobody knows yet what
/// either would change, so each waits until the edit is settled.
extension EditSession {
    /// Undo of an edit made after the one in doubt only takes it off the queue, so it goes on; so does
    /// Undo of an open run of moves, and of a change still being made (#889).
    var canUndo: Bool {
        guard canEdit else { return false }
        if run != nil || preparing > 0 { return true }
        guard let newest = history.undoID else { return false }
        return doubt == nil || traces[newest]?.ticket != doubt
    }

    var canRedo: Bool { canEdit && preparing == 0 && run == nil && history.redoKind != nil && doubt == nil }
}

import InkPagesKit

/// Undo and Redo while the tablet may have an edit whose answer was lost (#888): nobody knows yet what
/// either would change, so each waits until the edit is settled.
extension EditSession {
    /// Undo of an edit made after the one in doubt only takes it off the queue, so it goes on.
    var canUndo: Bool {
        guard canEdit, let newest = history.undoID else { return false }
        return doubt == nil || pending.first { $0.ticket == doubt }?.history != newest
    }

    var canRedo: Bool { canEdit && history.redoKind != nil && doubt == nil }
}

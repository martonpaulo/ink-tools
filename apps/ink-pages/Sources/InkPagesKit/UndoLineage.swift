// What each Undo and Redo is aimed at (#889): the note its own edit left, never the Mac's newest copy,
// which may hold ink written on the tablet since. The write path then decides as for any edit: the
// same note takes the undo as it is, a newer one takes it at its new place or keeps both copies (#317).
import PortableFoundation

/// What the note was before and after each edit that a later Undo or Redo may take back, by the edit's
/// place in the queue (`Undo`); pure, so its rules are tested alone.
struct UndoLineage<Undo: Sendable & Equatable>: Sendable {
    /// An edit the tablet applied.
    struct Step: Sendable {
        /// The hash of the note it was applied to.
        let before: String
        /// The hash of the note it left; nil when the Mac could not read the note back.
        var after: String?
        /// The note it was applied to.
        let backup: URL
        /// The edit as the tablet got it, aimed at the pages and elements of that note.
        let sent: TabletOperation
        /// The edit it took back, as the tablet got that one.
        let reversed: TabletOperation?
    }

    /// What taking an edit back means.
    enum State: Sendable {
        case applied(Step)
        /// The edit only took a waiting edit off the queue: this one, sent when it is taken back.
        case dropped(TabletOperation)
        /// The edit only took back a waiting edit that took back `as`, so the note has `as` again.
        case same(as: Undo)
    }

    private(set) var states: [(undo: Undo, state: State)] = []

    /// Snapshots are kept for this many edits, as many as the backups kept per note. An older edit is
    /// still taken back when the note is as that edit left it.
    static var snapshotLimit: Int { NoteBackups.standardLimit }

    func state(of undo: Undo) -> State? {
        states.last { $0.undo == undo }?.state
    }

    private mutating func set(_ undo: Undo, _ state: State) {
        states.removeAll { $0.undo == undo }
        states.append((undo, state))
    }

    /// `undo` took `waiting` off the queue.
    mutating func dropped(_ waiting: QueuedEdit<Undo>, by undo: Undo) {
        set(undo, waiting.after.map { .same(as: $0) } ?? .dropped(waiting.operation))
    }

    /// The tablet applied `edit`, sent as `sent`, and the note went from `before` to `after`. `exact`
    /// when the note was the one the edit was made on, and no other page of it changed.
    mutating func applied(
        _ edit: QueuedEdit<Undo>, sent: TabletOperation, backup: URL, before: String, after: String?, exact: Bool
    ) {
        var reversed: Step?
        if let target = edit.after, case .applied(let step) = state(of: target) { reversed = step }
        if let after {
            states = states.map { entry in
                switch entry.state {
                case .applied(var step) where exact && step.after != nil && step.after == reversed?.before:
                    // Taking `target` back left the content the note had before it, in new bytes: an
                    // earlier edit that left that note is now taken back from this one.
                    step.after = after
                    return (entry.undo, .applied(step))
                case .dropped(let operation)
                where operation.baseHash == before || (exact && operation.baseHash == reversed?.before):
                    return (entry.undo, .dropped(operation.based(on: after)))
                default: return entry
                }
            }
        }
        set(
            edit.undo,
            .applied(Step(before: before, after: after, backup: backup, sent: sent, reversed: reversed?.sent)))
    }

    /// `template`, the undo of the applied edit `target`, aimed at the note that edit left and at the
    /// pages and elements it changed there; nil for an edit the tablet did not apply.
    func aimed(_ template: TabletOperation, at target: Undo) -> TabletOperation? {
        guard case .applied(let step) = state(of: target) else { return nil }
        // A base no note has, when the Mac does not know what the edit left.
        let base = step.after ?? ""
        func operation(_ page: Int, _ change: TabletOperation.Change) -> TabletOperation {
            TabletOperation(note: template.note, baseHash: base, page: page, change: change, key: template.key)
        }
        // A backup put back left the note the undone edit was sent to: that edit fits it as it was sent.
        if case .restoreBackup = step.sent.change, let first = step.reversed {
            return operation(first.page, first.change)
        }
        switch (template.change, step.sent.change) {
        case (.restoreBackup(_, let pages), _):
            let sent = pages.isEmpty ? [] : step.sent.editedPages.sorted()
            return operation(step.sent.page, .restoreBackup(step.backup, restoresPages: sent))
        case (.movePage, .movePage(let from, let to)):
            return operation(to, .movePage(from: to, to: from))
        case (.removePages, .insertPage):
            return operation(step.sent.page, .removePages([step.sent.page]))
        case (.placeElements(let back), .placeElements(let sent)) where back.count == sent.count:
            return operation(
                step.sent.page,
                .placeElements(zip(sent, back).map { ElementPlacement(number: $0.number, rect: $1.rect) }))
        default: return operation(step.sent.page, template.change)
        }
    }

    /// The notes a later Undo or Redo may be re-aimed from.
    var bases: Set<String> {
        Set(
            states.suffix(Self.snapshotLimit).compactMap { entry in
                switch entry.state {
                case .applied(let step): step.after
                case .dropped(let operation): operation.baseHash
                case .same: nil
                }
            })
    }
}

extension TabletOperation {
    /// The same edit, drawn on the copy of hash `base`.
    func based(on base: String) -> TabletOperation {
        TabletOperation(note: note, baseHash: base, page: page, change: change, key: key)
    }
}

extension BackgroundSender {
    /// Undo or Redo: `undo` takes back `target`, the edit, undo or redo that gave the note its present
    /// state. `make` builds it for a base and a backup. A target still waiting is dropped, so neither is
    /// sent; one on its way is taken back once the tablet has it; one the note does not have for certain
    /// is not taken back (#888).
    public func reverse(
        _ target: Undo, with undo: Undo, redoes: Bool = false,
        make: @Sendable (_ base: String, _ backup: URL) -> TabletOperation?
    ) async {
        let state: UndoTarget
        var waiting: QueuedEdit<Undo>?
        var dropped: TabletOperation?
        if missed.contains(target) {
            state = .missed
        } else if let taken = queue.take(target) {
            state = .waiting
            waiting = taken
        } else {
            switch lineage.state(of: target) {
            case .same(let other):
                await reverse(other, with: undo, redoes: redoes, make: make)
                return
            case .dropped(let operation):
                state = .dropped
                dropped = operation
            case .applied: state = .applied
            // A target with no answer yet is on its way: it is taken back once the tablet has it.
            case nil: state = .onItsWay
            }
        }
        // What an Undo does is the one table of `UndoChoice` (#314); `make` writes the inverse or the backup.
        switch UndoChoice.of(state, effect: nil) {
        case .nothing:
            outcome(.dropped(undo))
        case .drop:
            if let waiting { lineage.dropped(waiting, by: undo) }
            outcome(.cancelled([target, undo]))
        case .again:
            if let dropped { await drew(dropped.renewed(), undo: undo) }
        case .reverse, .backup:
            // The base and the backup are those of the target, which may have no answer yet: `aim` sets
            // them as the undo leaves, over these two that stand for them.
            guard let template = make("", copy) else {
                outcome(.dropped(undo))
                return
            }
            await drew(template, undo: undo, after: target, redoes: redoes)
        }
    }

    /// `edit` as it leaves: an undo is aimed at the note its target left. Nil for an undo whose target
    /// the sender does not know.
    func aim(_ edit: QueuedEdit<Undo>) -> QueuedEdit<Undo>? {
        guard let target = edit.after else { return edit }
        guard let operation = lineage.aimed(edit.operation, at: target) else { return nil }
        var aimed = edit
        aimed.operation = operation
        return aimed
    }

    /// What the write path knows of the base of `edit`. An undo is aimed at the note alone: what other
    /// edits on that base became, a conflict note among them, is not its own.
    func tabletBase(of edit: QueuedEdit<Undo>) -> TabletBase {
        let hash = edit.operation.baseHash
        let snapshot = snapshots.file(for: hash)
        guard edit.after == nil else { return TabletBase(snapshot: snapshot) }
        return TabletBase(snapshot: snapshot, sentOnBase: sentOnBase[hash] ?? [], conflict: conflicts[hash])
    }

    /// Puts an edit that could not leave back at the head of the queue. When its undo waits behind it,
    /// both are over: nothing has to reach the tablet.
    func putBack(_ edit: QueuedEdit<Undo>) {
        guard let undo = queue.waiting.first(where: { $0.after == edit.undo })?.undo, queue.take(undo) != nil else {
            queue.putBack(edit)
            return
        }
        lineage.dropped(edit, by: undo)
        outcome(.cancelled([edit.undo, undo]))
    }
}

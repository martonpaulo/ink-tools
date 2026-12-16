// The one write path (#313): every edit reaches the note through the tablet. In order: the
// operation's base must be the note it is sent to, a backup of that note is kept, the tablet
// applies the operation (or, for a page move, takes the Mac's bytes), the Mac pulls the note back,
// and the pages the edit did not touch are compared. A failure at any step leaves the Mac's copy as
// it was and keeps the backup; a lost answer is settled first (`WritePathDelivery.swift`, #888). When the tablet's note moved on since the edit was
// drawn, the edit is re-targeted at it, or kept in a conflict note beside it (#317).
import Foundation

/// Why a send stopped, each with a plain message.
public enum WriteFailure: Error, Sendable, Equatable {
    /// The Mac's copy is not the one the edit was made on.
    case staleBase
    /// A page move would write the note while it is open on the tablet, whose next save would undo it.
    case openOnTablet
    /// The tablet has no note at this path: it was moved or deleted there (#896).
    case noteGone
    /// The Mac could not read its own copy when the edit was drawn, so the edit has no base (#896).
    case copyNotRead
    /// The backup could not be kept, so nothing was sent.
    case backup(String)
    /// The Mac could not write the page move.
    case macWrite(String)
    /// inkctl or the tablet refused or failed, with its words.
    case tablet(InkctlFailure)
    /// The tablet refused `edit` after it wrote part of it, as its counts say (#470, #888). With `readBack`
    /// the Mac's copy holds the tablet's note; without it the copy is as it was before the send.
    case partlyWritten(InkctlFailure, edit: TabletOperation.Change, readBack: Bool)
    /// The answer was lost and the tablet cannot be asked now, for this reason: the note may have the
    /// edit, so it is settled before anything else is sent, never sent again as it is (#888).
    case inDoubt(EditInDoubt, HoldReason)
    /// Nobody can say whether the note has `edit` (#888). With `readBack` the Mac's copy holds the
    /// tablet's note. `conflict` is the conflict note the edit was sent to instead, by its tablet path.
    case unknown(edit: TabletOperation.Change, conflict: String? = nil, readBack: Bool)
    /// The tablet's note changed where the edit was, so the edit went to this conflict note, by its
    /// tablet path, and the note keeps the tablet's changes (#317).
    case conflict(String)
    /// A Revert to Backup found the tablet's note changed, so the backup went to this conflict
    /// note, by its tablet path, and the note keeps the tablet's changes (#317).
    case restoreConflict(String)
    /// The note changed on the tablet, so this conflict note, by its tablet path, holds the base,
    /// but the edit could not be applied to it, for `reason` (#317). The note stays on the tablet.
    case conflictNotApplied(String, reason: String)

    /// The conflict note the failure left on the tablet, by its tablet path; nil with none.
    public var conflictNote: String? {
        switch self {
        case .conflict(let path), .restoreConflict(let path), .conflictNotApplied(let path, _): path
        case .unknown(_, let conflict, _): conflict
        case .staleBase, .openOnTablet, .noteGone, .copyNotRead, .backup, .macWrite, .tablet, .partlyWritten,
            .inDoubt:
            nil
        }
    }

    /// Whether the tablet kept part of the edit before it stopped (#470).
    public var keptPart: Bool {
        if case .partlyWritten = self { true } else { false }
    }
}

/// What the tablet answered to an edit.
public struct EditAnswer: Sendable, Equatable {
    /// The note open on the tablet, nil with none.
    public let openNote: String?

    public init(openNote: String?) {
        self.openNote = openNote
    }
}

/// What the tablet's screen shows, read with no write (#316).
public enum OpenNote: Sendable, Equatable {
    /// No note is on screen.
    case noNote
    /// This note is on screen, by the tablet's path.
    case note(String)
    /// The tablet sleeps with a note on screen, which it was not woken to name.
    case asleep
}

/// The tablet calls of the write path; `Inkctl` is the real one.
public protocol TabletWriting: Sendable {
    /// The note on the tablet's screen; with `waking` false a sleeping tablet stays asleep (#316).
    func openNote(waking: Bool) async throws(InkctlFailure) -> OpenNote
    /// Applies the helper's operations, in a JSON file, to `note`. A failure says whether the note
    /// can have the edit: `refused` counts what it has, `unanswered` does not know, any other did not
    /// send it (#888).
    func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer
    /// What became of the edit sent by this key, asked after its answer was lost (#888).
    func result(of edit: EditKey) async throws(InkctlFailure) -> EditState
    /// Replaces `note` with the Mac's file.
    func push(_ local: URL, to note: String) async throws(InkctlFailure)
    func pull(_ note: String, to destination: URL) async throws(InkctlFailure)
    /// The tablet's page templates an added page may take, a read that changes nothing (#451).
    func templates() async throws(InkctlFailure) -> [PageTemplateChoice]
}

/// What a send checked against the tablet's note did (#317).
public enum SendResult: Sendable, Equatable {
    /// The tablet's note took the edit, after a backup; `retargeted` when the note had moved on and
    /// the edit was aimed at its newer pages and elements. `notice` is what the person should know of it.
    case applied(backup: URL, retargeted: Bool, notice: SendNotice? = nil)
    /// The edit could not be aimed at the newer note, so it went to this conflict note, by its
    /// tablet path; the note itself is untouched.
    case kept(conflict: String)
}

/// What an applied edit leaves the person to check: information, never a failure (#888).
public enum SendNotice: Sendable, Equatable {
    /// The pulled note also changed these pages, by number from 1, which the edit did not touch (#512).
    case otherPages([Int], edit: TabletOperation.Change)
    /// The Mac could not read the note back, so its copy is the note before the edit.
    case notReadBack(edit: TabletOperation.Change)
}

/// What the sender knows of an operation's base when the tablet's note may have moved on (#317).
public struct TabletBase: Sendable, Equatable {
    /// The Mac's copy as the operation saw it; nil when none was kept, so a newer note refuses it.
    public let snapshot: URL?
    /// The edits on the same base already re-targeted and applied, in order: a conflict note starts
    /// from the snapshot, so it takes them again before this one.
    public let sentOnBase: [TabletOperation]
    /// The conflict note an earlier edit on this base made, which later ones join.
    public let conflict: String?

    public init(snapshot: URL?, sentOnBase: [TabletOperation] = [], conflict: String? = nil) {
        self.snapshot = snapshot
        self.sentOnBase = sentOnBase
        self.conflict = conflict
    }
}

public struct WritePath: Sendable {
    let tablet: any TabletWriting
    /// The same tablet, each call timed for the sender's log (#530).
    public let timed: TimedTablet
    let backups: NoteBackups
    /// The hash the operation's base is checked against.
    let hash: @Sendable (URL) throws -> String
    /// The Mac's bytes of a route B operation (`NoteWriter.movePage`, `changeStyle`), from the copy.
    let macWrite: @Sendable (TabletOperation, URL) throws -> Data
    /// The pages of `before` (by number from 1) that changed in `after` although not in `edited`
    /// (from 0): `NoteDiff.untouchedChanged`, matching pages by their ids.
    let untouchedChanged: @Sendable (_ before: URL, _ after: URL, _ edited: Set<Int>) throws -> [Int]
    /// A note's page ids and element boxes, which a re-target reads (#317).
    let outline: @Sendable (URL) throws -> NoteOutline
    /// The time a conflict note is named by.
    let now: @Sendable () -> Date

    public init(
        tablet: any TabletWriting,
        backups: NoteBackups,
        hash: @escaping @Sendable (URL) throws -> String,
        macWrite: @escaping @Sendable (TabletOperation, URL) throws -> Data,
        untouchedChanged: @escaping @Sendable (URL, URL, Set<Int>) throws -> [Int],
        outline: @escaping @Sendable (URL) throws -> NoteOutline,
        now: @escaping @Sendable () -> Date = { Date() }
    ) {
        let timed = tablet as? TimedTablet ?? TimedTablet(tablet)
        self.timed = timed
        self.tablet = timed
        self.backups = backups
        self.hash = hash
        self.macWrite = macWrite
        self.untouchedChanged = untouchedChanged
        self.outline = outline
        self.now = now
    }

    /// Sends one operation made on `copy`, the Mac's copy of the note, trusting that the copy is the
    /// tablet's note, as it is right after a send pulled it; on success `copy` holds the note as
    /// the tablet saved it.
    @discardableResult
    public func send(_ operation: TabletOperation, copy: URL) async throws(WriteFailure) -> SendResult {
        let found: String
        do {
            found = try hash(copy)
        } catch {
            throw .backup(error.localizedDescription)
        }
        if let refusal = operation.refusal(onBase: found) { throw refusal }
        let work = try makeWork()
        defer { try? FileManager.default.removeItem(at: work) }
        return try await apply(operation, retargeted: false, copy: copy, current: copy, work: work)
    }

    /// Sends one operation after reading the tablet's note as it is now (#317). On the operation's
    /// own base it is sent as it is; on a newer note it is re-targeted from `base.snapshot`; when a
    /// target is not found exactly once, the snapshot is pushed beside the note as a conflict note
    /// and takes the edits of that base, and the tablet's note is left as the owner wrote it.
    public func send(_ operation: TabletOperation, copy: URL, base: TabletBase) async throws(WriteFailure)
        -> SendResult
    {
        let work = try makeWork()
        defer { try? FileManager.default.removeItem(at: work) }
        let current = work.appending(path: "current.note")
        do {
            _ = try await tablet.pull(operation.note, to: current)
        } catch {
            if case .notFound = error { throw .noteGone }
            throw .tablet(error)
        }
        let found: String
        do {
            found = try hash(current)
        } catch {
            throw .tablet(.failed(error.localizedDescription))
        }
        if found == operation.baseHash {
            return try await apply(operation, retargeted: false, copy: copy, current: current, work: work)
        }
        if let conflict = base.conflict {
            try await replay([operation], on: conflict, work: work)
            return .kept(conflict: conflict)
        }
        guard let snapshot = base.snapshot else {
            // An edit with no base names the Mac's copy, never a change on the tablet (#896).
            throw operation.baseHash.isEmpty ? .copyNotRead : .staleBase
        }
        let retargeted: TabletOperation?
        do {
            retargeted = operation.retargeted(base: try outline(snapshot), current: try outline(current))
        } catch {
            throw .tablet(.failed(error.localizedDescription))
        }
        if let retargeted {
            return try await apply(retargeted, retargeted: true, copy: copy, current: current, work: work)
        }
        let conflict = ConflictName.path(for: operation.note, at: now())
        try await place(snapshot, at: conflict, work: work)
        try await replay(base.sentOnBase + [operation], on: conflict, work: work)
        return .kept(conflict: conflict)
    }

    /// Restores `backup` as the tablet's note through the same path: the current copy is kept as a
    /// backup first, and the restored note is pulled back and compared byte for byte. When the
    /// tablet's note is no longer the copy, the backup goes beside it as a conflict note instead,
    /// and `restoreConflict` names it (#317).
    public func restore(
        _ backup: URL, note: String, copy: URL,
        timing: @Sendable (SendTiming) -> Void = logSendTiming
    ) async throws(WriteFailure) {
        // A revert is a send too, so its line names its slow step as an edit's does (#530).
        let started = timed.now()
        _ = timed.take()
        defer { timing(SendTiming(waited: .zero, steps: timed.take(), total: timed.now() - started)) }
        let work = try makeWork()
        defer { try? FileManager.default.removeItem(at: work) }
        let current = work.appending(path: "current.note")
        do {
            _ = try await tablet.pull(note, to: current)
        } catch {
            throw .tablet(error)
        }
        let same: Bool
        do {
            same = try hash(current) == hash(copy)
        } catch {
            throw .tablet(.failed(error.localizedDescription))
        }
        if !same {
            let conflict = ConflictName.path(for: note, at: now())
            try await place(backup, at: conflict, work: work)
            throw .restoreConflict(conflict)
        }
        // Asked before the backup, so a refusal keeps none (#316).
        try await refuseWhenOpen(note)
        do {
            try backups.keep(copy, for: note)
        } catch {
            throw .backup(error.localizedDescription)
        }
        var lost: InkctlFailure?
        do {
            try await tablet.push(backup, to: note)
        } catch {
            if error == .missing { throw .tablet(error) }
            lost = error
        }
        // The note's bytes, not the push's answer, say whether the backup is there (#888).
        let pulled = work.appending(path: "restored.note")
        do {
            try await tablet.pull(note, to: pulled)
        } catch {
            throw .unknown(edit: .restoreBackup(backup), readBack: false)
        }
        if Self.sameBytes(pulled, backup) {
            try replace(copy, with: pulled)
            return
        }
        guard let lost else {
            throw .tablet(.failed(String(localized: "The tablet's note is not the backup after the restore.")))
        }
        if Self.sameBytes(pulled, current) { throw .tablet(lost) }
        try replace(copy, with: pulled)
        throw .unknown(edit: .restoreBackup(backup), readBack: true)
    }

    private static func sameBytes(_ one: URL, _ other: URL) -> Bool {
        FileManager.default.contentsEqual(
            atPath: one.path(percentEncoded: false), andPath: other.path(percentEncoded: false))
    }

    /// Puts `file` on the tablet as the new conflict note at `path`; a push whose answer was lost
    /// counts when the note is there with the file's bytes (#888).
    private func place(_ file: URL, at path: String, work: URL) async throws(WriteFailure) {
        do {
            try await tablet.push(file, to: path)
        } catch {
            let arrived = work.appending(path: "placed.note")
            guard error != .missing, (try? await tablet.pull(path, to: arrived)) != nil, Self.sameBytes(arrived, file)
            else { throw .tablet(error) }
        }
    }

    /// Keeps a backup of `current`, the tablet's note before the send, applies the operation and
    /// pulls the note back into `copy`, comparing the other pages.
    private func apply(_ operation: TabletOperation, retargeted: Bool, copy: URL, current: URL, work: URL)
        async throws(WriteFailure) -> SendResult
    {
        // A Mac-written edit waits while the note is open on the tablet: asked before the backup,
        // so each try while it waits keeps none (#316).
        if operation.route == .mac { try await refuseWhenOpen(operation.note) }
        let backup: URL
        do {
            backup = try backups.keep(current, for: operation.note)
        } catch {
            throw .backup(error.localizedDescription)
        }
        let doubt = EditInDoubt(operation: operation, retargeted: retargeted, backup: backup, step: .edit(operation))
        var beside: Set<Int> = []
        do throws(StepFailure) {
            switch operation.route {
            case .tablet: try await deliver(operation, on: operation.note, before: backup, work: work)
            case .mac: beside = try await writeOnMac(operation, from: current, to: operation.note, work: work)
            }
        } catch {
            throw await ended(error, doubt, copy: copy, work: work)
        }
        return try await readBack(doubt, beside: beside, copy: copy, work: work)
    }

    /// Applies `operations` in order to the conflict note `note`, which no one has open yet, each as
    /// an edit of its own. A failure names the note, which stays on the tablet either way.
    private func replay(_ operations: [TabletOperation], on note: String, work: URL) async throws(WriteFailure) {
        for operation in operations.map({ $0.renewed() }) {
            do throws(StepFailure) {
                switch operation.route {
                case .tablet: try await deliver(operation, on: note, before: nil, work: work)
                case .mac:
                    let local = work.appending(path: "conflict.note")
                    do throws(InkctlFailure) {
                        try await tablet.pull(note, to: local)
                    } catch {
                        throw .failed(.tablet(error))
                    }
                    _ = try await writeOnMac(operation, from: local, to: note, work: work)
                }
            } catch {
                guard case .failed(let failure) = error else {
                    throw .unknown(edit: operation.change, conflict: note, readBack: false)
                }
                throw .conflictNotApplied(note, reason: failure.reason)
            }
        }
    }

    /// Why an edit of `note` would wait, as the helper answers a question that writes nothing and
    /// keeps no backup (#695); nil when it answers, or fails another way the send then reports.
    public func holdReason(asking note: String) async -> HoldReason? {
        do {
            _ = try await openNote(note)
            return nil
        } catch {
            return error.hold
        }
    }

    /// Whether an edit that waits for `note` to close on the tablet still waits, asked without
    /// waking it, as the watch calls this every few seconds (#316): `.noteOpen` while the tablet
    /// shows that note, `.tabletAsleep` while it sleeps with a note on screen. Nil when it shows
    /// none or another note, or answers a failure the send then meets and reports.
    /// shortcut: a sleeping tablet with any note on screen holds the edit, as it is not woken to
    /// name the note; wake it to read the note if a hold for another note is reported.
    public func closeReason(of note: String) async -> HoldReason? {
        do {
            switch try await tablet.openNote(waking: false) {
            case .asleep: return .tabletAsleep
            case .note(let open) where Self.same(open, note): return .noteOpen
            case .noNote, .note: return nil
            }
        } catch {
            return WriteFailure.tablet(error).hold
        }
    }

    /// The Mac names a note relative to the shared storage and the tablet names it absolute, so
    /// both are compared in one spelling (#316).
    static func same(_ open: String, _ note: String) -> Bool {
        TabletCopyLocation.sharedPath(open) == TabletCopyLocation.sharedPath(note)
    }

    /// A Mac-written note is refused while the tablet has it open: the tablet's next save would
    /// write its own copy over it. The Mac names a note relative to the shared storage and the
    /// helper answers it absolute, so both are compared in one spelling (#316).
    private func refuseWhenOpen(_ note: String) async throws(WriteFailure) {
        let answer = try await openNote(note)
        if let open = answer.openNote, Self.same(open, note) {
            throw .openOnTablet
        }
    }

    /// The note the tablet has open, as its helper answers (#316).
    private func openNote(_ note: String) async throws(WriteFailure) -> EditAnswer {
        let probe = FileManager.default.temporaryDirectory.appending(path: "open-note-\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: probe) }
        do {
            try JSONEncoder().encode([HelperOperation.openNote]).write(to: probe)
        } catch {
            throw .macWrite(error.localizedDescription)
        }
        do {
            return try await tablet.edit(note: note, operations: probe)
        } catch {
            // A lost answer to a question leaves no doubt about the note, only how it was lost.
            if case .unanswered(let cause, _) = error { throw .tablet(cause) }
            throw .tablet(error)
        }
    }

    func makeWork() throws(WriteFailure) -> URL {
        let work = FileManager.default.temporaryDirectory.appending(path: "write-path-\(UUID().uuidString)")
        do {
            try FileManager.default.createDirectory(at: work, withIntermediateDirectories: true)
        } catch {
            throw .backup(error.localizedDescription)
        }
        return work
    }

    func replace(_ copy: URL, with pulled: URL) throws(WriteFailure) {
        do {
            _ = try FileManager.default.replaceItemAt(copy, withItemAt: pulled)
        } catch {
            throw .tablet(.failed(error.localizedDescription))
        }
    }
}

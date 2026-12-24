// The one write path (#313): every edit reaches the note through the tablet. In order: the
// operation's base must be the note it is sent to, a backup of that note is kept, the tablet
// applies the operation (or, for a page move, takes the Mac's bytes), the Mac pulls the note back,
// and the pages the edit did not touch are compared. A failure at any step leaves the Mac's copy as
// it was and keeps the backup; a lost answer is settled first (`WritePathDelivery.swift`, #888). When the tablet's note moved on since the edit was
// drawn, the edit is re-targeted at it, or kept in a conflict note beside it (#317).
import PortableFoundation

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
    case tablet(ConnectionFailure)
    /// The tablet refused `edit` after it wrote part of it, as its counts say (#470, #888). With `readBack`
    /// the Mac's copy holds the tablet's note; without it the copy is as it was before the send.
    case partlyWritten(ConnectionFailure, edit: TabletOperation.Change, readBack: Bool)
    /// The answer was lost and the tablet cannot be asked now, for this reason: the note may have the
    /// edit, so it is settled before anything else is sent, never sent again as it is (#888).
    case inDoubt(EditInDoubt, HoldReason)
    /// Nobody can say whether the note has `edit` (#888). With `readBack` the Mac's copy holds the
    /// tablet's note. `conflict` is the conflict note the edit was sent to instead, by its tablet path.
    case unknown(edit: TabletOperation.Change, conflict: String? = nil, readBack: Bool)
    /// The tablet's note changed where the edit was, so the edit went to this conflict note, by its
    /// tablet path, and the note keeps the tablet's changes (#317).
    case conflict(String)
    /// The tablet's note is not the one the undone edit left, or the Mac cannot tell, so the note
    /// without the edit went to this conflict note, by its tablet path, and the note stays (#889).
    case undoConflict(String)
    /// A Revert to Backup found the tablet's note changed, so the backup went to this conflict
    /// note, by its tablet path, and the note keeps the tablet's changes (#317).
    case restoreConflict(String)
    /// The note changed on the tablet, so this conflict note, by its tablet path, holds the base,
    /// but the edit could not be applied to it, for `reason` (#317). The note stays on the tablet.
    case conflictNotApplied(String, reason: String)

    /// The conflict note the failure left on the tablet, by its tablet path; nil with none.
    public var conflictNote: String? {
        switch self {
        case .conflict(let path), .undoConflict(let path), .restoreConflict(let path),
            .conflictNotApplied(let path, _):
            path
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

/// The tablet calls of the write path, which one adapter answers.
public protocol TabletConnection: NoteDestination {
    /// The note on the tablet's screen; with `waking` false a sleeping tablet stays asleep (#316).
    func openNote(waking: Bool) async throws(ConnectionFailure) -> OpenNote
    /// Applies the helper's operations, in a JSON file, to `note`. A failure says whether the note
    /// can have the edit: `refused` counts what it has, `unanswered` does not know, any other did not
    /// send it (#888).
    func edit(note: String, operations: URL) async throws(ConnectionFailure) -> EditAnswer
    /// What became of the edit sent by this key, asked after its answer was lost (#888).
    func result(of edit: EditKey) async throws(ConnectionFailure) -> EditState
    func pull(_ note: String, to destination: URL) async throws(ConnectionFailure)
    /// The tablet's page templates an added page may take, a read that changes nothing (#451).
    func templates() async throws(ConnectionFailure) -> [PageTemplateChoice]
}

/// What a send checked against the tablet's note did (#317).
public enum SendResult: Sendable, Equatable {
    /// The tablet's note took the edit, after a backup; `retargeted` when the note had moved on and
    /// the edit was aimed at its newer pages and elements. `notice` is what the person should know of it.
    /// `sent` is the edit as the tablet got it, which its undo is made from (#889).
    case applied(backup: URL, retargeted: Bool, notice: SendNotice? = nil, sent: TabletOperation)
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
    let tablet: any TabletConnection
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
        tablet: any TabletConnection,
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
        if let result = try await apply(operation, retargeted: false, copy: copy, current: copy, work: work) {
            return result
        }
        // The note is no longer the copy: the copy is still the base the edit was made on (#891).
        return try await send(operation, copy: copy, base: TabletBase(snapshot: copy))
    }

    /// How often an edit is aimed again at a note that changes while the Mac writes it (#891).
    private static let aims = 3

    /// Sends one operation after reading the tablet's note as it is now (#317). On the operation's
    /// own base it is sent as it is; on a newer note it is re-targeted from `base.snapshot`; when a
    /// target is not found exactly once, the snapshot goes beside the note as a conflict note
    /// and takes the edits of that base, and the tablet's note is left as the owner wrote it.
    public func send(_ operation: TabletOperation, copy: URL, base: TabletBase) async throws(WriteFailure)
        -> SendResult
    {
        for _ in 0..<Self.aims {
            if let result = try await aim(operation, copy: copy, base: base) { return result }
        }
        throw .staleBase
    }

    /// One try of `send(_:copy:base:)`; nil when the note changed between the read and the swap.
    private func aim(_ operation: TabletOperation, copy: URL, base: TabletBase) async throws(WriteFailure)
        -> SendResult?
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
        if case .restoreBackup(let backup, _) = operation.change {
            // A whole note never replaces a newer one (#889).
            let conflict = try await place(backup, beside: operation.note, for: operation.change, work: work)
            return .kept(conflict: conflict)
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
            // The pages as the edits of this base already sent left them, as the person saw them.
            let drawn = base.sentOnBase.reduce(try outline(snapshot)) { $0.moved(by: $1) }
            retargeted = operation.retargeted(base: drawn, current: try outline(current))
        } catch {
            throw .tablet(.failed(error.localizedDescription))
        }
        if let retargeted {
            return try await apply(retargeted, retargeted: true, copy: copy, current: current, work: work)
        }
        let conflict = try await place(snapshot, beside: operation.note, for: operation.change, work: work)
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
        let before: String
        let same: Bool
        do {
            before = try hash(current)
            same = try before == hash(copy)
        } catch {
            throw .tablet(.failed(error.localizedDescription))
        }
        if !same {
            let conflict = try await place(backup, beside: note, for: .restoreBackup(backup), work: work)
            throw .restoreConflict(conflict)
        }
        // Asked before the backup, so a refusal keeps none (#316).
        try await refuseWhenOpen(note)
        do {
            try backups.keep(copy, for: note)
        } catch {
            throw .backup(error.localizedDescription)
        }
        let restored: Bool
        do throws(StepFailure) {
            restored = try await replaceNote(note, with: backup, before: before, work: work)
        } catch {
            if case .failed(let failure) = error { throw failure }
            let read = (try? await pullInto(copy, note, work: work)) != nil
            throw .unknown(edit: .restoreBackup(backup), readBack: read)
        }
        // The owner wrote in the note while it was sent, so that ink stays (#891).
        if !restored {
            let conflict = try await place(backup, beside: note, for: .restoreBackup(backup), work: work)
            throw .restoreConflict(conflict)
        }
        let pulled = work.appending(path: "restored.note")
        do {
            try await tablet.pull(note, to: pulled)
        } catch {
            throw .unknown(edit: .restoreBackup(backup), readBack: false)
        }
        guard Self.sameBytes(pulled, backup) else {
            throw .tablet(.failed(String(localized: "The tablet's note is not the backup after the restore.")))
        }
        try replace(copy, with: pulled)
    }

    private static func sameBytes(_ one: URL, _ other: URL) -> Bool {
        FileManager.default.contentsEqual(
            atPath: one.path(percentEncoded: false), andPath: other.path(percentEncoded: false))
    }

    /// Puts `file` on the tablet as a new conflict note beside `note` and answers its path. A name that
    /// is taken stays as it is, and the next one is tried (#891). `change` is what the note is for.
    private func place(_ file: URL, beside note: String, for change: TabletOperation.Change, work: URL)
        async throws(WriteFailure) -> String
    {
        let date = now()
        for copy in 1...Self.aims {
            let path = ConflictName.path(for: note, at: date, copy: copy)
            do throws(StepFailure) {
                if try await replaceNote(path, with: file, before: nil, work: work) { return path }
            } catch {
                if case .failed(let failure) = error { throw failure }
                throw .unknown(edit: change, conflict: path, readBack: false)
            }
        }
        throw .staleBase
    }

    /// Keeps a backup of `current`, the tablet's note before the send, applies the operation and
    /// pulls the note back into `copy`, comparing the other pages. Nil when a note the Mac writes is
    /// no longer `current`, so nothing replaced it.
    private func apply(_ operation: TabletOperation, retargeted: Bool, copy: URL, current: URL, work: URL)
        async throws(WriteFailure) -> SendResult?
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
            if case .changed = error { return nil }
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
                case .mac: try await writeInConflictNote(operation, note, work: work)
                }
            } catch {
                guard case .failed(let failure) = error else {
                    throw .unknown(edit: operation.change, conflict: note, readBack: false)
                }
                throw .conflictNotApplied(note, reason: failure.reason)
            }
        }
    }

    /// Writes a route B operation in the conflict note `note`, read again when it changes meanwhile.
    private func writeInConflictNote(_ operation: TabletOperation, _ note: String, work: URL)
        async throws(StepFailure)
    {
        let local = work.appending(path: "conflict.note")
        for _ in 0..<Self.aims {
            do throws(ConnectionFailure) {
                try await tablet.pull(note, to: local)
            } catch {
                throw .failed(.tablet(error))
            }
            do throws(StepFailure) {
                _ = try await writeOnMac(operation, from: local, to: note, work: work)
                return
            } catch {
                guard case .changed = error else { throw error }
            }
        }
        throw .failed(.staleBase)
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

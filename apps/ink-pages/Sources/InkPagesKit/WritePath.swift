// The one write path (#313): every edit reaches the note through the tablet. In order: the
// operation's base must be the note it is sent to, a backup of that note is kept, the tablet
// applies the operation (or, for a page move, takes the Mac's bytes), the Mac pulls the note back,
// and every page the edit did not touch must have kept its bytes. A failure at any step leaves the
// Mac's copy as it was and keeps the backup. When the tablet's note moved on since the edit was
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
    /// The tablet refused `edit` after it wrote part of it, as its words say (#470). With `readBack`
    /// the Mac's copy holds the tablet's note; without it the copy is as it was before the send.
    case partlyWritten(InkctlFailure, edit: TabletOperation.Change, readBack: Bool)
    /// The pulled note changed pages the edit did not touch, by number from 1; `edit` names the
    /// edit that stopped, for the message (#512).
    case untouchedPagesChanged([Int], edit: TabletOperation.Change? = nil)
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
        case .staleBase, .openOnTablet, .noteGone, .copyNotRead, .backup, .macWrite, .tablet, .partlyWritten,
            .untouchedPagesChanged:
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
    /// Applies the helper's operations, in a JSON file, to `note`.
    func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer
    /// Replaces `note` with the Mac's file.
    func push(_ local: URL, to note: String) async throws(InkctlFailure)
    func pull(_ note: String, to destination: URL) async throws(InkctlFailure)
    /// The tablet's page templates an added page may take, a read that changes nothing (#451).
    func templates() async throws(InkctlFailure) -> [PageTemplateChoice]
}

/// What a send checked against the tablet's note did (#317).
public enum SendResult: Sendable, Equatable {
    /// The tablet's note took the edit, after a backup; `retargeted` when the note had moved on and
    /// the edit was aimed at its newer pages and elements.
    case applied(backup: URL, retargeted: Bool)
    /// The edit could not be aimed at the newer note, so it went to this conflict note, by its
    /// tablet path; the note itself is untouched.
    case kept(conflict: String)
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
    /// the tablet saved it. Answers the backup kept before the send.
    @discardableResult
    public func send(_ operation: TabletOperation, copy: URL) async throws(WriteFailure) -> URL {
        let found: String
        do {
            found = try hash(copy)
        } catch {
            throw .backup(error.localizedDescription)
        }
        if let refusal = operation.refusal(onBase: found) { throw refusal }
        let work = try makeWork()
        defer { try? FileManager.default.removeItem(at: work) }
        return try await apply(operation, copy: copy, current: copy, work: work)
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
            return .applied(
                backup: try await apply(operation, copy: copy, current: current, work: work), retargeted: false)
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
            return .applied(
                backup: try await apply(retargeted, copy: copy, current: current, work: work), retargeted: true)
        }
        let conflict = ConflictName.path(for: operation.note, at: now())
        do {
            _ = try await tablet.push(snapshot, to: conflict)
        } catch {
            throw .tablet(error)
        }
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
            do {
                _ = try await tablet.push(backup, to: conflict)
            } catch {
                throw .tablet(error)
            }
            throw .restoreConflict(conflict)
        }
        // Asked before the backup, so a refusal keeps none (#316).
        try await refuseWhenOpen(note)
        do {
            try backups.keep(copy, for: note)
        } catch {
            throw .backup(error.localizedDescription)
        }
        do {
            _ = try await tablet.push(backup, to: note)
        } catch {
            throw .tablet(error)
        }
        let pulled = work.appending(path: "restored.note")
        do {
            _ = try await tablet.pull(note, to: pulled)
        } catch {
            throw .tablet(error)
        }
        guard
            FileManager.default.contentsEqual(
                atPath: pulled.path(percentEncoded: false), andPath: backup.path(percentEncoded: false))
        else {
            throw .tablet(.failed(String(localized: "The tablet's note is not the backup after the restore.")))
        }
        try replace(copy, with: pulled)
    }

    /// Keeps a backup of `current`, the tablet's note before the send, applies the operation and
    /// pulls the note back into `copy`, checking that no other page changed.
    private func apply(_ operation: TabletOperation, copy: URL, current: URL, work: URL) async throws(WriteFailure)
        -> URL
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
        var edited = operation.editedPages
        switch operation.route {
        case .tablet:
            do throws(WriteFailure) {
                try await edit(operation, on: operation.note, work: work)
            } catch {
                // A refusal after earlier operations were written leaves them on the tablet: the
                // copy takes the tablet's note, so the editor keeps them and drops the rest (#470).
                // A read back that fails still names the refusal, never a lost connection, so the
                // edit is not sent again over the part the tablet kept.
                guard case .tablet(let failure) = error, failure.namesWrittenOperations else { throw error }
                let readBack: Bool
                do {
                    try await pullAndCheck(
                        operation.note, into: copy, before: current, edited: edited, change: operation.change,
                        work: work)
                    readBack = true
                } catch {
                    readBack = false
                }
                throw .partlyWritten(failure, edit: operation.change, readBack: readBack)
            }
        case .mac:
            edited.formUnion(try await writeOnMac(operation, from: current, to: operation.note, work: work))
        }
        try await pullAndCheck(
            operation.note, into: copy, before: current, edited: edited, change: operation.change, work: work)
        return backup
    }

    /// Applies `operations` in order to the conflict note `note`, which no one has open yet. A
    /// failure names the note, which stays on the tablet either way.
    private func replay(_ operations: [TabletOperation], on note: String, work: URL) async throws(WriteFailure) {
        do {
            try await applyInOrder(operations, on: note, work: work)
        } catch {
            throw .conflictNotApplied(note, reason: error.reason)
        }
    }

    private func applyInOrder(_ operations: [TabletOperation], on note: String, work: URL) async throws(WriteFailure) {
        for operation in operations {
            switch operation.route {
            case .tablet:
                try await edit(operation, on: note, work: work)
            case .mac:
                let local = work.appending(path: "conflict.note")
                try? FileManager.default.removeItem(at: local)
                do {
                    _ = try await tablet.pull(note, to: local)
                } catch {
                    throw .tablet(error)
                }
                _ = try await writeOnMac(operation, from: local, to: note, work: work)
            }
        }
    }

    /// Writes a route B operation over `source`, the tablet's note as it is now, and pushes it. A
    /// template change to a template no other page of the note stores first has the helper add a
    /// scratch page on it at the end, so the note stores its background; the Mac's bytes point the
    /// pages at it and leave the scratch page out (#337, measured on the Manta on 2026-11-27).
    /// Answers the pages besides the operation's own that the tablet may have saved: the last page,
    /// beside the scratch page.
    private func writeOnMac(_ operation: TabletOperation, from source: URL, to note: String, work: URL)
        async throws(WriteFailure) -> Set<Int>
    {
        guard case .changeTemplate(let pages, let template, _) = operation.change else {
            try await pushMacBytes(operation, from: source, to: note, work: work)
            return []
        }
        let pagesNow: [NoteOutline.Page]
        do {
            pagesNow = try outline(source).pages
        } catch {
            throw .macWrite(error.localizedDescription)
        }
        let choice = PageTemplateChoice.of(value: template)
        let stored = pagesNow.indices.contains { place in
            !pages.contains(place) && pagesNow[place].style.map(choice.matches(style:)) == true
        }
        if stored {
            try await pushMacBytes(operation, from: source, to: note, work: work)
            return []
        }
        let end = pagesNow.count
        let scratch = TabletOperation(
            note: note, baseHash: operation.baseHash, page: end, change: .insertPage(template: template))
        try await edit(scratch, on: note, work: work)
        let withScratch = work.appending(path: "scratch.note")
        let marked = TabletOperation(
            note: operation.note, baseHash: operation.baseHash, page: operation.page,
            change: .changeTemplate(pages: pages, template: template, scratchAdded: true))
        do throws(WriteFailure) {
            do {
                _ = try await tablet.pull(note, to: withScratch)
            } catch {
                throw WriteFailure.tablet(error)
            }
            try await pushMacBytes(marked, from: withScratch, to: note, work: work)
        } catch {
            // The scratch page never stays in the owner's note: the helper takes it out again.
            try? await edit(
                TabletOperation(note: note, baseHash: operation.baseHash, page: end, change: .removePages([end])),
                on: note, work: work)
            throw error
        }
        return end > 0 ? [end - 1] : []
    }

    private func edit(_ operation: TabletOperation, on note: String, work: URL) async throws(WriteFailure) {
        let file = work.appending(path: "operations.json")
        do {
            try JSONEncoder().encode(operation.helperOperations).write(to: file)
        } catch {
            throw .macWrite(error.localizedDescription)
        }
        do {
            _ = try await tablet.edit(note: note, operations: file)
        } catch {
            throw .tablet(error)
        }
    }

    private func pushMacBytes(_ operation: TabletOperation, from source: URL, to note: String, work: URL)
        async throws(WriteFailure)
    {
        let file = work.appending(path: "written.note")
        do {
            try macWrite(operation, source).write(to: file)
        } catch {
            throw .macWrite(error.localizedDescription)
        }
        do {
            _ = try await tablet.push(file, to: note)
        } catch {
            throw .tablet(error)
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
            throw .tablet(error)
        }
    }

    private func pullAndCheck(
        _ note: String, into copy: URL, before: URL, edited: Set<Int>, change: TabletOperation.Change, work: URL
    )
        async throws(WriteFailure)
    {
        let pulled = work.appending(path: "pulled.note")
        do {
            _ = try await tablet.pull(note, to: pulled)
        } catch {
            throw .tablet(error)
        }
        let stray: [Int]
        do {
            stray = try untouchedChanged(before, pulled, edited)
        } catch {
            throw .tablet(.failed(error.localizedDescription))
        }
        if !stray.isEmpty { throw .untouchedPagesChanged(stray, edit: change) }
        try replace(copy, with: pulled)
    }

    private func makeWork() throws(WriteFailure) -> URL {
        let work = FileManager.default.temporaryDirectory.appending(path: "write-path-\(UUID().uuidString)")
        do {
            try FileManager.default.createDirectory(at: work, withIntermediateDirectories: true)
        } catch {
            throw .backup(error.localizedDescription)
        }
        return work
    }

    private func replace(_ copy: URL, with pulled: URL) throws(WriteFailure) {
        do {
            _ = try FileManager.default.replaceItemAt(copy, withItemAt: pulled)
        } catch {
            throw .tablet(.failed(error.localizedDescription))
        }
    }
}

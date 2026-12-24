// Edit without waiting (#314): the Mac draws each edit at once and the tablet catches up in the
// background. A run of edits on the same elements, such as arrow-key nudges, becomes one request
// when the run ends; a refused edit gives back what the editor draws to take it back, with a plain
// message; after a send only the edited page is drawn again. Operations carry element numbers and
// rects from the Mac's own copy, never a read of a page on the tablet.
import PortableFoundation

/// A queued edit: its operation, and what the editor draws to take it back when the tablet refuses.
public struct QueuedEdit<Undo: Sendable & Equatable>: Sendable, Equatable {
    public internal(set) var operation: TabletOperation
    public let undo: Undo
    /// The edit that this one takes back, by its undo: without that edit in the note, this one would
    /// change something else, so it is never sent (#888). It is aimed at the note that edit left (#889).
    public var after: Undo?
    /// It does an undone edit again: what it takes back is an Undo.
    public var redoes = false
    /// When the edit joined the queue, for the send's timing (#530); not part of its identity.
    public var queued: ContinuousClock.Instant = .now

    public static func == (left: Self, right: Self) -> Bool {
        left.operation == right.operation && left.undo == right.undo
    }

    /// The same edit, drawn on the copy of hash `base`.
    func rebased(on base: String) -> Self {
        var moved = self
        moved.operation = operation.based(on: base)
        return moved
    }
}

/// Why queued edits wait on the Mac instead of being taken back: no edit reached the tablet.
public enum HoldReason: Sendable, Equatable {
    /// The route to the tablet went away (#520).
    case unreachable
    /// Send & Insert, which applies the edits, is turned off on the tablet (#695).
    case helperOff
    /// The note is open on the tablet, whose next save would undo an edit the Mac writes whole: a
    /// page move or a template change waits until it is closed there (#316).
    case noteOpen
    /// The tablet sleeps with a note on screen, which the Mac does not wake to name: a `.noteOpen`
    /// edit waits until the tablet is awake and shows another note or none (#316).
    case tabletAsleep
    /// The tablet has no note at this path: it was moved or deleted there, and the edits stay drawn
    /// for Save a Copy… (#896).
    case noteGone
}

/// What the editor does after the tablet answers.
public enum SendOutcome<Undo: Sendable & Equatable>: Sendable, Equatable {
    /// The edit left the queue for the tablet: an undo can no longer drop it.
    case started(Undo)
    /// The tablet applied the edit: draw these pages again, from 0; nil when pages were added,
    /// removed or moved: all of them.
    /// `notice` is what the person should know of it (#888).
    case applied(Undo, redraw: Set<Int>?, backup: URL, notice: String? = nil)
    /// Draw `undo` to take the edit back, and show `message`; `conflict` names the conflict note
    /// the edit went to instead, by its tablet path, so the bar can open it (#475); `keptPart`
    /// says the tablet kept part of the edit before it stopped (#470).
    case refused(undo: Undo, message: String, conflict: String? = nil, keptPart: Bool = false)
    /// The edits cannot reach the tablet's note: none is taken back, and these many wait on the Mac
    /// until `resume` sends them in order (#520, #695).
    case held(waiting: Int, reason: HoldReason = .unreachable)
    /// The edit's answer was lost and the tablet cannot be asked: the note may have it. It is settled
    /// before any other edit is sent, and waits, counted in `held`, until then (#888).
    case inDoubt(Undo)
    /// Nobody can say whether the note has the edit (#888): it is neither done nor taken back. Show
    /// `message` and draw the Mac's copy again; `conflict` is as in `refused`.
    case unknown(Undo, message: String, conflict: String? = nil)
    /// The edit took back one that the note does not have for certain, so it was not sent (#888).
    case dropped(Undo)
    /// An edit and the one that took it back ended before either had to reach the tablet (#889).
    case cancelled([Undo])
}

/// The queue between the editor and the write path; pure, so the sender's rules are tested alone.
public struct EditQueue<Undo: Sendable & Equatable>: Sendable, Equatable {
    public private(set) var waiting: [QueuedEdit<Undo>] = []
    /// The open run: its edit so far, joined from each nudge.
    public private(set) var run: QueuedEdit<Undo>?

    public init() {}

    /// The editor drew an edit, sent as it is; `after` is the edit on its way that it takes back.
    public mutating func drew(_ operation: TabletOperation, undo: Undo, after: Undo? = nil, redoes: Bool = false) {
        endRun()
        waiting.append(QueuedEdit(operation: operation, undo: undo, after: after, redoes: redoes))
    }

    /// The editor drew one step of a run, such as a nudge: it joins the open run when both place
    /// the same elements of the same page, keeping the run's first base and undo and the newest
    /// rects; else it ends the open run and starts its own.
    public mutating func nudged(_ operation: TabletOperation, undo: Undo) {
        if let open = run, Self.sameTargets(open.operation, operation) {
            run = QueuedEdit(
                operation: TabletOperation(
                    note: open.operation.note, baseHash: open.operation.baseHash, page: open.operation.page,
                    change: operation.change, key: open.operation.key),
                undo: open.undo)
            return
        }
        endRun()
        run = QueuedEdit(operation: operation, undo: undo)
    }

    /// The run ended, on the key's release or a quiet moment: its one edit is queued.
    public mutating func endRun() {
        guard var open = run else { return }
        open.queued = .now
        waiting.append(open)
        run = nil
    }

    /// Takes a waiting edit off the queue, as an undo of an edit never sent: false when it is not
    /// waiting, as it left for the tablet. The open run is never dropped: it ends first.
    public mutating func drop(_ undo: Undo) -> Bool { take(undo) != nil }

    /// `drop`, answering the edit taken off; nil when it was not waiting.
    mutating func take(_ undo: Undo) -> QueuedEdit<Undo>? {
        endRun()
        guard let index = waiting.firstIndex(where: { $0.undo == undo }) else { return nil }
        return waiting.remove(at: index)
    }

    /// The edits waiting, with the open run.
    public var count: Int { waiting.count + (run == nil ? 0 : 1) }

    /// Puts an edit that could not leave back at the head of the queue, to be sent first (#520).
    public mutating func putBack(_ edit: QueuedEdit<Undo>) {
        waiting.insert(edit, at: 0)
    }

    /// Takes every edit off the queue, the open run too, oldest first.
    public mutating func takeAll() -> [QueuedEdit<Undo>] {
        endRun()
        defer { waiting = [] }
        return waiting
    }

    /// Takes the edits that take back `undo` off the queue, as the note does not have it for certain.
    public mutating func takeAll(after undo: Undo) -> [Undo] {
        defer { waiting.removeAll { $0.after == undo } }
        return waiting.filter { $0.after == undo }.map(\.undo)
    }

    /// The next edit to send, taken off the queue.
    public mutating func next() -> QueuedEdit<Undo>? {
        waiting.isEmpty ? nil : waiting.removeFirst()
    }

    /// The write path applied an edit and the Mac's copy went from `old` to `new`: every queued
    /// edit drawn on `old` is now on `new`. A copy changed by anything else keeps the old base, and
    /// the write path refuses it.
    public mutating func rebase(from old: String, to new: String) {
        waiting = waiting.map { edit in
            guard edit.operation.baseHash == old else { return edit }
            return edit.rebased(on: new)
        }
        if let open = run, open.operation.baseHash == old { run = open.rebased(on: new) }
    }

    /// The bases the waiting edits and the open run were made on.
    public var bases: Set<String> {
        Set((waiting + (run.map { [$0] } ?? [])).map(\.operation.baseHash))
    }

    /// Two placements of the same elements on the same page of the same note.
    static func sameTargets(_ first: TabletOperation, _ second: TabletOperation) -> Bool {
        guard first.note == second.note, first.page == second.page,
            case .placeElements(let old) = first.change, case .placeElements(let new) = second.change
        else { return false }
        return old.map(\.number) == new.map(\.number)
    }
}

/// The pages to draw again after an operation applied, from 0; nil for all of them.
public func pagesToRedraw(after operation: TabletOperation) -> Set<Int>? {
    switch operation.change {
    case .movePage, .insertPage, .removePages, .restoreBackup: nil
    default: [operation.page]
    }
}

extension WriteFailure {
    /// Why the edit waits instead of being taken back: it did not reach the tablet's note (#520,
    /// #695). Nil for every other failure, which is the tablet's answer to that edit.
    public var hold: HoldReason? {
        switch self {
        case .tablet(.notConnected): .unreachable
        case .tablet(.helperOff): .helperOff
        case .openOnTablet: .noteOpen
        case .noteGone: .noteGone
        default: nil
        }
    }

    /// The plain message the editor shows when it takes an edit back.
    public var message: String {
        switch self {
        case .staleBase:
            String(
                localized: "The note changed on the tablet, so this edit was taken back. Make it again on the new copy."
            )
        case .openOnTablet:
            String(
                localized:
                    "The note is open on the tablet, so this edit was taken back. Close the note there and try again.")
        case .noteGone:
            String(localized: "The note is not on the tablet, so this edit was taken back.")
        case .copyNotRead:
            String(
                localized:
                    "The Mac could not read its copy of the note, so this edit was taken back. Open the note from the tablet again."
            )
        case .backup(let reason):
            String(localized: "No backup could be kept, so this edit was taken back: \(reason)")
        case .macWrite(let reason):
            String(localized: "The Mac could not write this edit, so it was taken back: \(reason)")
        case .partlyWritten(let failure, let edit, let readBack):
            Self.partlyWritten(failure, edit: edit, readBack: readBack)
        case .tablet(let failure):
            String(localized: "The tablet did not apply this edit, so it was taken back: \(failure.words)")
        case .inDoubt(let doubt, _): Self.unknown(doubt.operation.change, conflict: nil, readBack: false)
        case .unknown(let edit, let conflict, let readBack):
            Self.unknown(edit, conflict: conflict, readBack: readBack)
        case .conflict(let path):
            String(
                localized:
                    "The note changed on the tablet, so this edit was saved in a new note beside it: “\(Self.name(path))”."
            )
        case .undoConflict(let path):
            String(
                localized:
                    "Undo changed nothing, because the note may have changed on the tablet since this edit. The note from before this edit was saved beside it: “\(Self.name(path))”."
            )
        case .restoreConflict(let path):
            String(
                localized:
                    "The note changed on the tablet, so the backup was saved in a new note beside it: “\(Self.name(path))”."
            )
        case .conflictNotApplied(let path, let reason):
            String(
                localized:
                    "The note changed on the tablet, so a new note was made beside it: “\(Self.name(path))”. This edit could not be applied there, so it was taken back: \(reason)"
            )
        }
    }

    /// The failure's own words, without the editor's sentence around them.
    var reason: String {
        switch self {
        case .tablet(let failure), .partlyWritten(let failure, _, _): failure.words
        case .backup(let reason), .macWrite(let reason): reason
        case .staleBase, .openOnTablet, .noteGone, .copyNotRead, .inDoubt, .unknown, .conflict, .undoConflict,
            .restoreConflict, .conflictNotApplied:
            message
        }
    }
}

extension WriteFailure {
    /// An edit whose end nobody knows (#888): the message names the edit, says what the page shows,
    /// and leaves the choice to make it again to the person who can see the note.
    static func unknown(_ edit: TabletOperation.Change, conflict: String?, readBack: Bool) -> String {
        if let conflict {
            return String(
                localized:
                    "The note changed on the tablet, so a new note was made beside it: “\(name(conflict))”. The tablet did not say whether this edit arrived there. Check that note on the tablet."
            )
        }
        return readBack
            ? String(
                localized:
                    "\(edit.words): the tablet did not say whether this edit arrived. The page now shows the tablet's note. Check it, and make the edit again if it is missing."
            )
            : String(
                localized:
                    "\(edit.words): the tablet did not say whether this edit arrived, and the Mac could not read the note back. Check the note on the tablet."
            )
    }

    /// A send the tablet stopped after it wrote part of the edit (#470): nothing was taken back, so
    /// the message names the way back, and says when the Mac could not read the note back.
    static func partlyWritten(_ failure: ConnectionFailure, edit: TabletOperation.Change, readBack: Bool) -> String {
        readBack
            ? String(
                localized:
                    "\(edit.words) stopped partway: the tablet kept part of it, and the note shows that part. To go back, choose File › Revert to Backup. The tablet said: \(failure.words)"
            )
            : String(
                localized:
                    "\(edit.words) stopped partway, and the Mac could not read the note back. Check the note on the tablet. The tablet said: \(failure.words)"
            )
    }

    /// The Mac could not read its copy again after a send, so the page may not be the tablet's
    /// note (#470 audit). It replaces the send's own message, which would say the opposite.
    public static let copyUnreadable = String(
        localized:
            "The Mac could not read the note again after this send, so the page may not show the tablet's note. Check the note on the tablet."
    )

    /// A note's name as the tablet lists it: its file name without `.note`.
    static func name(_ path: String) -> String {
        URL(filePath: path).deletingPathExtension().lastPathComponent
    }
}

extension SendNotice {
    /// The plain words the editor shows; the edit is done and stays (#888).
    public var message: String {
        switch self {
        case .otherPages(let pages, let edit):
            let named =
                pages.count == 1
                ? String(localized: "page \(pages[0])")
                : String(localized: "pages \(pages.map(String.init).joined(separator: ", "))")
            return String(
                localized:
                    "\(edit.words) is done. The tablet also changed \(named), which this edit does not touch. Check \(named)."
            )
        case .notReadBack(let edit):
            return String(
                localized:
                    "\(edit.words) is done on the tablet, but the Mac could not read the note back, so the page does not show it. Open the note from the tablet again."
            )
        }
    }
}

extension EditRefusal {
    /// The refusal of an edit whose own words were lost with its answer.
    var words: String { String(localized: "Import & Export refused the edit (\(name)).") }
}

extension TabletOperation.Change {
    /// The edit in the person's words, as the start of a sentence (#512).
    public var words: String {
        switch self {
        case .movePage: String(localized: "Moving the page")
        case .insertText: String(localized: "Adding the text box")
        case .insertPicture: String(localized: "Adding the image")
        case .insertElements: String(localized: "Pasting")
        case .placeElements: String(localized: "Moving the selection")
        case .transformElements: String(localized: "Changing the selection")
        case .deleteElements: String(localized: "Deleting the selection")
        case .setHeading: String(localized: "Making the Heading")
        case .restyleElements, .replaceElements: String(localized: "Restyling the selection")
        case .editText: String(localized: "Editing the text box")
        case .insertPage: String(localized: "Adding a page")
        case .removePages: String(localized: "Deleting the pages")
        case .changeTemplate: String(localized: "Changing the template")
        case .insertKeyword: String(localized: "Adding the keyword")
        case .deleteKeyword: String(localized: "Removing the keyword")
        case .restoreBackup: String(localized: "Putting back the backup")
        }
    }
}

extension ConnectionFailure {
    /// inkctl's own words, or what the app knows of the failure.
    public var words: String {
        switch self {
        case .missing: String(localized: "This beta cannot connect to a tablet on this Mac yet.")
        case .notConnected(let text), .notFound(let text), .failed(let text), .refused(_, let text): text
        case .unanswered(let failure, _): failure.words
        case .cancelled: String(localized: "the send was canceled.")
        case .helperOff:
            String(
                localized:
                    "Import & Export is turned off on the tablet. Turn it on in the tablet's Settings › Apps › Plugins, then try again."
            )
        }
    }
}

/// Sends the queue in the background, one edit at a time, and tells the editor each outcome.
public actor BackgroundSender<Undo: Sendable & Equatable> {
    let path: WritePath
    let copy: URL
    let outcome: @Sendable (SendOutcome<Undo>) -> Void
    var queue = EditQueue<Undo>()
    var sending = false
    /// Why the queue waits for `resume`, nil while it sends (#520, #695).
    var held: HoldReason?
    /// The edit the tablet may have, out of the queue, so nothing joins, drops or overtakes it until
    /// it is settled (#888). The queue is held while it stands.
    var doubted: (edit: QueuedEdit<Undo>, doubt: EditInDoubt)?
    /// The edits that ended and are not in the note for certain: one that takes such an edit back can
    /// still be on its way to the queue (#888).
    var missed: [Undo] = []
    /// The copy is the tablet's note, as this run's last send pulled it.
    var pulled = false
    /// A `resume` is asking whether the helper answers.
    var asking = false
    /// The Mac's copy as each queued edit saw it, by base hash (#317).
    let snapshots: BaseSnapshots
    /// Per base: the edits re-targeted at a newer note and applied, in order.
    var sentOnBase: [String: [TabletOperation]] = [:]
    /// Per base: the conflict note its edits go to, once one was made.
    var conflicts: [String: String] = [:]
    /// What each Undo and Redo is aimed at (#889).
    var lineage = UndoLineage<Undo>()
    /// What each send's timing goes to: the app's log, unless a test reads it (#530).
    let timing: @Sendable (SendTiming) -> Void

    public init(
        path: WritePath, copy: URL,
        snapshots: BaseSnapshots = BaseSnapshots(
            folder: FileManager.default.temporaryDirectory.appending(path: "base-snapshots-\(UUID().uuidString)")),
        timing: @escaping @Sendable (SendTiming) -> Void = logSendTiming,
        outcome: @escaping @Sendable (SendOutcome<Undo>) -> Void
    ) {
        self.path = path
        self.copy = copy
        self.snapshots = snapshots
        self.timing = timing
        self.outcome = outcome
    }

    /// The time since `started` on the timed tablet's clock.
    func since(_ started: ContinuousClock.Instant) -> Duration {
        path.timed.now() - started
    }

    deinit {
        snapshots.removeAll()
    }

    /// The base of an edit drawn now: the hash of the Mac's copy, which is kept aside so the edit
    /// can be re-targeted if the tablet's note moves on before it is sent (#317). An unreadable
    /// copy gives a base no copy has, so the write path refuses the edit.
    public func base() -> String {
        (try? snapshots.keep(copy, hash: path.hash)) ?? ""
    }

    /// The editor drew an edit, which `make` builds for the base it is drawn on. The base is read in
    /// the same step that queues the edit: read before, a send that ends in between moves the queue to
    /// the new base without it, and a page move is then refused as made on an older copy (#888).
    public func drew(
        undo: Undo, after: Undo? = nil, nudge: Bool = false, make: @Sendable (_ base: String) -> TabletOperation?
    ) async {
        guard let operation = make(base()) else { return }
        if nudge {
            nudged(operation, undo: undo)
        } else {
            await drew(operation, undo: undo, after: after)
        }
    }

    /// `after` is the edit on its way that this one takes back, if any (#888).
    public func drew(_ operation: TabletOperation, undo: Undo, after: Undo? = nil, redoes: Bool = false) async {
        if let after, missed.contains(after) {
            outcome(.dropped(undo))
            return
        }
        queue.drew(operation, undo: undo, after: after, redoes: redoes)
        await drain()
    }

    /// Sends the held edits, in order (#520). With the helper off, it first asks whether it answers,
    /// as each send keeps a backup first and the watch calls this every few seconds (#695). With the
    /// note open on the tablet, it first asks whether it is still open, never waking the tablet (#316).
    public func resume() async {
        guard let reason = held, !asking else { return }
        let first = doubted?.edit ?? queue.waiting.first
        if reason != .unreachable, reason != .noteGone, let note = first?.operation.note {
            asking = true
            let closing = reason == .noteOpen || reason == .tabletAsleep
            let still = closing ? await path.closeReason(of: note) : await path.holdReason(asking: note)
            asking = false
            // Dropped while the question ran.
            guard held != nil else { return }
            if let still {
                held = still
                outcome(.held(waiting: waiting, reason: still))
                return
            }
        }
        held = nil
        await drain()
    }

    /// Takes every waiting edit off the queue, newest first, for the editor to take back: the
    /// person dropped the edits held for the tablet (#520). An edit in doubt cannot be taken back, as
    /// the note may have it: it ends `unknown` (#888).
    public func dropAll() -> (waiting: [Undo], unknown: SendOutcome<Undo>?) {
        held = nil
        var unknown: SendOutcome<Undo>?
        if let (edit, doubt) = doubted {
            doubted = nil
            let failure = WriteFailure.unknown(edit: doubt.operation.change, readBack: false)
            unknown = .unknown(edit.undo, message: failure.message)
            miss(edit.undo)
        }
        return (queue.takeAll().map(\.undo).reversed(), unknown)
    }

    public func nudged(_ operation: TabletOperation, undo: Undo) {
        queue.nudged(operation, undo: undo)
    }

    public func endRun() async {
        queue.endRun()
        await drain()
    }

    /// Drops a waiting edit: false when it already left for the tablet.
    public func drop(_ undo: Undo) -> Bool {
        queue.drop(undo)
    }

    /// The edits waiting, with the one in doubt.
    var waiting: Int { queue.count + (doubted == nil ? 0 : 1) }

    /// Sends until the queue is empty, once the edit in doubt is settled; a second call while one
    /// sends returns at once. While held, it only tells the editor how many edits wait (#520).
    func drain() async {
        if let held {
            outcome(.held(waiting: waiting, reason: held))
            return
        }
        guard !sending else { return }
        sending = true
        defer { sending = false }
        // shortcut: the tablet's note is read before a send only when it can have moved on: for the
        // first send after the queue was idle, and for an edit on another base than the copy. A
        // send in a run trusts the note the run just pulled, which saves about 1 s a send (#317);
        // upgrade to the live watch's save signal (#315) once it reaches the sender.
        pulled = false
        guard await settleDoubt() else { return }
        while let next = queue.next() {
            guard let edit = aim(next) else {
                outcome(.dropped(next.undo))
                continue
            }
            outcome(.started(edit.undo))
            let started = path.timed.now()
            _ = path.timed.take()
            defer {
                timing(SendTiming(waited: started - edit.queued, steps: path.timed.take(), total: since(started)))
            }
            let operation = edit.operation
            do {
                if pulled, (try? path.hash(copy)) == operation.baseHash {
                    finish(edit, try await path.send(operation, copy: copy))
                } else {
                    finish(edit, try await path.send(operation, copy: copy, base: tabletBase(of: edit)))
                }
            } catch {
                guard stopped(edit, error) else { return }
            }
        }
        forget()
    }

    /// Asks what became of the edit in doubt before anything else is sent (#888): an edit the note
    /// does not have goes first in the queue again. False while the tablet still cannot say.
    private func settleDoubt() async -> Bool {
        guard let (edit, doubt) = doubted else { return true }
        do {
            let settled = try await path.settle(doubt, copy: copy)
            // Dropped while the tablet was asked: the editor already said it is unknown.
            let dropped = doubted == nil
            doubted = nil
            switch settled {
            case .applied(let result): finish(edit, result)
            case .notApplied(let key):
                guard !dropped else { return true }
                var again = edit
                again.operation = edit.operation.renewed(as: key)
                putBack(again)
            }
            return true
        } catch {
            guard doubted != nil else { return true }
            doubted = nil
            return stopped(edit, error)
        }
    }

    /// The note, or the conflict note beside it, took the edit.
    private func finish(_ edit: QueuedEdit<Undo>, _ result: SendResult) {
        let operation = edit.operation
        switch result {
        case .applied(let backup, let retargeted, let notice, let sent):
            let readBack = if case .notReadBack = notice { false } else { true }
            pulled = readBack
            // Read whatever the edit was aimed at: its undo is aimed at this note (#889).
            let new = readBack ? try? snapshots.keep(copy, hash: path.hash) : nil
            if retargeted || !readBack {
                // The edits behind keep their base, so each is re-targeted from it too.
                sentOnBase[operation.baseHash, default: []].append(operation)
            }
            // The note the tablet really had: an edit drawn on it since is on the new one.
            let before = retargeted ? (try? path.hash(backup)) ?? "" : operation.baseHash
            if let new { queue.rebase(from: before, to: new) }
            lineage.applied(
                edit, sent: sent, backup: backup, before: before, after: new, exact: !retargeted && notice == nil)
            let redraw = retargeted || notice != nil ? nil : pagesToRedraw(after: operation)
            outcome(.applied(edit.undo, redraw: redraw, backup: backup, notice: notice?.message))
        case .kept(let conflict):
            let failure: WriteFailure
            if edit.after == nil {
                conflicts[operation.baseHash] = conflict
                failure = .conflict(conflict)
            } else {
                failure = edit.redoes ? .conflict(conflict) : .undoConflict(conflict)
            }
            outcome(.refused(undo: edit.undo, message: failure.message, conflict: conflict))
            miss(edit.undo)
        }
    }

    /// The send stopped: true when the next edit can go, false when the queue is held.
    private func stopped(_ edit: QueuedEdit<Undo>, _ error: WriteFailure) -> Bool {
        if case .inDoubt(let doubt, let reason) = error {
            doubted = (edit, doubt)
            held = reason
            outcome(.inDoubt(edit.undo))
            outcome(.held(waiting: waiting, reason: reason))
            return false
        }
        if let reason = error.hold {
            putBack(edit)
            held = reason
            outcome(.held(waiting: waiting, reason: reason))
            return false
        }
        // What the tablet wrote, if anything, is in the copy only when it could be read back.
        pulled = false
        // A conflict note made before the failure stays on the tablet: later edits on that
        // base join it, and the refusal names it (#317).
        let conflict = error.conflictNote
        if let conflict, edit.after == nil { conflicts[edit.operation.baseHash] = conflict }
        if case .unknown = error {
            outcome(.unknown(edit.undo, message: error.message, conflict: conflict))
        } else {
            outcome(
                .refused(undo: edit.undo, message: error.message, conflict: conflict, keptPart: error.keptPart))
        }
        miss(edit.undo)
        return true
    }

    /// The note does not have `undo` for certain, so nothing that takes it back is sent: its inverse
    /// would remove a page or move elements the edit never touched (#888).
    private func miss(_ undo: Undo) {
        missed.append(undo)
        for dropped in queue.takeAll(after: undo) {
            outcome(.dropped(dropped))
            miss(dropped)
        }
    }

    /// With the queue empty, keeps only what an edit can still name: the bases of the open run, of the
    /// copy as it is now, and of the newest edits Undo and Redo may take back (#889).
    func forget() {
        var kept = queue.bases.union(lineage.bases)
        if let now = try? path.hash(copy) { kept.insert(now) }
        snapshots.drop(except: kept)
        sentOnBase = sentOnBase.filter { kept.contains($0.key) }
        conflicts = conflicts.filter { kept.contains($0.key) }
    }
}

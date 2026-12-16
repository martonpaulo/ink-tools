import CryptoKit
import Foundation
import InkPagesKit
import NoteFormat
import Observation
import SwiftUI
import os

/// Each send's timing in the unified log at the notice level, which `log show` reads with no flag:
/// `log show --last 5m --predicate 'eventMessage BEGINSWITH "Ink Pages send:"'` (#530).
nonisolated enum SendLog {
    static let logger = Logger(subsystem: "com.martonpaulo.inktools.inkpages", category: "send")

    static func write(_ timing: SendTiming) {
        logger.notice("Ink Pages send: \(timing.line, privacy: .public)")
    }
}

/// The edits of one note opened from the tablet (#313, #314): Undo and Redo through the history
/// (#328), each edit drawn at once and sent in the background, a refusal taken back with its plain
/// message, and File › Revert to Backup. The window shows the Mac's copy with every edit still on
/// its way applied in order, so a refused or dropped edit only leaves that list: nothing is drawn
/// on a state it was not made for.
@Observable
final class EditSession {
    /// One edit on its way to the tablet; `history` is nil for the inverse an undo sends, and
    /// `backup` names the note a page restore puts back.
    struct Pending: Equatable {
        let ticket: Int
        let edit: NoteEdit
        let history: EditID?
        var backup: URL?
        /// The edit an undo takes back with this one, which the note has until this is applied.
        var takesBack: NoteEdit?
    }

    let tabletPath: String
    let copy: URL
    /// The Mac's copy as last read: the base of every edit.
    private(set) var base: NoteFile
    /// The copy with every pending edit applied: what the window draws.
    private(set) var shown: NoteFile
    /// Counts the changes of `shown`, for the window to draw again.
    private(set) var revision = 0
    private(set) var history = EditHistory()
    private(set) var pending: [Pending] = []
    /// The plain message of the newest refusal, until dismissed or a later send is applied.
    var refusal: String? {
        didSet {
            (conflictNote, refusalMark) = (nil, nextTicket)
            if refusal != nil, refusal == oldValue { refusalRepeats += 1 }
        }
    }
    /// How often a refusal came with the words already shown: the bar says them aloud again (#884).
    private(set) var refusalRepeats = 0
    /// The first ticket whose applied send closes the refusal bar: no send already on its way (#316).
    @ObservationIgnored private var refusalMark = 0
    /// The conflict note the newest refusal names, by its tablet path, for the bar's Open
    /// Conflict Note (#475); nil for any other refusal, and once the bar is dismissed.
    private(set) var conflictNote: String?

    /// The tablet could not be reached, so the edits on their way wait on the Mac, drawn, until it
    /// is back (#520): the window shows one notice with `pending.count`, never a refusal per edit.
    private(set) var hold: HoldReason?
    /// The ticket of the edit the tablet may have, until it can be asked: Undo of it waits (#888).
    private(set) var doubt: Int?

    /// The backups of the note, newest first, for File › Revert to Backup.
    private(set) var backups: [URL] = []
    /// The backups folder could not be read, which is not the same as no backup (#896).
    private(set) var backupsUnreadable = false
    /// The backup File › Revert to Backup picked, waiting for the window's confirmation.
    var revertCandidate: URL?
    /// The page Edit › Insert Page… adds next to, while its sheet shows (#329). A sheet that opens
    /// starts on `.loading`, never on the list an earlier sheet read (#451).
    var insertNextTo: Int? {
        didSet { if insertNextTo != nil { templateList = .loading } }
    }
    /// The pages Edit › Delete Page… removes, lowest first, while its confirmation shows (#329).
    var removalAsked: [Int]?
    /// Remove Image Background or Straighten Image waiting on its preview (#357).
    var imageChange: ImageChangeRequest?
    /// What Vision is looking for in an image for its preview, while it looks: the two items wait
    /// and the sync line names the wait (#357).
    var imageFinding: ImageFinding?
    /// A restore is running: no edit starts meanwhile.
    private(set) var restoring = false
    /// The note was moved or deleted on the tablet (#896): no edit starts, and those on their way
    /// stay drawn. The window sets it from the watch.
    var noteGone = false
    /// The templates Insert Page… offers, read from the tablet each time its sheet opens (#451).
    var templateList = TemplateList.loading

    @ObservationIgnored private let path: WritePath
    @ObservationIgnored let tablet: any TabletWriting
    @ObservationIgnored private let backupStore: NoteBackups
    @ObservationIgnored private var sender: BackgroundSender<Int>?
    @ObservationIgnored private var outcomes: AsyncStream<SendOutcome<Int>>.Continuation?
    @ObservationIgnored private var listener: Task<Void, Never>?
    /// The chain of hand-overs to the sender, so two edits reach it in the order they were made.
    @ObservationIgnored private(set) var handOver: Task<Void, Never>?
    /// The person closed the note and discarded its edits, so no other edit is handed over (#886).
    @ObservationIgnored private var discarded = false
    @ObservationIgnored private var nextTicket = 0
    /// The lifted ink of each move or transform on its way, by ticket (#325, #326). Only the first
    /// change of a selection still on its way draws it, through every later change's map.
    private(set) var lifts: [Int: LiftedInk] = [:]
    /// The changes whose ink was not lifted, as an earlier change of their selection was still on its
    /// way: each lifts once that one is applied (#326).
    @ObservationIgnored private var unlifted: Set<Int> = []
    /// Where a turned, resized or moved picture's new file is written (#326).
    @ObservationIgnored var pictureFolder: () throws -> URL = { try PictureImport.folder() }
    /// What each insert on its way shows, by ticket: its picture or its text (#264).
    private(set) var insertImages: [Int: CGImage] = [:]
    /// The open run of nudges: its ticket, until the key is released (#325).
    @ObservationIgnored private var run: Int?
    /// The page whose newest change was a move or a transform with no picture, so its selection
    /// stays; a picture comes back as a new element, so its selection goes.
    private(set) var movedPage: Int?
    /// The newest copy Duplicate made, every edit it made, and the copy the note holds that no
    /// window selected yet (#335).
    var lastCopy: CopyOnItsWay?
    var duplicates: [NoteEdit] = []
    var copyLanded: CopyLanded?
    /// The backup kept just before each applied page removal: its undo puts that note back (#329).
    @ObservationIgnored private var removalBackups: [EditID: URL] = [:]
    /// Edits undone while on their way whose undo is their backup, sent once the tablet applies them.
    /// Internal so a test can stand in for an undo that came before its send's start was handled.
    @ObservationIgnored var undoWhenApplied: Set<Int> = []
    private let logger = Logger(subsystem: "com.martonpaulo.inktools.inkpages", category: "edit")
    /// Why the Mac may not write a note's bytes in this version: the person's sentence while the
    /// registry turns `notefile.writer-byte-edit` off (#294), nil while it is on. A page move and a
    /// template change are refused meanwhile; every edit the tablet applies goes on.
    let macWritesOff: String?

    /// `macWriter` is the writer's kill switch, read from the registry; a test passes one turned off.
    init(
        tabletPath: String, copy: URL, base: NoteFile, tablet: any TabletWriting, backups: NoteBackups,
        macWriter: InternalFailure? = NoteWriter.turnedOff()
    ) {
        macWritesOff = macWriter?.description
        self.tabletPath = tabletPath
        self.copy = copy
        self.base = base
        self.shown = base
        self.backupStore = backups
        self.tablet = tablet
        let path = Self.writePath(tablet: tablet, backups: backups)
        self.path = path
        let (stream, continuation) = AsyncStream.makeStream(of: SendOutcome<Int>.self)
        outcomes = continuation
        sender = BackgroundSender(path: path, copy: copy, timing: SendLog.write) { continuation.yield($0) }
        listener = Task { [weak self] in
            for await outcome in stream { self?.handle(outcome) }
        }
        refreshBackups()
        if let macWriter {
            logger.error("the Mac's note writer is turned off: \(macWriter.agentLog, privacy: .public)")
        }
    }

    isolated deinit {
        outcomes?.finish()
        listener?.cancel()
    }

    /// The editor of a live note's window, on the app's own write path; nil when the backups
    /// folder cannot be made, so no edit can start without its backup.
    static func of(_ live: LiveNote?, note: NoteFile) -> EditSession? {
        guard let live, live.watches else { return nil }
        do {
            return EditSession(
                tabletPath: live.tabletPath, copy: live.local, base: note, tablet: live.inkctl,
                backups: try NoteBackups.standard())
        } catch {
            Logger(subsystem: "com.martonpaulo.inktools.inkpages", category: "edit").error(
                "no backups folder, so no edits: \(String(describing: error), privacy: .public)")
            return nil
        }
    }

    /// The SHA-256 of a copy, in hexadecimal: the base an edit is made on.
    nonisolated static func hash(_ url: URL) throws -> String {
        SHA256.hash(data: try Data(contentsOf: url)).map { String(format: "%02x", $0) }.joined()
    }

    /// The app's write path: SHA-256 bases, `NoteWriter.movePage` and `changeStyle` for the Mac's
    /// page move and template change, and `NoteDiff.untouchedChanged` for the check after each pull.
    nonisolated static func writePath(tablet: any TabletWriting, backups: NoteBackups) -> WritePath {
        WritePath(
            tablet: tablet, backups: backups,
            hash: { try hash($0) },
            macWrite: { operation, url in
                switch operation.change {
                case .movePage(let from, let to):
                    return try movedBytes(try NoteFile(data: try Data(contentsOf: url)), from: from, to: to)
                case .changeTemplate(let pages, let template, let scratchAdded):
                    return try templateBytes(
                        try NoteFile(data: try Data(contentsOf: url)), pages: pages, template: template,
                        scratchAdded: scratchAdded)
                case .restoreBackup(let backup, _):
                    // A backup the reader cannot read is never pushed.
                    let bytes = try Data(contentsOf: backup)
                    _ = try NoteFile(data: bytes)
                    return bytes
                default:
                    throw NoteFormatError.badPage(operation.page)
                }
            },
            untouchedChanged: { before, after, edited in
                NoteDiff.untouchedChanged(
                    try NoteFile(data: try Data(contentsOf: before)), try NoteFile(data: try Data(contentsOf: after)),
                    edited: edited)
            },
            outline: { try NoteOutline(try NoteFile(data: try Data(contentsOf: $0))) })
    }

    var pageCount: Int { shown.pages.count }

    /// Whether an edit may start: not while a restore runs, nor once the note is gone.
    var canEdit: Bool { !restoring && !noteGone }

    /// Whether Revert to Backup may start: every edit reached the tablet first.
    var canRevert: Bool { pending.isEmpty && canEdit && !backups.isEmpty }

    /// Moves page `from` to the place `to`, both from 0: drawn now, sent in the background. A move
    /// to its own place, or of a page outside the note, records nothing.
    @discardableResult
    func movePage(from: Int, to: Int) -> Bool {
        record(.movePage(from: from, to: to))
    }

    /// Adds a page of no ink at `at` (from 0, up to the page count) on `template` (#329).
    @discardableResult
    func insertPage(at: Int, template: String) -> Bool {
        record(.insertPage(at: at, template: template))
    }

    /// The pages Edit › Change Template… offers to change, the selected ones, while its sheet
    /// shows (#337); the sheet starts on `.loading`, as Insert Page…'s does (#451).
    var templateChangeFor: [Int]? {
        didSet { if templateChangeFor != nil { templateList = .loading } }
    }
    /// The change waiting on the window's confirmation.
    var templateChangeAsked: TemplateChangeWarning?

    /// The page size a template gives a page of the size given: its own size on the Manta (see
    /// `hiddenPages`); a test sets another.
    @ObservationIgnored var templateSize: (String, (width: Int, height: Int)) -> (width: Int, height: Int) = {
        $1
    }

    /// Removes the pages `at` (each from 0) as one edit and one Undo; never every page (#329).
    @discardableResult
    func removePages(at: [Int]) -> Bool {
        record(.removePages(at: at))
    }

    /// Whether `count` pages may be removed: a note keeps at least one page.
    func canRemove(_ count: Int) -> Bool { canEdit && count > 0 && count < pageCount }

    /// Whether a page may be removed.
    var canRemovePage: Bool { canRemove(1) }

    /// Asks the window to confirm the removal of `pages`; false when they cannot be removed.
    @discardableResult
    func askRemoval(of pages: [Int]) -> Bool {
        guard canRemove(pages.count) else { return false }
        removalAsked = pages
        return true
    }

    /// Whether a page may be added; its sheet reads the tablet's templates (#451).
    var canInsertPage: Bool { canEdit }

    /// Records `edit` when it fits the shown note, draws it and sends it; false when it does not fit.
    func record(_ edit: NoteEdit) -> Bool {
        guard canEdit, macWritesOff == nil || !Self.writesOnMac(edit), !headingHolds(edit),
            edit.apply(to: shown.pages.indices.map(String.init)) != nil
        else { return false }
        endNudges()
        send(edit, history: history.record(edit))
        return true
    }

    /// Moves a selection by a drag, kept on its page (#325): drawn at once from its lifted ink,
    /// `lifted` when the drag already lifted it, sent in the background.
    @discardableResult
    func moveElements(_ move: ElementMove, lifted: LiftedInk? = nil) -> Bool {
        guard !pictureOnItsWay(move.page) else { return false }
        if move.elements.contains(where: \.isPicture) {
            // A picture moves as a new picture file at its new place (#326).
            Task { await send(Self.shift(move), lifted: lifted) }
            return true
        }
        let size = pageSize(move.page)
        let kept = move.clamped(width: size.width, height: size.height)
        guard record(.moveElements(kept)) else { return false }
        if let lifted, let ticket = pending.last?.ticket { lifts[ticket] = lifted }
        return true
    }

    /// One arrow-key nudge of a selection: it joins the open run when it moves the same elements,
    /// so a run is one request and one Undo when the key is released (`endNudges`).
    func nudge(_ elements: [MovedElement], page: Int, dx: Int, dy: Int) {
        guard canEdit, !elements.isEmpty, run != nil || !pictureOnItsWay(page) else { return }
        let size = pageSize(page)
        if let ticket = run, let index = pending.firstIndex(where: { $0.ticket == ticket }),
            case .moveElements(let open) = pending[index].edit, open.page == page,
            open.elements.map(\.record) == elements.map(\.record)
        {
            let moved = open.by(dx: dx, dy: dy).clamped(width: size.width, height: size.height)
            pending[index] = Pending(ticket: ticket, edit: .moveElements(moved), history: nil)
            hand(.moveElements(moved), ticket: ticket, nudge: true)
            return
        }
        endNudges()
        let move = ElementMove(page: page, elements: elements, dx: dx, dy: dy)
            .clamped(width: size.width, height: size.height)
        run = send(.moveElements(move), history: nil, nudge: true)
    }

    /// The arrow key was released: the run becomes one edit in the history and one request.
    func endNudges() {
        guard let ticket = run else { return }
        run = nil
        guard let index = pending.firstIndex(where: { $0.ticket == ticket }),
            case .moveElements(let move) = pending[index].edit
        else { return }
        if move.isEmpty || move.elements.contains(where: \.isPicture) {
            pending.remove(at: index)
            lifts[ticket] = nil
            Task { [sender] in _ = await sender?.drop(ticket) }
            // A run that moved a picture is one transform: the picture moves as a new file (#326).
            if !move.isEmpty { Task { await send(Self.shift(move)) } }
            return
        }
        pending[index] = Pending(
            ticket: ticket, edit: .moveElements(move), history: history.record(.moveElements(move)))
        let previous = handOver
        handOver = Task { [sender] in
            await previous?.value
            await sender?.endRun()
        }
    }

    /// Inserts a picture already in Manta greys at `rect` on `page`, drawn at once from `image`,
    /// the same picture the tablet gets (#264).
    @discardableResult
    func insertPicture(page: Int, file: URL, rect: EditRect, image: CGImage) -> Bool {
        insert(.insertPicture(page: page, file: file, rect: rect), image: image)
    }

    /// Inserts a typed text box at `rect` on `page`, drawn at once as the tablet draws it, in
    /// Helvetica at its inset (#264, #649).
    @discardableResult
    func insertText(page: Int, text: String, rect: EditRect, fontSize: Int) -> Bool {
        let image = TextPreview.image(
            text, width: rect.right - rect.left, height: rect.bottom - rect.top, fontSize: fontSize)
        return insert(.insertText(page: page, text: text, rect: rect, fontSize: fontSize), image: image)
    }

    /// The draft of the one selected `items` of `page` when it is a text box, made on the tablet or
    /// on the Mac, with its text and font size from the Mac's copy (#264, #509); nil for any other
    /// selection. Its box is where the changes on its way put it.
    func textDraft(_ items: [Selectable], page: Int) -> TextDraft? {
        guard canEdit, items.count == 1, let item = items.first, item.isArea, !item.isPicture,
            let element = ((try? base.elements(page: page)) ?? []).first(where: { $0.record == item.record }),
            case .textBox(let text, let fontSize) = element.content,
            let moved = chain(items, page: page).elements.first
        else { return nil }
        // An edit of the same box still on its way is what the page shows: the draft starts there.
        for waiting in pending.reversed() {
            if case .editText(page, let edited, let newer, let size, let rect) = waiting.edit,
                edited.record == item.record
            {
                return .editing(MovedElement(record: edited.record, box: rect), page: page, text: newer, fontSize: size)
            }
        }
        return .editing(moved, page: page, text: text, fontSize: Int(fontSize.rounded()))
    }

    /// Sends a text box typed in place (#509): a new one as `insertText` at the draft's box, an
    /// opened one as `editText`; an empty draft or an unchanged box sends nothing.
    @discardableResult
    func commit(_ draft: TextDraft) -> Bool {
        guard canEdit, !draft.isEmpty, draft.isChanged else { return false }
        if let element = draft.editing {
            return editText(page: draft.page, element: element, text: draft.text, fontSize: draft.fontSize)
        }
        let size = pageSize(draft.page)
        let lines = TextPreview.lines(draft.text, width: Int(draft.width), fontSize: draft.fontSize)
        let box = draft.box(pageSize: CGSize(width: size.width, height: size.height), lines: lines)
        return insertText(page: draft.page, text: draft.text, rect: box, fontSize: draft.fontSize)
    }

    /// Sets the text box `element` of `page` to `text` at `fontSize` (#264): drawn at once as the
    /// template where it was and the new text over it, as the tablet draws it, sent in the
    /// background; Undo puts it back from the backup kept before the send.
    @discardableResult
    func editText(page: Int, element: MovedElement, text: String, fontSize: Int) -> Bool {
        let size = pageSize(page)
        let lines = TextPreview.lines(text, width: element.box.right - element.box.left, fontSize: fontSize)
        let rect = TextBoxPlacement.box(
            editing: element.box, lines: lines, fontSize: fontSize,
            page: CGSize(width: size.width, height: size.height))
        let image = TextPreview.image(
            text, width: rect.right - rect.left, height: rect.bottom - rect.top, fontSize: fontSize)
        return insert(.editText(page: page, element: element, text: text, fontSize: fontSize, rect: rect), image: image)
    }

    /// Inserts `shape` on `page` as the tablet's geometry element, in black at Insert › Shape's
    /// one width, drawn at once from its outline (#350).
    @discardableResult
    func insertShape(page: Int, shape: GeometryShape) -> Bool {
        insert(
            .insertShape(page: page, shape: shape, penColor: .black, penWidth: ShapeDrawing.penWidth),
            image: ShapeDrawing.preview(shape)?.image)
    }

    /// Records an insert and keeps `image`, what the page shows of it until the tablet's copy
    /// comes back.
    func insert(_ edit: NoteEdit, image: CGImage?) -> Bool {
        guard record(edit) else { return false }
        if let image, let ticket = pending.last?.ticket { insertImages[ticket] = image }
        return true
    }

    /// The inserts on their way to page `index`: each box and what it shows.
    func insertions(on index: Int) -> [(rect: EditRect, image: CGImage)] {
        pending.compactMap { waiting in
            guard let image = insertImages[waiting.ticket] else { return nil }
            switch waiting.edit {
            case .insertPicture(let page, _, let rect) where page == index: return (rect, image)
            case .insertText(let page, _, let rect, _) where page == index: return (rect, image)
            case .editText(let page, _, _, _, let rect) where page == index: return (rect, image)
            case .insertShape(let page, let shape, _, _) where page == index:
                return ShapeDrawing.preview(shape).map { ($0.rect, image) }
            case .setHeading(let page, let elements, _) where page == index:
                return elements.first.map { (elements.dropFirst().reduce($0.box) { $0.union($1.box) }, image) }
            case .pasteElements(let page, let elements) where page == index:
                return ClipDrawing.frame(of: elements).map { ($0, image) }
            case .restyleElements(let restyle) where restyle.page == index:
                return ClipDrawing.frame(of: restyle.drawn).map { ($0, image) }
            default: return nil
            }
        }
    }

    /// The deletes and text box edits on their way to page `index`: the template where each
    /// selection, or each text box's old text, was.
    func deletions(on index: Int) -> [LiftedInk] {
        pending.compactMap { waiting in
            switch waiting.edit {
            case .deleteElements(let page, _) where page == index, .editText(let page, _, _, _, _) where page == index,
                .setHeading(let page, _, _) where page == index:
                lifts[waiting.ticket]
            case .restyleElements(let restyle) where restyle.page == index: lifts[waiting.ticket]
            default: nil
            }
        }
    }

    /// The moves and transforms on their way to page `index`, one drawing per selection: the ink
    /// the first of its changes lifted, through every change's map in order (#325, #326). A
    /// selection whose first change has not lifted its ink yet draws nothing.
    func liftedChanges(on index: Int) -> [LiftedChange] {
        var changes: [(records: Set<Int>, lifted: LiftedInk?, matrix: PageMatrix)] = []
        for waiting in pending {
            guard let target = ElementChain.target(of: waiting.edit), target.page == index,
                let matrix = ElementChain.matrix(of: waiting.edit)
            else { continue }
            if let at = changes.firstIndex(where: { $0.records == target.records }) {
                changes[at].matrix = changes[at].matrix.then(matrix)
            } else {
                changes.append((target.records, lifts[waiting.ticket], matrix))
            }
        }
        return changes.compactMap { change in
            change.lifted.map { LiftedChange(records: change.records, lifted: $0, matrix: change.matrix) }
        }
    }

    /// The selected `items` of `page` as the moves and transforms on their way leave them (#326).
    func chain(_ items: [Selectable], page: Int) -> ElementChain {
        ElementChain(items.map(MovedElement.init), page: page, after: pending.map(\.edit))
    }

    /// Resizes, rotates or flips the selected `items` of `page` (#326): `change` builds the
    /// transform from the selection as the changes on their way leave it.
    @discardableResult
    func transform(_ items: [Selectable], page: Int, _ change: ([MovedElement]) -> ElementTransform) async -> Bool {
        guard canEdit, !items.isEmpty else { return false }
        return await send(change(chain(items, page: page).elements))
    }

    /// Whether a picture's change is on its way to `page`: the tablet puts a new picture in its
    /// place and deletes the old one, which renumbers the page's elements, so no element change of
    /// the page starts until it is applied. The refusal bar says so.
    func pictureOnItsWay(_ page: Int) -> Bool {
        let waiting = pictureWaiting(on: page)
        if waiting { refusal = Copy.refusal(.pictureOnItsWay) }
        return waiting
    }

    /// A move as the transform that shifts its elements by its offset.
    private static func shift(_ move: ElementMove) -> ElementTransform {
        ElementTransform(
            page: move.page, elements: move.elements,
            matrix: PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: Double(move.dx), ty: Double(move.dy)))
    }

    /// Keeps a transform on its page, refuses a turned text box, makes each picture's new file
    /// from the Mac's copy, then draws and sends it. A refusal shows its plain message and changes
    /// nothing. `lifted` is the ink a drag already lifted, for a first change of its selection.
    private func send(_ transform: ElementTransform, lifted: LiftedInk? = nil) async -> Bool {
        guard canEdit, !transform.isEmpty, !pictureOnItsWay(transform.page) else { return false }
        let size = pageSize(transform.page)
        guard let kept = transform.clamped(width: size.width, height: size.height) else {
            refusal = Copy.refusal(.tooLarge)
            return false
        }
        guard kept.refusal != .textBoxTurned else {
            refusal = Copy.refusal(.textBoxTurned)
            return false
        }
        // A picture edited in place (#355) comes with its new file already made.
        var files = kept.pictureFiles
        let pictures = Set(kept.elements.filter(\.isPicture).map(\.record)).subtracting(files.keys)
        if !pictures.isEmpty {
            // Each picture from its box in the Mac's copy, through every change on its way.
            let original = baseElements(kept.page, records: Set(kept.elements.map(\.record)))
            let before = ElementChain(original, page: kept.page, after: pending.map(\.edit))
            let note = shown
            do {
                let folder = try pictureFolder()
                for picture in original where pictures.contains(picture.record) {
                    files[picture.record] =
                        try await PictureImport.transformed(
                            note, page: kept.page, record: picture.record, box: picture.box,
                            matrix: before.matrix.then(kept.matrix), folder: folder
                        ).file
                }
            } catch PictureImport.Failure.noPicture {
                refusal = Copy.refusal(.imageNotRead)
                return false
            } catch {
                refusal = Copy.refusal(.pictureNotPrepared)
                return false
            }
            guard pictures.allSatisfy({ files[$0] != nil }) else {
                refusal = Copy.refusal(.pictureNotPrepared)
                return false
            }
        }
        guard record(.transformElements(kept.with(pictureFiles: files))) else { return false }
        if let lifted, let ticket = pending.last?.ticket, !unlifted.contains(ticket) { lifts[ticket] = lifted }
        return true
    }

    func undo() {
        let (undone, edit) = (history.undoID, history.undoKind)
        guard canUndo, let step = history.undo() else { return }
        // An edit still on its way: its inverse is dropped when the note ends without it (#888).
        let after = pending.first { $0.history == undone }?.ticket
        switch step {
        case .drop(let id):
            guard let waiting = pending.first(where: { $0.history == id }) else { return }
            Task {
                // An edit that already left is taken back by its inverse, as one the tablet applied.
                if await sender?.drop(waiting.ticket) == true {
                    pending.removeAll { $0.ticket == waiting.ticket }
                    lifts[waiting.ticket] = nil
                    insertImages[waiting.ticket] = nil
                    redraw()
                } else if waiting.edit.undoneByBackup {
                    // Its backup is named only when the tablet answers: undo it then.
                    undoWhenApplied.insert(waiting.ticket)
                } else {
                    send(waiting.edit.inverse, history: nil, takesBack: edit, after: after)
                }
            }
        case .send(let inverse):
            if inverse.restoresBackup {
                // A removed page and its ink, or the page before an insert, are only in the
                // backup kept just before that edit's send.
                guard let id = undone, let backup = removalBackups[id] else { return }
                send(inverse, history: nil, backup: backup, takesBack: edit)
            } else {
                send(inverse, history: nil, takesBack: edit, after: after)
            }
        }
    }

    func redo() {
        guard canRedo, let (id, edit) = history.redo() else { return }
        send(edit, history: id)
    }

    /// A newer copy from the tablet's watch (#315): the base of what is drawn. An edit still on
    /// its way was made on the old copy, and the write path refuses it.
    func baseChanged(_ newer: NoteFile) {
        base = newer
        redraw()
    }

    /// Replaces the tablet's note with `backup` through the write path (#313). The history starts
    /// over, as no edit before the restore fits the restored note.
    func revert(to backup: URL) async {
        guard canRevert else { return }
        restoring = true
        defer { restoring = false }
        do {
            try await path.restore(backup, note: tabletPath, copy: copy, timing: SendLog.write)
            history = EditHistory()
            reloadBase()
            if conflictNote == nil { refusal = nil }
        } catch {
            if case .restoreConflict(let note) = error {
                refuse(error.message, conflict: note)
            } else {
                refusal = error.message
            }
        }
        refreshBackups()
    }

    @discardableResult
    private func send(
        _ edit: NoteEdit, history id: EditID?, backup: URL? = nil, nudge: Bool = false, takesBack: NoteEdit? = nil,
        after: Int? = nil
    ) -> Int {
        let ticket = nextTicket
        nextTicket += 1
        pending.append(Pending(ticket: ticket, edit: edit, history: id, backup: backup, takesBack: takesBack))
        if let target = ElementChain.target(of: edit), let elements = Self.elements(of: edit) {
            // A move or a transform leaves the note as it is: its lifted ink is drawn over the page
            // instead, lifted by the first change of its selection still on its way.
            if pending.dropLast().contains(where: { ElementChain.target(of: $0.edit).map { $0 == target } ?? false }) {
                unlifted.insert(ticket)
            } else {
                lift(target.page, elements, ticket: ticket)
            }
        } else if case .deleteElements(let page, let elements) = edit {
            // A delete too: the template where its elements were is drawn over the page.
            lift(page, elements, ticket: ticket)
        } else if case .editText(let page, let element, _, _, _) = edit {
            // A text box's edit: the template where its old text was, and the new text over it.
            lift(page, [element], ticket: ticket)
        } else if case .restyleElements(let restyle) = edit, !restyle.elements.isEmpty {
            // A restyle: the template where its old strokes were, and the restyled ones over it (#510).
            lift(restyle.page, restyle.elements, ticket: ticket)
        } else {
            redraw()
        }
        hand(edit, ticket: ticket, backup: backup, nudge: nudge, after: after)
        return ticket
    }

    /// Hands one edit to the sender, after every edit made before it.
    private func hand(
        _ edit: NoteEdit, ticket: Int, backup: URL? = nil, nudge: Bool = false, after: Int? = nil
    ) {
        let previous = handOver
        let note = tabletPath
        handOver = Task { [weak self, sender] in
            await previous?.value
            guard self?.discarded != true else { return }
            // The edit was made on the copy as it is now; the sender keeps that copy aside and
            // moves the base forward as each edit ahead of it applies (#317).
            await sender?.drew(undo: ticket, after: after, nudge: nudge) { base in
                TabletOperation(edit, note: note, baseHash: base, backup: backup)
            }
        }
    }

    /// The elements a move or a transform starts from.
    private static func elements(of edit: NoteEdit) -> [MovedElement]? {
        switch edit {
        case .moveElements(let move): move.elements
        case .transformElements(let transform): transform.elements
        default: nil
        }
    }

    /// Each change whose ink was not lifted, now the first of its selection on its way, lifts it
    /// from the copy the tablet's answer left (#326).
    private func liftUnlifted() {
        for (offset, waiting) in pending.enumerated() where unlifted.contains(waiting.ticket) {
            guard let target = ElementChain.target(of: waiting.edit), let elements = Self.elements(of: waiting.edit),
                !pending[..<offset].contains(where: { ElementChain.target(of: $0.edit).map { $0 == target } ?? false })
            else { continue }
            unlifted.remove(waiting.ticket)
            lift(target.page, elements, ticket: waiting.ticket)
        }
    }

    /// Lifts elements off the page as it is shown, for drawing a move or a delete at once.
    func lift(_ page: Int, _ elements: [MovedElement], ticket: Int) {
        let note = shown
        Task {
            guard lifts[ticket] == nil,
                let lifted = await LiftedInk.make(note, page: page, items: elements.map(\.selectable))
            else { return }
            if pending.contains(where: { $0.ticket == ticket }) { lifts[ticket] = lifted }
        }
    }

    private func handle(_ outcome: SendOutcome<Int>) {
        switch outcome {
        case .started(let ticket):
            // A send starts only once the hold ended (#695), and any edit in doubt was settled (#888).
            (hold, doubt) = (nil, nil)
            if let id = pending.first(where: { $0.ticket == ticket })?.history { history.sent(id) }
        case .applied(let ticket, _, let backup, let notice):
            // An applied send proves the tablet is back, whatever notice of a hold came before (#520).
            (hold, doubt) = (nil, nil)
            let done = pending.first { $0.ticket == ticket }
            pending.removeAll { $0.ticket == ticket }
            if let id = done?.history {
                history.applied(id)
                if done?.edit.undoneByBackup == true { removalBackups[id] = backup }
            }
            // shortcut: the lifted ink leaves as the copy comes back, so the page shows its old
            // drawing until the new one is ready; keep it until then if that blink is seen.
            lifts[ticket] = nil
            insertImages[ticket] = nil
            switch done?.edit {
            case .moveElements(let move): movedPage = move.page
            case .transformElements(let transform) where !transform.elements.contains(where: \.isPicture):
                movedPage = transform.page
            default: movedPage = nil
            }
            if undoWhenApplied.remove(ticket) != nil, let done {
                send(done.edit.inverse, history: nil, backup: backup, takesBack: done.edit)
            }
            let read = reloadBase(applied: ticket, newest: history.undoID == done?.history)
            liftUnlifted()
            refreshBackups()
            closeRefusal(applied: ticket)
            // The edit is done and can be undone; the bar only says what to check (#888).
            if let notice { refuse(notice) }
            if !read { refuse(WriteFailure.copyUnreadable) }
        case .held(_, let reason):
            // A notice still in the stream after the held edits were dropped waits for nothing (#520).
            hold = pending.isEmpty ? nil : reason
        case .inDoubt(let ticket):
            doubt = ticket
        case .unknown(let ticket, let message, let conflict):
            (hold, doubt) = (nil, nil)
            guard let lost = leave(ticket) else { return }
            // Neither an undo nor a redo fits an edit the note may or may not have (#888); one undone
            // while it was sent is in the redo list.
            undoWhenApplied.remove(ticket)
            if lost.history.flatMap({ history.refused($0) }) == nil {
                history.forgetUndone(lost.takesBack ?? lost.edit)
            }
            tell(message, conflict: conflict)
        case .dropped(let ticket):
            // It took back an edit that is not in the note for certain: no redo either (#888).
            if let edit = leave(ticket)?.takesBack { history.forgetUndone(edit) }
            redraw()
        case .refused(let ticket, let message, let conflict, let keptPart):
            guard let refused = leave(ticket) else { return }
            // A refused edit left nothing to undo. The copy is read again, as a refusal after some
            // of its operations were written leaves the tablet's note in it (#470); that part
            // comes back on a page the person had put back, so the bar says why (#470 re-audit).
            if undoWhenApplied.remove(ticket) != nil {
                if keptPart {
                    // Redo would send the whole edit again on top of the part kept (#470 re-audit).
                    history.forgetUndone(refused.edit)
                    refuse(message, conflict: conflict)
                }
                if !reloadBase() { refuse(WriteFailure.copyUnreadable, conflict: conflict) }
                return
            }
            if let id = refused.history {
                _ = history.refused(id)
            } else {
                // The note still has the edit the undo was for: Undo offers it again, never Redo, which
                // would send it a second time (#888).
                history.restore(refused.takesBack ?? refused.edit.inverse)
                // A refused page restore leaves the removal done, still undone by its backup.
                if let backup = refused.backup, let id = history.undoID { removalBackups[id] = backup }
            }
            tell(message, conflict: conflict)
        }
    }

    /// Reads the Mac's copy again, as the write path left it; false when it could not be read.
    @discardableResult
    func reloadBase() -> Bool {
        defer { redraw() }
        do {
            base = try NoteFile(data: try Data(contentsOf: copy))
            return true
        } catch {
            logger.error("the copy is unreadable after a send: \(String(describing: error), privacy: .public)")
            return false
        }
    }

    /// Draws the copy with every pending edit, in order. A page edit is a new footer, and an added
    /// page one new block, over the same page bytes, so this costs a parse, never a page decode.
    private func redraw() {
        var note = base
        for waiting in pending {
            do {
                note = try Self.drawn(waiting, on: note)
            } catch {
                logger.error("an edit could not be drawn: \(String(describing: error), privacy: .public)")
            }
        }
        shown = note
        revision += 1
    }

    private func refreshBackups() {
        do {
            backups = try backupStore.list(for: tabletPath)
            backupsUnreadable = false
        } catch {
            backups = []
            backupsUnreadable = true
            logger.error("the backups are unreadable: \(String(describing: error), privacy: .public)")
        }
    }
}

extension EditSession {
    /// Takes an edit that ended off those on their way, with what it drew over the page.
    fileprivate func leave(_ ticket: Int) -> Pending? {
        guard let ended = pending.first(where: { $0.ticket == ticket }) else { return nil }
        pending.removeAll { $0.ticket == ticket }
        lifts[ticket] = nil
        insertImages[ticket] = nil
        unlifted.remove(ticket)
        liftUnlifted()
        if run == ticket { run = nil }
        return ended
    }

    /// Says why an edit is not done, over the copy as the write path left it.
    fileprivate func tell(_ message: String, conflict: String?) {
        refuse(message, conflict: conflict)
        // A copy the Mac cannot read again is never shown as the tablet's note (#470 audit).
        if !reloadBase() { refuse(WriteFailure.copyUnreadable, conflict: conflict) }
    }
}

extension EditSession {
    /// The elements `records` of `page` in the Mac's copy, as a selection names them.
    func baseElements(_ page: Int, records: Set<Int>) -> [MovedElement] {
        ((try? base.elements(page: page)) ?? []).filter { records.contains($0.record) }.map { element in
            MovedElement(
                record: element.record, box: EditRect(element.bounds), points: element.points,
                isArea: element.kind != .stroke, isPicture: element.kind == .picture)
        }
    }

    /// The page's size in pixels, as it is drawn.
    func pageSize(_ index: Int) -> (width: Int, height: Int) {
        let size = shown.pageSize
        guard shown.pages.indices.contains(index) else { return size }
        return shown.pages[index].isHorizontal ? (size.height, size.width) : size
    }

    /// `note` with one pending edit, for drawing only.
    nonisolated static func drawn(_ waiting: Pending, on note: NoteFile) throws -> NoteFile {
        switch waiting.edit {
        case .movePage(let from, let to):
            return try NoteFile(bytes: NoteWriter.movePage(note, from: from, to: to))
        case .insertPage(let at, let template):
            // The new page takes the template layer of a page that has its template; with none,
            // the Mac has no picture of it and draws the page blank until the tablet's comes back.
            let choice = PageTemplateChoice.of(value: template)
            let source = note.pages.firstIndex { $0.style.map(choice.matches(style:)) ?? false }
            return try NotePreview.insertingPage(
                note, at: at, like: source ?? min(at, note.pages.count - 1), keepsTemplate: source != nil)
        case .removePages(let at):
            // Highest first, so each number still names its page.
            return try at.sorted(by: >).reduce(note) { try NotePreview.removingPage($0, at: $1) }
        case .changeTemplate(let pages, let template):
            // The pages take the background of a page on the template; with none, the Mac has no
            // picture of it and draws the pages as they are until the tablet's copy comes back.
            guard let source = templateSource(in: note, pages: pages, template: template) else { return note }
            return try NoteFile(bytes: NoteWriter.changeStyle(note, pages: pages, like: source))
        case .restorePages, .revertInsert, .restoreElements, .restoreTemplates, .restoreKeywords:
            guard let backup = waiting.backup else { return note }
            return try NoteFile(data: try Data(contentsOf: backup))
        case .moveElements, .transformElements, .insertPicture, .insertText, .insertShape, .pasteElements,
            .deleteElements, .editText, .insertKeyword, .removeKeyword, .restyleElements, .setHeading:
            // Drawn over the page: a move or a transform from its lifted ink, an insert from its
            // picture or its text (`insertions(on:)`); a keyword in the Keywords list (`keywords(_:)`).
            return note
        }
    }
}

extension FocusedValues {
    /// The edits of the notebook window in front, for Edit › Undo and Redo, Move Page and
    /// File › Revert to Backup.
    @Entry var editSession: EditSession?
}

extension EditSession {
    /// The writes still on their way to the tablet, as the sync line counts them: each edit, and a
    /// Revert to Backup while it runs (#530). None while the tablet is away, as the notice counts
    /// the held edits then (#520).
    var sending: Int { hold != nil ? 0 : pending.count + (restoring ? 1 : 0) }

    /// Shows `message` in the refusal bar, with the conflict note it names, if any (#475).
    func refuse(_ message: String, conflict: String? = nil) {
        refusal = message
        conflictNote = conflict
    }

    /// The tablet answers again: the edits held for it are sent in order (#520). The notice stays
    /// until a send starts, as the watch answers also while the helper is off (#695).
    func tabletBack() {
        guard hold != nil else { return }
        Task { [sender] in await sender?.resume() }
    }

    /// The person closed the note and discarded its edits (#886): not one that waits, is in doubt or is
    /// still being handed over is sent after this. One already on its way can still arrive. The session
    /// stays until the last hand-over ends, as each one reads `discarded`.
    func stopSending() {
        discarded = true
        Task {
            _ = await sender?.dropAll()
            await handOver?.value
        }
    }

    /// The person dropped the edits held for the tablet: each is taken back, newest first, as a
    /// refused edit is (#520). One in doubt may be on the tablet, so the bar says to check it (#888).
    func dropHeld() {
        hold = nil
        Task { [sender] in
            guard let (waiting, unknown) = await sender?.dropAll() else { return }
            let dropped = Copy.heldEditsDropped(waiting.count)
            for ticket in waiting { handle(.refused(undo: ticket, message: dropped)) }
            if case .unknown(let ticket, let message, _) = unknown {
                handle(.unknown(ticket, message: waiting.isEmpty ? message : "\(dropped) \(message)"))
            }
            // A hold notice handled while the edits were taken back waits for nothing now (#520).
            hold = nil
        }
    }
}

extension EditSession {
    /// Closes the refusal bar once its cause is gone, as a Mac banner closes (Manta, 2026-11-27): a
    /// send made after the refusal was applied, or, for the picture hint, no picture change is on
    /// its way. A conflict's bar stays for its Open Conflict Note.
    fileprivate func closeRefusal(applied ticket: Int) {
        guard refusal != nil, conflictNote == nil else { return }
        if refusal == Copy.headingOnItsWay {
            if !headingWaiting() { refusal = nil }
        } else if refusal == Copy.refusal(.pictureOnItsWay) {
            if !pending.contains(where: { Self.changesPicture($0.edit) }) { refusal = nil }
        } else if ticket >= refusalMark {
            refusal = nil
        }
    }

    private static func changesPicture(_ edit: NoteEdit) -> Bool {
        guard case .transformElements(let transform) = edit else { return false }
        return transform.elements.contains(where: \.isPicture)
    }
}

/// Crop, Trim Margins and Invert of an image (#355), beside the class for its length; in this file
/// for the editor's private send.
extension EditSession {
    /// Whether a picture's change is on its way to `page`, for the menu items it holds back.
    func pictureWaiting(on page: Int) -> Bool {
        pending.contains { waiting in
            guard case .transformElements(let transform) = waiting.edit else { return false }
            return transform.page == page && transform.elements.contains(where: \.isPicture)
        }
    }

    /// Crop mode for the selected image `item` of `page` (#355), its box where the changes on their
    /// way put it.
    func cropStart(_ item: Selectable, page: Int) -> PictureCrop? {
        guard canEdit, item.isPicture, let element = chain([item], page: page).elements.first else { return nil }
        return PictureCrop(page: page, id: item.id, box: element.box.rect)
    }

    /// Crops, trims, inverts, removes the background of, straightens (#357) or replaces (#358) the
    /// selected images `items` of `page` (#355): each new image is
    /// made from the Mac's copy in Manta greys, drawn at once in its place and sent as a picture
    /// replaced in its box, as Rotate is (#326). Crop and Trim Margins take one image; Invert
    /// takes each. A crop that keeps the whole image sends nothing.
    @discardableResult
    func edit(_ items: [Selectable], page: Int, _ change: PictureChange) async -> Bool {
        let pictures = items.filter(\.isPicture)
        guard canEdit, !pictures.isEmpty, pictures.count == items.count, change == .invert || items.count == 1,
            !pictureOnItsWay(page)
        else { return false }
        let elements = chain(pictures, page: page).elements
        let original = baseElements(page, records: Set(pictures.map(\.record)))
        let before = ElementChain(original, page: page, after: pending.map(\.edit))
        let note = shown
        var files: [Int: URL] = [:]
        var images: [Int: CGImage] = [:]
        var box: CGRect?
        do {
            let folder = try pictureFolder()
            for picture in original {
                let pixels = try await PictureImport.pixels(
                    note, page: page, record: picture.record, box: picture.box, matrix: before.matrix)
                let whole = CGRect(x: 0, y: 0, width: pixels.width, height: pixels.height)
                let kept: CGRect
                let edited: PictureEdit?
                switch change {
                case .invert: (kept, edited) = (whole, pixels.inverted())
                case .removeBackground(let mask): (kept, edited) = (whole, pixels.masked(by: mask))
                case .straighten(let corners): (kept, edited) = (whole, pixels.straightened(corners: corners))
                case .replace(let image):
                    let frame = elements.first?.box.rect ?? picture.box.rect
                    (kept, edited) = (whole, image.width > 0 && image.height > 0 ? image.filling(aspectOf: frame) : nil)
                case .crop(let rect): (kept, edited) = (rect, pixels.cropped(to: rect))
                case .trimMargins:
                    guard let ink = pixels.trimmedBox(), ink.size != whole.size else {
                        refusal = Copy.refusal(.noMargins)
                        return false
                    }
                    (kept, edited) = (ink, pixels.cropped(to: ink))
                }
                guard let edited else {
                    // A crop of the whole image changes nothing and says nothing; any other empty
                    // result is a failure the bar names.
                    if case .crop = change, kept.integral == whole { return false }
                    refusal = Copy.refusal(.pictureNotPrepared)
                    return false
                }
                // A background removal that keeps every pixel sends nothing (#357).
                if case .removeBackground = change, edited == pixels { return false }
                let made = try PictureImport.write(edited, folder: folder)
                files[picture.record] = made.file
                images[picture.record] = made.image
                if let shown = elements.first {
                    switch change {
                    case .invert, .removeBackground, .replace: break
                    case .straighten: box = edited.box(fittedIn: shown.box.rect)
                    case .crop, .trimMargins: box = pixels.box(keeping: kept.integral, of: shown.box).rect
                    }
                }
            }
        } catch PictureImport.Failure.noPicture {
            refusal = Copy.refusal(.imageNotRead)
            return false
        } catch {
            refusal = Copy.refusal(.pictureNotPrepared)
            return false
        }
        let transform =
            box.map { ElementTransform.resize(page: page, elements: elements, to: $0) }
            ?? ElementTransform(page: page, elements: elements, matrix: .identity)
        // Drawn at once as the new images, each stretched over its old box, which the transform
        // maps onto its new one; the page's template shows where the cut part was.
        let lifted = await LiftedInk.make(note, page: page, items: elements.map(\.selectable)).flatMap {
            $0.replacingInk(
                with: elements.compactMap { element in
                    images[element.record].map { (element.box.rect, $0) }
                })
        }
        return await send(transform.with(pictureFiles: files).with(pictureChange: change), lifted: lifted)
    }
}

import Foundation
import InkPagesKit

/// A tablet that records each call and holds the note's bytes, and those of each other note
/// the write path makes, such as a conflict note (#317).
public final class FakeTablet: TabletConnection, @unchecked Sendable {
    public var bytes: Data
    /// Every note but `note`, by its path.
    public var others: [String: Data] = [:]
    public var calls: [String] = []
    public var sent: [[String: Any]] = []
    public var failEdit: ConnectionFailure?
    /// The tablet writes the edit before it throws `failEdit`, as Device Link does when a later
    /// operation of the request fails (#470).
    public var writesBeforeFailing = false
    public var openNote: String?
    /// The tablet sleeps with `openNote` on screen: a read that may not wake it names no note (#316).
    public var asleep = false
    /// What the tablet does to the bytes on an edit, as its save would.
    public var onEdit: (Data) -> Data = { $0 + Data("edited".utf8) }

    /// What a call that loses its answer left on the tablet (#888).
    public enum Lost: Sendable {
        /// The edit or the swap was done.
        case done
        /// It never reached the tablet.
        case notDone
        /// The note is neither the one before nor the one after: the owner's pen saved it too.
        case other
    }
    /// How the next edit, or the next swap, loses its answer; nil answers it.
    public var losesEdit: Lost?
    public var losesSwap: Lost?
    /// The next copy beside a note is cut in the middle (#891): with `unplugs` its answer is lost too,
    /// else the digest is the half copy's.
    public var cutsStage = false
    /// What the owner's pen adds to a note after the Mac read it and before the next swap (#891).
    public var inksBeforeSwap: Data?
    /// The copies beside the notes, not yet in place, by the note's path.
    public var parts: [String: Data] = [:]
    /// The cable comes out with the lost answer: every call then finds no tablet while `away`.
    public var unplugs = false
    public var away = false
    /// The cable comes out after this many calls, before the next one does anything (#891).
    public var unplugsAfter: Int?
    /// Device Link's ledger: what it knows of each edit by its key. nil, as a Device Link older than
    /// the ledger, knows none, and applies an edit sent twice twice.
    public var ledger: [String: EditState]? = [:]
    /// What the ledger answers in place of `ledger`, for every edit.
    public var ledgerSays: EditState?
    /// The note `losesEdit` and `losesSwap` leave in `other`.
    public static let otherNote = Data("pen".utf8)

    /// A file's digest, as the write path under test takes it.
    private let digest: @Sendable (Data) -> String

    public init(bytes: Data, digest: @escaping @Sendable (Data) -> String = FakeTablet.text) {
        self.bytes = bytes
        self.digest = digest
    }

    /// The digest of `path`: the file's text.
    public static let text: @Sendable (Data) -> String = { String(bytes: $0, encoding: .utf8) ?? "" }

    private func answer() throws(ConnectionFailure) {
        if let calls = unplugsAfter, self.calls.count > calls {
            unplugsAfter = nil
            away = true
        }
        if away { throw .notConnected("no tablet on USB") }
    }

    /// The failure of a call whose answer is lost.
    private func lost() -> ConnectionFailure {
        if unplugs { away = true }
        return .unanswered(.notConnected("the cable came out"), ended: false)
    }

    public func result(of edit: EditKey) async throws(ConnectionFailure) -> EditState {
        calls.append("result")
        try answer()
        if let ledgerSays { return ledgerSays }
        guard let ledger else { return .noLedger }
        return ledger[edit.text] ?? .neverStarted
    }

    /// Any spelling of `note`, as the real tablet takes them all (#316).
    public static func isTheNote(_ note: String) -> Bool {
        TabletCopyLocation.sharedPath(note) == self.note
    }

    public func read(_ note: String) -> Data {
        Self.isTheNote(note) ? bytes : others[note] ?? Data()
    }

    public func write(_ data: Data, to note: String) {
        if Self.isTheNote(note) { bytes = data } else { others[note] = data }
    }

    public func openNote(waking: Bool) async throws(ConnectionFailure) -> OpenNote {
        calls.append(waking ? "open note" : "open note no-wake")
        try answer()
        return asleep && openNote != nil && !waking ? .asleep : openNote.map(OpenNote.note) ?? .noNote
    }

    public func edit(note: String, operations: URL) async throws(ConnectionFailure) -> EditAnswer {
        let json = try? JSONSerialization.jsonObject(with: Data(contentsOf: operations))
        let request = json as? [String: Any]
        let key = request?["edit"] as? String
        let list = (json ?? []) as? [[String: Any]] ?? request?["ops"] as? [[String: Any]] ?? []
        let ops = list.compactMap { $0["op"] as? String }
        calls.append("edit \(ops.joined(separator: ","))")
        try answer()
        // inkctl refuses every request to a plugin turned off, a question too (#579).
        if failEdit == .helperOff { throw .helperOff }
        if ops != ["openNote"] {
            if let failEdit, !writesBeforeFailing { throw failEdit }
            let loss = losesEdit
            losesEdit = nil
            if loss == .notDone { throw lost() }
            switch key.flatMap({ ledger?[$0] }) {
            case .done?: return EditAnswer(openNote: openNote)
            case .started?: throw .unanswered(.failed("edit-unknown"), ended: true)
            case .refused?, .neverStarted?, .noLedger?, nil: break
            }
            sent.append(contentsOf: list)
            write(loss == .other ? Self.otherNote : onEdit(read(note)), to: note)
            if let failEdit { throw failEdit }
            if let key { ledger?[key] = loss == .other ? .started : .done }
            if loss != nil { throw lost() }
        }
        return EditAnswer(openNote: openNote)
    }

    public func stage(_ local: URL, for note: String) async throws(ConnectionFailure) -> String {
        calls.append("stage")
        try answer()
        let cut = cutsStage
        cutsStage = false
        let sent = (try? Data(contentsOf: local)) ?? Data()
        parts[note] = cut ? sent.prefix(sent.count / 2) : sent
        if cut, unplugs { throw lost() }
        return digest(parts[note] ?? Data())
    }

    public func swap(_ note: String, part: String, replacing: String?) async throws(ConnectionFailure) -> Bool {
        calls.append("swap")
        try answer()
        if let ink = inksBeforeSwap {
            inksBeforeSwap = nil
            write(read(note) + ink, to: note)
        }
        let loss = losesSwap
        losesSwap = nil
        if loss == .notDone { throw lost() }
        guard let staged = parts[note], digest(staged) == part else { throw .failed("the staged copy is gone") }
        let there = Self.isTheNote(note) ? bytes : others[note]
        guard there.map(digest) == replacing else { return false }
        parts[note] = nil
        write(loss == .other ? Self.otherNote : staged, to: note)
        if loss != nil { throw lost() }
        return true
    }

    public func discard(for note: String) async throws(ConnectionFailure) {
        calls.append("discard")
        try answer()
        parts[note] = nil
    }

    public func pull(_ note: String, to destination: URL) async throws(ConnectionFailure) {
        calls.append("pull")
        try answer()
        guard Self.isTheNote(note) || others[note] != nil else { throw .notFound("\(note) is not on the tablet") }
        try? read(note).write(to: destination)
    }

    /// The tablet's templates (#451): `templateList`, or `failTemplates` when set.
    public var templateList: [PageTemplateChoice] = [.system("style_white"), .system("style_8mm_lines")]
    public var failTemplates: ConnectionFailure?
    /// The call never answers until it is cancelled, as once on the Manta (#531).
    public var templatesHang = false

    public func templates() async throws(ConnectionFailure) -> [PageTemplateChoice] {
        calls.append("templates")
        if templatesHang {
            // timing-independent: a fake for a call that never answers; only its cancel ends it.
            try? await Task.sleep(for: .seconds(3600))
            throw .cancelled
        }
        if let failTemplates { throw failTemplates }
        return templateList
    }
}

/// The note, the folders, the write path and the outlines the suites over a fake tablet share.
extension FakeTablet {
    /// The note every suite edits, in the one folder of the tablet that tests may use.
    public static let note = "/storage/emulated/0/Note/Tests/Edit.note"

    /// A new folder of its own in the temporary folder, which the suite's deinit removes.
    public static func makeFolder(_ name: String) throws -> URL {
        let made = FileManager.default.temporaryDirectory.appending(path: "\(name)-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: made, withIntermediateDirectories: true)
        return made
    }

    /// A new folder holding `Edit.note`, a copy of `content.note`: the folder, the copy and the
    /// fixture's bytes, for a suite that edits a note from the tablet.
    public static func fixtureCopy(_ name: String) throws -> (folder: URL, copy: URL, original: Data) {
        let folder = try makeFolder(name)
        let copy = folder.appending(path: "Edit.note")
        let original = try Fixtures.data("content.note")
        try original.write(to: copy)
        return (folder, copy, original)
    }

    /// The write path over the fake tablet: a copy's hash is its text, a page move adds `moved`, a restore
    /// puts back the backup's bytes, or `macWrite` writes instead when it is given,
    /// and a note's outline is the one `outlines` holds for its text.
    public static func path(
        _ tablet: any TabletConnection, folder: URL, stray: [Int] = [], outlines: [String: NoteOutline] = [:],
        macWrite: (@Sendable (TabletOperation, URL) throws -> Data)? = nil,
        now: @escaping @Sendable () -> Date = { Date() }
    ) -> WritePath {
        WritePath(
            tablet: tablet,
            backups: NoteBackups(folder: folder.appending(path: "Backups"), now: now),
            hash: { url in text(try Data(contentsOf: url)) },
            macWrite: macWrite ?? { operation, url in
                if case .restoreBackup(let backup, _) = operation.change { return try Data(contentsOf: backup) }
                return try Data(contentsOf: url) + Data("moved".utf8)
            },
            untouchedChanged: { _, _, _ in stray },
            outline: { url in
                let text = String(bytes: try Data(contentsOf: url), encoding: .utf8) ?? ""
                guard let outline = outlines[text] else { throw CocoaError(.fileReadCorruptFile) }
                return outline
            },
            now: now)
    }

    /// Two pages, `P1` and `P2`, with these element boxes on the first, by number from 1.
    public static func outline(_ boxes: [Int: EditRect]) -> NoteOutline {
        NoteOutline(pages: [.init(id: "P1", boxes: boxes), .init(id: "P2", boxes: [:])])
    }
}

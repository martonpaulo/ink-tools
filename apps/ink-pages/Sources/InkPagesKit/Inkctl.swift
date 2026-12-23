// The app's only way to the tablet: the `inkctl` command line, never ADB itself (owner, 2026-11-16,
// #262). Every read passes --read-only, so inkctl refuses any command that would change the tablet;
// only the write path's calls, `note edit` and `files stage`, `swap` and `unstage`, write (#313, #891).
import PortableFoundation

public struct Inkctl: Sendable, TabletWriting {
    /// The folders a Finder-launched app looks in: its PATH lacks the ones a shell adds. inkctl's
    /// own install links it into ~/.local/bin (cli/inkctl/README.md).
    public static func searchFolders(home: URL, path: String?) -> [URL] {
        let standard = [
            home.appending(path: ".local/bin", directoryHint: .isDirectory),
            URL(filePath: "/opt/homebrew/bin", directoryHint: .isDirectory),
            URL(filePath: "/usr/local/bin", directoryHint: .isDirectory),
        ]
        let fromPath = (path ?? "").split(separator: ":").map { URL(filePath: String($0), directoryHint: .isDirectory) }
        var seen = Set<String>()
        return (standard + fromPath).filter { seen.insert($0.path(percentEncoded: false)).inserted }
    }

    /// The first `inkctl` that can run, in `searchFolders` order.
    public static func locate(in folders: [URL]) -> URL? {
        folders.map { $0.appending(path: "inkctl", directoryHint: .notDirectory) }
            .first { FileManager.default.isExecutableFile(atPath: $0.path(percentEncoded: false)) }
    }

    public let executable: URL?
    /// The child's environment: its PATH also holds the search folders, for `adb` and `python3`.
    public let environment: [String: String]

    /// How long each call may take before it is stopped.
    let limits: InkctlLimits

    public init(executable: URL?, environment: [String: String], limits: InkctlLimits = InkctlLimits()) {
        self.executable = executable
        self.environment = environment
        self.limits = limits
    }

    /// The inkctl of this Mac, found as `searchFolders` says.
    public static func system() -> Inkctl {
        let process = ProcessInfo.processInfo.environment
        let folders = searchFolders(
            home: FileManager.default.homeDirectoryForCurrentUser, path: process["PATH"])
        var environment = process
        environment["PATH"] =
            (folders.map { $0.path(percentEncoded: false) } + ["/usr/bin", "/bin", "/usr/sbin", "/sbin"])
            .joined(separator: ":")
        return Inkctl(executable: locate(in: folders), environment: environment)
    }

    /// One folder of the tablet: `inkctl --json --read-only files ls PATH`.
    public func list(folder: String) async throws(InkctlFailure) -> TabletListing {
        let result = try await run(["files", "ls", folder])
        do {
            return try TabletListing.parse(result.stdout)
        } catch {
            throw .failed(String(localized: "inkctl answered something that is not a folder listing."))
        }
    }

    /// The size and time of one note: `inkctl --json --read-only files ls PATH` of the note itself
    /// lists that one file (#315). A listing without it means the note is gone.
    public func stamp(of tabletPath: String) async throws(InkctlFailure) -> NoteStamp {
        guard !tabletPath.hasPrefix("-") else {
            throw .failed(String(localized: "\(tabletPath) is not a path inkctl can read."))
        }
        let listing = try await list(folder: tabletPath)
        let name = (tabletPath as NSString).lastPathComponent
        guard let entry = listing.entries.first(where: { $0.name == name && !$0.isFolder }) else {
            throw .notFound(String(localized: "\(tabletPath) is not on the tablet."))
        }
        return NoteStamp(bytes: entry.bytes, modified: entry.modified)
    }

    /// Copies one note to `destination` with `inkctl --json --read-only files pull --allow-notes`:
    /// the owner picks the note, so the notes folder is allowed. The copy lands under a temporary
    /// name beside `destination` and replaces it only when inkctl succeeds, so a failed pull
    /// never leaves half a note or removes the last good copy.
    public func pull(_ tabletPath: String, to destination: URL) async throws(InkctlFailure) {
        guard !tabletPath.hasPrefix("-") else {
            throw .failed(String(localized: "\(tabletPath) is not a path inkctl can copy."))
        }
        let folder = destination.deletingLastPathComponent()
        let partial = folder.appending(path: ".\(destination.lastPathComponent).\(UUID().uuidString).partial")
        let files = FileManager.default
        do {
            try files.createDirectory(at: folder, withIntermediateDirectories: true)
        } catch {
            let path = folder.path(percentEncoded: false)
            throw .failed(String(localized: "The app could not make the folder \(path): \(error.localizedDescription)"))
        }
        defer { try? files.removeItem(at: partial) }
        _ = try await run(
            ["files", "pull", "--allow-notes", tabletPath, partial.path(percentEncoded: false)], .transfer)
        guard !Task.isCancelled else { throw .cancelled }
        guard files.fileExists(atPath: partial.path(percentEncoded: false)) else {
            throw .failed(String(localized: "inkctl reported a copy, but no file arrived."))
        }
        do {
            if files.fileExists(atPath: destination.path(percentEncoded: false)) {
                _ = try files.replaceItemAt(destination, withItemAt: partial)
            } else {
                try files.moveItem(at: partial, to: destination)
            }
        } catch {
            throw .failed(String(localized: "The copy could not be saved: \(error.localizedDescription)"))
        }
    }

    /// Applies the tablet helper's operations, a JSON file, to one note (`inkctl --json note edit`,
    /// #312): the write path's route T. `--allow-notes`: the owner picks the note.
    public func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer {
        struct Answer: Decodable { let openNote: String? }
        guard !note.hasPrefix("-") else { throw .failed(String(localized: "\(note) is not a path inkctl can edit.")) }
        let result = try await launched(
            ["note", "edit", "--allow-notes", note, operations.path(percentEncoded: false)], .edit)
        guard result.exitCode == 0 else { throw InkctlFailure.fromEdit(result) }
        do {
            return EditAnswer(openNote: try JSONDecoder().decode(Answer.self, from: result.stdout).openNote)
        } catch {
            throw .unanswered(
                .failed(String(localized: "inkctl answered something that is not the helper's answer.")), ended: false)
        }
    }

    /// What became of an edit, from the ledger Device Link keeps (`inkctl --json --read-only note
    /// edit-result`, #888). An inkctl or a Device Link older than the ledger refuses the question as
    /// wrong usage, which is `noLedger`.
    public func result(of edit: EditKey) async throws(InkctlFailure) -> EditState {
        let result = try await launched(["note", "edit-result", edit.text], .question)
        if result.exitCode == InkctlFailure.usageExit { return .noLedger }
        guard result.exitCode == 0 else {
            throw .from(exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr)
        }
        guard let state = EditState(answer: result.stdout, to: edit) else {
            throw .failed(String(localized: "inkctl answered something that is not the state of the edit."))
        }
        return state
    }

    /// The note on the tablet's screen (`inkctl --json --read-only note current`, #320), with
    /// `--no-wake` when a sleeping tablet must stay asleep (#316).
    public func openNote(waking: Bool) async throws(InkctlFailure) -> OpenNote {
        struct Answer: Decodable {
            let note: String?
            let asleep: Bool?
        }
        let result = try await run(["note", "current"] + (waking ? [] : ["--no-wake"]))
        let answer: Answer
        do {
            answer = try JSONDecoder().decode(Answer.self, from: result.stdout)
        } catch {
            throw .failed(String(localized: "inkctl answered something that is not the tablet's open note."))
        }
        if answer.asleep == true { return .asleep }
        return answer.note.map(OpenNote.note) ?? .noNote
    }

    /// Copies the Mac's file beside one note (`inkctl --json files stage`, #891). An inkctl older than
    /// the command refuses it as wrong usage, so the edit is refused: never a push over the note.
    public func stage(_ local: URL, for note: String) async throws(InkctlFailure) -> String {
        struct Answer: Decodable { let sha256: String }
        try writable(note)
        let result = try await run(["files", "stage", local.path(percentEncoded: false), note], .push)
        guard let answer = try? JSONDecoder().decode(Answer.self, from: result.stdout) else {
            throw .failed(String(localized: "inkctl reported a copy, but no file arrived."))
        }
        return answer.sha256
    }

    /// Puts the staged copy in the note's place (`inkctl --json files swap`, #891).
    public func swap(_ note: String, part: String, replacing: String?) async throws(InkctlFailure) -> Bool {
        try writable(note)
        let result = try await launched(
            ["files", "swap", note, "--part", part, "--replaces", replacing ?? "absent"], .push)
        if result.exitCode == InkctlFailure.staleExit { return false }
        guard result.exitCode == 0 else {
            throw .from(exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr)
        }
        return true
    }

    /// Removes a staged copy that was never put in place (`inkctl --json files unstage`, #891).
    public func discard(for note: String) async throws(InkctlFailure) {
        try writable(note)
        _ = try await run(["files", "unstage", note], .push)
    }

    private func writable(_ note: String) throws(InkctlFailure) {
        guard !note.hasPrefix("-") else { throw .failed(String(localized: "\(note) is not a path inkctl can write.")) }
    }

    /// The tablet's page templates (`inkctl --json --read-only note templates`, #451), from Device
    /// Link's helper: the system ones by name, the PNGs in `MyStyle/` by full path.
    public func templates() async throws(InkctlFailure) -> [PageTemplateChoice] {
        let result = try await run(["note", "templates"])
        do {
            return try TabletTemplates.parse(result.stdout)
        } catch {
            throw .failed(String(localized: "inkctl answered something that is not the tablet's template list."))
        }
    }

    /// Runs a command that must succeed.
    private func run(_ arguments: [String], _ kind: InkctlCall = .question) async throws(InkctlFailure)
        -> CommandResult
    {
        let result = try await launched(arguments, kind)
        guard result.exitCode == 0 else {
            throw .from(exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr)
        }
        return result
    }

    /// Runs a command to its end, whatever its exit code. A command that writes and is stopped, or
    /// whose output is lost, can have changed the tablet, so its failure is `unanswered` (#888).
    private func launched(_ arguments: [String], _ kind: InkctlCall) async throws(InkctlFailure) -> CommandResult {
        guard let executable else { throw .missing }
        do {
            return try await InkctlProcess.launch(
                executable, ["--json"] + (kind.writes ? [] : ["--read-only"]) + arguments, environment,
                limit: limits.limit(of: kind), grace: limits.grace)
        } catch is CancellationError {
            throw .cancelled
        } catch let lost as InkctlProcess.OutputLost {
            let failure = InkctlFailure.failed(lost.words)
            throw kind.writes ? .unanswered(failure, ended: false) : failure
        } catch {
            throw .failed(String(localized: "inkctl could not start: \(error.localizedDescription)"))
        }
    }
}

extension TabletListing {
    /// Decodes inkctl's JSON, keeping only folders and `.note` files: folders first, then notes,
    /// each by name as Finder sorts it. Anything that is not that JSON throws.
    public static func parse(_ data: Data) throws -> TabletListing {
        let raw = try JSONDecoder().decode(TabletListing.self, from: data)
        let kept = raw.entries.filter { $0.isFolder || isNote($0.name) }
        let sorted = kept.sorted { left, right in
            if left.isFolder != right.isFolder { return left.isFolder }
            return left.name.localizedStandardCompare(right.name) == .orderedAscending
        }
        return TabletListing(path: raw.path, entries: sorted)
    }
}

extension EditState {
    /// Reads `note edit-result`; nil for an answer about another edit or one that says no state.
    init?(answer: Data, to edit: EditKey) {
        struct Saved: Decodable {
            let refusal: String?
            let written: Int
            let partial: Bool
        }
        struct Answer: Decodable {
            let edit: String
            let state: String
            let answer: Saved?
        }
        guard let read = try? JSONDecoder().decode(Answer.self, from: answer), read.edit == edit.text else {
            return nil
        }
        switch (read.state, read.answer) {
        case ("done", _?): self = .done
        case ("refused", let saved?):
            guard let name = saved.refusal else { return nil }
            self = .refused(EditRefusal(name: name, written: saved.written, partial: saved.partial))
        case ("started", nil): self = .started
        case ("none", nil): self = .neverStarted
        case ("no-ledger", nil): self = .noLedger
        default: return nil
        }
    }
}

import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

/// The inkctl client against a fake `inkctl`: a shell script that records its arguments and answers
/// as the real one does. The real tablet is never reached.
@Suite final class InkctlTests: FolderSuite {
    init() throws {
        try super.init("inkctl-tests")
    }

    /// A fake inkctl whose body is `script`; it writes its arguments, one per line, to `args`.
    /// `fake-inkctl.sh` says why the program itself is never written here.
    func fake(_ script: String) throws -> Inkctl {
        let body = folder.appending(path: "inkctl-body.sh")
        try "printf '%s\\n' \"$@\" > '\(folder.appending(path: "args").path(percentEncoded: false))'\n\(script)\n"
            .write(to: body, atomically: true, encoding: .utf8)
        return Inkctl(
            executable: URL(filePath: #filePath).deletingLastPathComponent().appending(path: "fake-inkctl.sh"),
            environment: ["PATH": "/usr/bin:/bin", "FAKE_INKCTL_BODY": body.path(percentEncoded: false)])
    }

    func arguments() throws -> [String] {
        try String(contentsOf: folder.appending(path: "args"), encoding: .utf8).split(separator: "\n").map(String.init)
    }

    @Test func listsAFolderReadOnly() async throws {
        let inkctl = try fake(
            #"echo '{"path": "/storage/emulated/0/Note", "entries": [{"name": "A.note", "type": "file", "bytes": 5, "modified": "x"}]}'"#
        )
        let listing = try await inkctl.list(folder: "Note")
        #expect(listing.entries.map(\.name) == ["A.note"])
        #expect(try arguments() == ["--json", "--read-only", "files", "ls", "Note"])
    }

    @Test func theWritePathsEditSendsTheOperationsWithoutReadOnly() async throws {
        let inkctl = try fake(#"echo '{"ok": true, "openNote": "/storage/emulated/0/Note/B.note", "results": []}'"#)
        let operations = folder.appending(path: "ops.json")
        let answer = try await inkctl.edit(note: "/storage/emulated/0/Note/A.note", operations: operations)
        #expect(answer == EditAnswer(openNote: "/storage/emulated/0/Note/B.note"))
        #expect(
            try arguments() == [
                "--json", "note", "edit", "--allow-notes", "/storage/emulated/0/Note/A.note",
                operations.path(percentEncoded: false),
            ])
    }

    /// Device Link turned off on the tablet: inkctl reads its row in the plugin list and refuses the
    /// edit at once, and the editor says so in its own words, never «no answer in 60 s» (#579).
    @Test func anEditWhileDeviceLinkIsTurnedOffIsRefusedAsTurnedOff() async throws {
        let inkctl = try fake(
            #"echo '{"error": "plugin_off", "message": "Import & Export is turned off on the tablet", "cause": "the plugin list shows Import & Export turned off", "next": "inkctl plugin enable \"Device Link\""}'; exit 1"#
        )
        let operations = folder.appending(path: "ops.json")
        await #expect(throws: InkctlFailure.helperOff) {
            try await inkctl.edit(note: "/storage/emulated/0/Note/A.note", operations: operations)
        }
        let message = WriteFailure.tablet(.helperOff).message
        #expect(message.contains("Import & Export is turned off on the tablet"))
        #expect(message.contains("Settings › Apps › Plugins"))
    }

    /// A note the Mac wrote goes beside the tablet's one, then in its place only while that one is
    /// the note the Mac read (#891).
    @Test func aMacWrittenNoteIsStagedThenSwappedWithoutReadOnly() async throws {
        let note = "/storage/emulated/0/Note/A.note"
        let stage = try fake(#"echo '{"path": "A.note", "part": ".ink-1.part", "bytes": 1, "sha256": "ab"}'"#)
        #expect(try await stage.stage(URL(filePath: "/tmp/a.note"), for: note) == "ab")
        #expect(try arguments() == ["--json", "files", "stage", "/tmp/a.note", note])
        let swap = try fake("echo '{}'")
        #expect(try await swap.swap(note, part: "ab", replacing: "cd"))
        #expect(try arguments() == ["--json", "files", "swap", note, "--part", "ab", "--replaces", "cd"])
        #expect(try await swap.swap(note, part: "ab", replacing: nil))
        #expect(try arguments().suffix(2) == ["--replaces", "absent"])
        try await swap.discard(for: note)
        #expect(try arguments() == ["--json", "files", "unstage", note])
    }

    @Test func aSwapOfANoteThatChangedReplacesNothingAndALostPartIsAFailure() async throws {
        let changed = try fake(#"echo '{"error": "note_changed", "message": "changed"}'; exit 7"#)
        #expect(try await changed.swap("/storage/emulated/0/Note/A.note", part: "ab", replacing: "cd") == false)
        let gone = try fake(#"echo '{"error": "part_changed", "message": "gone"}'; exit 1"#)
        await #expect(throws: InkctlFailure.failed("gone")) {
            try await gone.swap("/storage/emulated/0/Note/A.note", part: "ab", replacing: "cd")
        }
    }

    /// An inkctl older than `files stage` refuses it as wrong usage: the edit stops there.
    @Test func anOlderInkctlRefusesTheCopyBesideTheNote() async throws {
        let old = try fake("echo 'invalid choice: stage' >&2; exit 2")
        await #expect(throws: InkctlFailure.failed("invalid choice: stage")) {
            try await old.stage(URL(filePath: "/tmp/a.note"), for: "/storage/emulated/0/Note/A.note")
        }
    }

    /// The open note is read read-only; without waking, a sleeping tablet answers asleep (#316).
    @Test func theOpenNoteIsReadReadOnlyAndASleepingTabletStaysAsleep() async throws {
        let open = try fake(#"echo '{"note": "/storage/emulated/0/Note/Tests/Edit.note", "page": 2}'"#)
        #expect(try await open.openNote(waking: true) == .note("/storage/emulated/0/Note/Tests/Edit.note"))
        #expect(try arguments() == ["--json", "--read-only", "note", "current"])
        let asleep = try fake(#"echo '{"note": null, "page": null, "asleep": true}'"#)
        #expect(try await asleep.openNote(waking: false) == .asleep)
        #expect(try arguments() == ["--json", "--read-only", "note", "current", "--no-wake"])
        let none = try fake(#"echo '{"note": null, "page": null}'"#)
        #expect(try await none.openNote(waking: false) == .noNote)
    }

    @Test func theTabletsTemplatesAreReadReadOnly() async throws {
        let inkctl = try fake(
            #"echo '{"system": [{"name": "style_white"}, {"name": "style_5mm_grid"}], "custom": [{"name": "week", "path": "/storage/emulated/0/MyStyle/week.png"}]}'"#
        )
        let choices = try await inkctl.templates()
        #expect(
            choices == [
                .system("style_white"), .system("style_5mm_grid"),
                .custom(name: "week", path: "/storage/emulated/0/MyStyle/week.png"),
            ])
        #expect(try arguments() == ["--json", "--read-only", "note", "templates"])
    }

    @Test(arguments: [
        #"{"system": [], "custom": []}"#, #"{"system": [{"name": "style_white"}], "custom": [{"name": "week"}]}"#,
        #"{"system": [{"name": ""}], "custom": []}"#, "[]",
    ])
    func anAnswerThatIsNoTemplateListIsAFailure(answer: String) async throws {
        let inkctl = try fake("echo '\(answer)'")
        await #expect(throws: InkctlFailure.self) { try await inkctl.templates() }
    }

    @Test func thePageInFrontsTemplateComesFirst() {
        let week = PageTemplateChoice.custom(name: "week", path: "/storage/emulated/0/MyStyle/week.png")
        let choices: [PageTemplateChoice] = [.system("style_white"), .system("style_5mm_grid"), week]
        #expect(TabletTemplates.ordered(choices, first: "style_5mm_grid_a5x2").first == .system("style_5mm_grid"))
        #expect(TabletTemplates.ordered(choices, first: "user_week.png").first == week)
        #expect(TabletTemplates.ordered(choices, first: "user_other").map(\.value) == choices.map(\.value))
        #expect(TabletTemplates.ordered(choices, first: nil) == choices)
        #expect(PageTemplateChoice.of(value: week.value) == week)
    }

    @Test func aTabletThatIsNotConnectedIsNamed() async throws {
        let inkctl = try fake(
            #"echo '{"error": "unreachable", "message": "no tablet on USB"}'; echo 'inkctl: no tablet on USB' >&2; exit 3"#
        )
        await #expect(throws: InkctlFailure.notConnected("no tablet on USB")) { try await inkctl.list(folder: "Note") }
    }

    @Test func aMissingInkctlIsNamed() async {
        let inkctl = Inkctl(executable: nil, environment: [:])
        await #expect(throws: InkctlFailure.missing) { try await inkctl.list(folder: "Note") }
    }

    @Test func locateFindsTheFirstExecutableInkctl() throws {
        let program = folder.appending(path: "inkctl").path(percentEncoded: false)
        #expect(
            FileManager.default.createFile(atPath: program, contents: nil, attributes: [.posixPermissions: 0o755]))
        let empty = FileManager.default.temporaryDirectory.appending(path: "no-inkctl-\(UUID().uuidString)")
        #expect(Inkctl.locate(in: [empty, folder]) == folder.appending(path: "inkctl"))
        #expect(Inkctl.locate(in: [empty]) == nil)
    }

    @Test func searchFoldersPutTheInstallFolderFirstAndKeepThePath() {
        let folders = Inkctl.searchFolders(home: URL(filePath: "/Users/someone"), path: "/usr/bin:/opt/homebrew/bin")
        #expect(folders.map { $0.path(percentEncoded: false) }.first == "/Users/someone/.local/bin/")
        #expect(folders.contains { $0.path(percentEncoded: false).hasPrefix("/usr/bin") })
        #expect(folders.filter { $0.path(percentEncoded: false).hasPrefix("/opt/homebrew/bin") }.count == 1)
    }

    @Test func pullCopiesTheNoteAndAllowsTheNotesFolder() async throws {
        // The fake copies a fixed text to the local path it is given, its last argument.
        let inkctl = try fake(#"for last; do :; done; printf 'note bytes' > "$last"; echo '{}'"#)
        let destination = folder.appending(path: "copies/Note/A note.note")
        try await inkctl.pull("Note/A note.note", to: destination)
        #expect(try String(contentsOf: destination, encoding: .utf8) == "note bytes")
        let args = try arguments()
        #expect(
            Array(args.prefix(6)) == ["--json", "--read-only", "files", "pull", "--allow-notes", "Note/A note.note"])
        #expect(
            try FileManager.default.contentsOfDirectory(atPath: destination.deletingLastPathComponent().path()) == [
                "A note.note"
            ])
    }

    @Test func aPullThatFailsHalfWayKeepsTheLastGoodCopy() async throws {
        let destination = folder.appending(path: "copies/A.note")
        try FileManager.default.createDirectory(
            at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("good".utf8).write(to: destination)
        let inkctl = try fake(
            #"for last; do :; done; printf 'half' > "$last"; echo '{"error": "device_error", "message": "cable pulled"}'; exit 1"#
        )
        await #expect(throws: InkctlFailure.failed("cable pulled")) {
            try await inkctl.pull("Note/A.note", to: destination)
        }
        #expect(try String(contentsOf: destination, encoding: .utf8) == "good")
        #expect(
            try FileManager.default.contentsOfDirectory(atPath: destination.deletingLastPathComponent().path()) == [
                "A.note"
            ])
    }

    @Test func aSecondPullReplacesTheFirstCopy() async throws {
        let destination = folder.appending(path: "copies/A.note")
        try FileManager.default.createDirectory(
            at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("old".utf8).write(to: destination)
        let inkctl = try fake(#"for last; do :; done; printf 'new' > "$last"; echo '{}'"#)
        try await inkctl.pull("Note/A.note", to: destination)
        #expect(try String(contentsOf: destination, encoding: .utf8) == "new")
    }

    @Test func aPathThatLooksLikeAnOptionIsRefused() async throws {
        let inkctl = try fake("exit 0")
        await #expect(throws: InkctlFailure.self) {
            try await inkctl.pull("--overwrite", to: folder.appending(path: "x.note"))
        }
    }

    // timing-independent: the limit only turns a hang into a failure; the fake blocks until it is stopped.
    // A busy Mac (load average near 90) took over a minute to start the fake, so the limit is wide.
    /// Cancel stops inkctl at once: the fake blocks until it is stopped, and nothing is left behind.
    @Test(.timeLimit(.minutes(LoadedMac.minutes)))
    func aCancelledPullStopsInkctlAndLeavesNoFile() async throws {
        let started = folder.appending(path: "started")
        let inkctl = try fake(
            "for last; do :; done; printf 'half' > \"$last\"; : > '\(started.path(percentEncoded: false))'; exec tail -f /dev/null"
        )
        let destination = folder.appending(path: "copies/A.note")
        let pull = Task { try await inkctl.pull("Note/A.note", to: destination) }
        while !FileManager.default.fileExists(atPath: started.path(percentEncoded: false)) {
            // A sleep, not a yield, since a spin takes the CPU the fake needs to start.
            // timing-independent: waits on the started file, bounded by the test's time limit.
            try await Task.sleep(for: .milliseconds(10))
        }
        pull.cancel()
        await #expect(throws: InkctlFailure.cancelled) { try await pull.value }
        #expect(
            try FileManager.default.contentsOfDirectory(atPath: destination.deletingLastPathComponent().path()).isEmpty)
    }

    // timing-independent: the bound only turns a stalled call into a failure; it is wide for a loaded Mac.
    /// Every call ends once inkctl exits (#317): `waitUntilExit` on a dispatch thread stayed blocked
    /// after the child had exited, within the first 64 of these calls. The calls run in a task the
    /// test does not await, so a stalled one fails the test at the bound instead of hanging it.
    @Test func manyShortCallsAllEnd() async throws {
        let inkctl = try fake(#"echo '{"path": "/x", "entries": []}'"#)
        let finished = DispatchSemaphore(value: 0)
        Task.detached {
            for _ in 0..<10 {
                await withTaskGroup(of: Void.self) { group in
                    for _ in 0..<64 {
                        group.addTask { _ = try? await inkctl.list(folder: "/x") }
                    }
                }
            }
            finished.signal()
        }
        let ended = await withCheckedContinuation { continuation in
            DispatchQueue.global().async {
                continuation.resume(returning: finished.wait(timeout: .now() + .seconds(LoadedMac.minutes * 60)))
            }
        }
        #expect(ended == .success)
    }
}

/// What an edit's failure says of the note (#888): the outcome inkctl names, never its sentence.
extension InkctlTests {
    static let sentence = "device-link edit: pen-busy: operations 1 to 3 were written"

    @Test(arguments: [
        (#""outcome": "not-sent", "#, 1, InkctlFailure.failed(sentence)),
        (#""outcome": "not-sent", "#, 3, .notConnected(sentence)),
        (
            #""outcome": "refused", "refusal": "pen-busy", "written": 0, "partial": false, "#, 1,
            .refused(EditRefusal(name: "pen-busy"), sentence)
        ),
        (
            #""outcome": "refused", "refusal": "pen-busy", "written": 2, "partial": true, "#, 1,
            .refused(EditRefusal(name: "pen-busy", written: 2, partial: true), sentence)
        ),
        (#""outcome": "refused", "refusal": "pen-busy", "#, 1, .unanswered(.failed(sentence), ended: false)),
        (#""outcome": "unknown", "#, 3, .unanswered(.notConnected(sentence), ended: false)),
        (
            #""outcome": "unknown", "refusal": "edit-unknown", "#, 1,
            .unanswered(.failed(sentence), ended: true)
        ),
        // An inkctl older than the outcome says nothing of the note.
        ("", 2, .unanswered(.failed(sentence), ended: false)),
    ])
    func aFailedEditSaysWhatTheNoteHolds(fields: String, exit: Int, failure: InkctlFailure) async throws {
        let error = exit == 3 ? "unreachable" : "device_error"
        let inkctl = try fake(
            #"echo '{\#(fields)"error": "\#(error)", "message": "\#(Self.sentence)"}'; exit \#(exit)"#)
        await #expect(throws: failure) {
            try await inkctl.edit(
                note: "/storage/emulated/0/Note/A.note", operations: self.folder.appending(path: "o.json"))
        }
    }

    @Test(arguments: [
        (#""done", "answer": {"refusal": null, "written": 1, "partial": false}"#, EditState.done),
        (
            #""refused", "answer": {"refusal": "pen-busy", "written": 2, "partial": true}"#,
            .refused(EditRefusal(name: "pen-busy", written: 2, partial: true))
        ),
        (#""started""#, .started), (#""none""#, .neverStarted), (#""no-ledger""#, .noLedger),
    ])
    func theStateOfAnEditIsReadByItsKey(answer: String, state: EditState) async throws {
        let key = EditKey()
        let inkctl = try fake(#"echo '{"edit": "\#(key.text)", "state": \#(answer)}'"#)
        #expect(try await inkctl.result(of: key) == state)
        #expect(try arguments() == ["--json", "--read-only", "note", "edit-result", key.text])
        // The answer about another edit says nothing of this one.
        await #expect(throws: InkctlFailure.self) { try await inkctl.result(of: EditKey()) }
    }

    @Test func anInkctlOlderThanTheLedgerKnowsNoEdit() async throws {
        let inkctl = try fake("echo 'invalid choice: edit-result' >&2; exit 2")
        #expect(try await inkctl.result(of: EditKey()) == .noLedger)
    }

    // timing-independent: the limit only turns a hang into a failure; the fake blocks until it is killed.
    /// An inkctl that ignores the first signal is gone after its time limit, and after a cancel; an
    /// edit it was sending may be in the note, so nobody reads the stop as a refusal.
    @Test(.timeLimit(.minutes(LoadedMac.minutes)), arguments: [false, true])
    func anInkctlThatIgnoresTheFirstSignalIsKilled(cancelled: Bool) async throws {
        let pid = folder.appending(path: "pid")
        let script = try fake(
            "trap '' TERM; echo $$ > '\(pid.path(percentEncoded: false)).new'; mv '\(pid.path(percentEncoded: false)).new' '\(pid.path(percentEncoded: false))'; exec tail -f /dev/null"
        )
        let limit = Duration.seconds(cancelled ? 3600 : 2)
        let inkctl = Inkctl(
            executable: script.executable, environment: script.environment,
            limits: InkctlLimits(answer: limit, copy: limit, grace: .milliseconds(100)))
        let operations = folder.appending(path: "o.json")
        let edit = Task { try await inkctl.edit(note: "/storage/emulated/0/Note/A.note", operations: operations) }
        if cancelled {
            while !FileManager.default.fileExists(atPath: pid.path(percentEncoded: false)) {
                // timing-independent: waits on the fake's own file, bounded by the test's time limit.
                try await Task.sleep(for: .milliseconds(10))
            }
            edit.cancel()
        }
        let failure = await #expect(throws: InkctlFailure.self) { try await edit.value }
        if cancelled {
            #expect(failure == .cancelled)
        } else {
            guard case .unanswered(.failed, ended: false) = failure else {
                Issue.record("\(String(describing: failure))")
                return
            }
        }
        // On a loaded Mac the limit can end the fake before it wrote its number: then there is none to look for.
        if let child = (try? String(contentsOf: pid, encoding: .utf8)).flatMap({ pid_t($0.dropLast()) }) {
            #expect(kill(child, 0) == -1)
        }
    }
}

@Suite struct IssueReportTests {
    @Test func theLinkFillsTheBugFormWithTheBuildAndNothingElse() throws {
        let url = try #require(
            IssueReport.url(version: "0.1.0", build: "100", releaseDate: "2026-11-25", macOS: "27.2.0"))
        let items = try #require(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems)
        #expect(url.absoluteString.hasPrefix("https://github.com/martonpaulo/ink-tools/issues/new?"))
        #expect(items.map(\.name) == ["template", "title", "tool", "version", "system"])
        let value = { (name: String) in items.first { $0.name == name }?.value }
        #expect(value("template") == "bug_report.yml" && value("title") == "Ink Pages: ")
        #expect(value("version") == "0.1.0 (100), released 2026-11-25" && value("system") == "macOS 27.2.0")
    }

    @Test func theBugFormOffersThisAppAsATool() throws {
        let form = URL(filePath: #filePath).deletingLastPathComponent()
            .appending(path: "../../../../.github/ISSUE_TEMPLATE/bug_report.yml")
        let text = try String(contentsOf: form.standardized, encoding: .utf8)
        #expect(text.contains("- \(IssueReport.toolOption)\n"))
        #expect(["tool", "version", "system"].allSatisfy { text.contains("id: \($0)\n") })
    }
}

import Foundation
import InkPagesKit
import Testing

/// The one-time move of what a build under an earlier name kept (#461, #931), on a temporary folder
/// and throwaway defaults domains. Each domain is named by an absolute path in a temporary folder,
/// so its plist is written there, never in `~/Library/Preferences`, where a removed domain still
/// leaves its empty file (#644).
@Suite struct LegacyNamesTests {
    let support = FileManager.default.temporaryDirectory.appending(path: "legacy-names-\(UUID().uuidString)")
    let domains = FileManager.default.temporaryDirectory.appending(path: "legacy-names-defaults-\(UUID().uuidString)")
    var newDomain: String { domains.appending(path: "new").path }
    let defaults = UserDefaults.standard

    init() throws {
        try FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        try FileManager.default.createDirectory(at: domains, withIntermediateDirectories: true)
    }

    func cleanUp() {
        try? FileManager.default.removeItem(at: support)
        for name in names { defaults.removePersistentDomain(forName: name.domain) }
        defaults.removePersistentDomain(forName: newDomain)
        try? FileManager.default.removeItem(at: domains)
    }

    /// A test that names a defaults domain or suite by a plain name leaves a plist in
    /// `~/Library/Preferences` (#644): every one in the tests is an absolute path.
    @Test func noTestNamesADefaultsDomainOutsideATemporaryFolder() throws {
        // Every test target's folder, the app's too, not only this file's own (#905).
        let tests = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        let files = try FileManager.default.subpathsOfDirectory(atPath: tests.path)
            .filter { $0.hasSuffix(".swift") }.map { tests.appending(path: $0) }
        for folder in ["InkPagesKitTests/", "InkPagesTests/"] {
            #expect(files.contains { $0.path.contains("/\(folder)") })
        }
        let named = /UserDefaults\(suiteName:|PersistentDomain\(.*forName: *"|Domain *= *"/
        for file in files {
            for (number, line) in try String(contentsOf: file, encoding: .utf8).split(separator: "\n").enumerated()
            where line.contains(named) && !line.contains("named = ") {
                Issue.record("\(file.lastPathComponent):\(number + 1) names a defaults domain by name: \(line)")
            }
        }
        #expect((names.map(\.domain) + [newDomain]).allSatisfy { $0.hasPrefix("/") })
    }

    /// The app's own earlier names, each with a defaults domain in the temporary folder.
    var names: [LegacyNames.Name] {
        LegacyNames.earlier.map {
            .init(named: $0.named, identifier: $0.identifier, domain: domains.appending(path: $0.identifier).path)
        }
    }

    func migrate(
        caches: URL? = nil, files: FileManager = .default, trash: @escaping LegacyNames.Trash = { _ in }
    ) -> [LegacyNames.Report] {
        LegacyNames.migrate(
            support: support, caches: caches, defaults: defaults, newDomain: newDomain, names: names, files: files,
            trash: trash)
    }

    static let nothing = LegacyNames.Report(
        named: .nothingToMove, identifier: .nothingToMove, defaults: .nothingToMove)

    func write(_ text: String, at path: String) throws {
        let file = support.appending(path: path)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(text.utf8).write(to: file)
    }

    func writeTheBackupsOfBothNames() throws {
        try write("newer", at: "Note Editor/Backups/x")
        try write("older", at: "Ink Notebook Editor/Backups/x")
    }

    func read(_ path: String) -> String? {
        (try? Data(contentsOf: support.appending(path: path))).flatMap { String(bytes: $0, encoding: .utf8) }
    }

    @Test func theEarlierNamesAreBothKnownNewestFirst() {
        defer { cleanUp() }
        #expect(LegacyNames.earlier.map(\.named) == ["Note Editor", "Ink Notebook Editor"])
        #expect(
            LegacyNames.earlier.map(\.identifier) == [
                "com.martonpaulo.inktools.noteeditor", "com.martonpaulo.inktools.notebookeditor",
            ])
        #expect(LegacyNames.earlier.allSatisfy { $0.domain == $0.identifier })
    }

    @Test func aFirstLaunchFindsNothingToMove() {
        defer { cleanUp() }
        #expect(migrate() == [Self.nothing, Self.nothing])
        #expect(!FileManager.default.fileExists(atPath: AppFolders.backups(in: support).path))
    }

    @Test(arguments: 0..<2)
    func movesTheBackupsThePicturesTheCopiesAndTheDefaultsOfEitherName(index: Int) throws {
        defer { cleanUp() }
        let old = names[index]
        try write("backup", at: "\(old.named)/Backups/Note_a.note/1.note")
        try write("picture", at: "\(old.named)/Pictures/a.png")
        try write("copy", at: "\(old.identifier)/From Tablet/Note/a.note")
        defaults.setPersistentDomain(["NSWindow Frame open-from-tablet": "1 2 3 4"], forName: old.domain)

        let reports = migrate()

        #expect(reports[index] == LegacyNames.Report(named: .moved, identifier: .moved, defaults: .moved))
        #expect(reports[1 - index] == Self.nothing)
        #expect(read("Ink Pages/Backups/Note_a.note/1.note") == "backup")
        #expect(read("Ink Pages/Pictures/a.png") == "picture")
        #expect(read("com.martonpaulo.inktools.inkpages/From Tablet/Note/a.note") == "copy")
        #expect(
            defaults.persistentDomain(forName: newDomain)?["NSWindow Frame open-from-tablet"] as? String == "1 2 3 4")
        #expect(
            migrate()[index]
                == LegacyNames.Report(named: .nothingToMove, identifier: .nothingToMove, defaults: .keptBoth))
    }

    @Test func withBothEarlierNamesTheNewestMovesAndTheOlderStays() throws {
        defer { cleanUp() }
        try writeTheBackupsOfBothNames()
        try write("older copy", at: "com.martonpaulo.inktools.notebookeditor/From Tablet/a.note")
        defaults.setPersistentDomain(["key": "newer"], forName: names[0].domain)
        defaults.setPersistentDomain(["key": "older"], forName: names[1].domain)

        let reports = migrate()

        #expect(reports.map(\.named) == [.moved, .keptBoth])
        #expect(reports.map(\.identifier) == [.nothingToMove, .moved])
        #expect(reports.map(\.defaults) == [.moved, .keptBoth])
        #expect(read("Ink Pages/Backups/x") == "newer")
        #expect(read("Ink Notebook Editor/Backups/x") == "older")
        #expect(read("com.martonpaulo.inktools.inkpages/From Tablet/a.note") == "older copy")
        #expect(defaults.persistentDomain(forName: newDomain)?["key"] as? String == "newer")
    }

    /// Refuses to move one folder, as a disk error would.
    final class RefusingFiles: FileManager, @unchecked Sendable {
        struct Refused: Error {}
        let refused: String
        init(refused: String) {
            self.refused = refused
            super.init()
        }
        override func moveItem(at source: URL, to destination: URL) throws {
            if source.lastPathComponent == refused { throw Refused() }
            try super.moveItem(at: source, to: destination)
        }
    }

    @Test func aFailedMoveKeepsTheOldFolderAndTheNextLaunchMovesIt() throws {
        defer { cleanUp() }
        try writeTheBackupsOfBothNames()
        try write("copy", at: "com.martonpaulo.inktools.noteeditor/From Tablet/a.note")

        let first = migrate(files: RefusingFiles(refused: "Note Editor"))

        guard case .failed(let reason) = first[0].named else {
            Issue.record("a refused move is a failure, got \(first[0].named)")
            return
        }
        #expect(reason.hasPrefix("Note Editor"))
        // The older folder never takes the place the newer one still needs.
        #expect(first[1].named == .waits)
        #expect(first[0].identifier == .moved)
        #expect(read("Note Editor/Backups/x") == "newer")

        #expect(migrate().map(\.named) == [.moved, .keptBoth])
        #expect(read("Ink Pages/Backups/x") == "newer")
        #expect(read("Ink Notebook Editor/Backups/x") == "older")
    }

    @Test func neverOverwritesWhatTheNewNameAlreadyHolds() throws {
        defer { cleanUp() }
        try write("old", at: "Ink Notebook Editor/Backups/x")
        try write("new", at: "Ink Pages/Backups/x")
        defaults.setPersistentDomain(["key": "old"], forName: names[1].domain)
        defaults.setPersistentDomain(["key": "new"], forName: newDomain)

        let report = migrate()[1]

        #expect(report.named == .keptBoth && report.defaults == .keptBoth)
        #expect(read("Ink Pages/Backups/x") == "new")
        #expect(read("Ink Notebook Editor/Backups/x") == "old")
        #expect(defaults.persistentDomain(forName: newDomain)?["key"] as? String == "new")
    }

    /// A trash of the test's own, so no test puts anything in the user's Trash.
    func trash(into folder: URL) -> LegacyNames.Trash {
        { item in
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: item, to: folder.appending(path: item.lastPathComponent))
        }
    }

    @Test func movesTheOldCachesFolderToTheTrashOnce() throws {
        defer { cleanUp() }
        try write("index", at: "Caches/com.martonpaulo.inktools.notebookeditor/Index/a.json")
        try write("newer index", at: "Caches/com.martonpaulo.inktools.noteeditor/Index/a.json")
        try write("new index", at: "Caches/com.martonpaulo.inktools.inkpages/Index/a.json")
        try write("other", at: "Caches/com.example.other/x")
        let caches = support.appending(path: "Caches")
        let bin = trash(into: support.appending(path: "Trash"))

        #expect(migrate(caches: caches, trash: bin).map(\.caches) == [.trashed, .trashed])
        for name in names {
            #expect(!FileManager.default.fileExists(atPath: caches.appending(path: name.identifier).path))
        }
        #expect(read("Trash/com.martonpaulo.inktools.noteeditor/Index/a.json") == "newer index")
        #expect(read("Trash/com.martonpaulo.inktools.notebookeditor/Index/a.json") == "index")
        #expect(read("Caches/com.martonpaulo.inktools.inkpages/Index/a.json") == "new index")
        #expect(read("Caches/com.example.other/x") == "other")
        #expect(migrate(caches: caches, trash: bin).map(\.caches) == [.nothingToMove, .nothingToMove])
    }

    @Test func aCachesFolderTheTrashRefusesStaysAndSaysWhy() throws {
        defer { cleanUp() }
        try write("index", at: "Caches/com.martonpaulo.inktools.notebookeditor/Index/a.json")
        struct Refused: Error {}

        let report = migrate(caches: support.appending(path: "Caches"), trash: { _ in throw Refused() })[1]

        guard case .failed(let reason) = report.caches else {
            Issue.record("a refused trash is a failure, got \(report.caches)")
            return
        }
        #expect(reason.hasPrefix(names[1].identifier))
        #expect(read("Caches/com.martonpaulo.inktools.notebookeditor/Index/a.json") == "index")
    }
}

import Foundation
import InkPagesKit
import Testing

@testable import InkPages

/// No test reaches the user's own folders (#931): an empty folder one left under the app's name kept
/// the earlier name's backups from moving to it.
@Suite struct AppFoldersTests {
    @MainActor @Test func aTestGetsTemporaryFoldersNeverTheUsersOwn() throws {
        let temporary = FileManager.default.temporaryDirectory.path
        let folders = [
            try AppFolders.support(), try #require(AppFolders.caches()), try PictureImport.folder(),
            NoteIndexer.defaultStore().root, TabletBrowser.defaultCopies().root,
        ]
        for folder in folders { #expect(folder.path.hasPrefix(temporary), "\(folder.path)") }
    }

    /// `AppFolders` is the one door to them, so no other source names the system's folder.
    @Test func onlyAppFoldersNamesTheSystemsFolders() throws {
        let package = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent()
        let sources = try #require(
            FileManager.default.enumerator(at: package.appending(path: "Sources"), includingPropertiesForKeys: nil))
        var read = 0
        for case let file as URL in sources where file.pathExtension == "swift" {
            read += 1
            guard file.lastPathComponent != "AppFolders.swift" else { continue }
            let text = try String(contentsOf: file, encoding: .utf8)
            for name in ["applicationSupportDirectory", "cachesDirectory"] where text.contains(name) {
                Issue.record("\(file.lastPathComponent) names \(name): go through AppFolders")
            }
        }
        #expect(read > 50)
    }
}

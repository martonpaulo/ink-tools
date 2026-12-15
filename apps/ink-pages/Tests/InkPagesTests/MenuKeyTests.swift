import Foundation
import SwiftUI
import Testing

@testable import InkPages

/// Every menu key of the app belongs to one item (#658): View › Keywords and View › Show Style
/// once shared Option-Command-4, and Insert › Text Box shared View › Show Toolbar's
/// Option-Command-T.
@MainActor
struct MenuKeyTests {
    @Test func noTwoMenuItemsShareAKeyAndItsModifiers() {
        var seen: [String: String] = [:]
        let named = MenuKey.allCases.map { (String(describing: $0), $0.shortcut) }
        let system = MenuKey.system.map { ("system", $0) }
        for (name, shortcut) in named + system {
            let key = "\(shortcut.key.character)|\(shortcut.modifiers.rawValue)"
            #expect(seen[key] == nil, "\(name) takes the key of \(seen[key] ?? "")")
            seen[key] = name
        }
    }

    @Test func showStyleAndKeywordsHaveTheirOwnKeys() {
        #expect(!Self.same(MenuKey.showStyle.shortcut, MenuKey.keywords.shortcut))
        #expect(Self.same(MenuKey.showStyle.shortcut, KeyboardShortcut("i", modifiers: [.option, .command])))
    }

    /// A menu key set outside `MenuKey` escapes the check above. Dialog buttons keep the system's
    /// Return and Escape, and the Open from Tablet window's own buttons, which are no menu items,
    /// keep theirs.
    @Test func everyMenuKeyIsSetInTheTable() throws {
        let sources = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appending(path: "Sources/InkPages")
        let own = ["MenuKeys.swift", "OpenFromTablet.swift"]
        let files = try FileManager.default.contentsOfDirectory(at: sources, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "swift" && !own.contains($0.lastPathComponent) }
        #expect(files.count > 10)
        let literal = /keyboardShortcut\(\s*"|KeyboardShortcut\(/
        for file in files {
            let text = try String(contentsOf: file, encoding: .utf8)
            for (number, line) in text.split(separator: "\n", omittingEmptySubsequences: false).enumerated()
            where line.contains(literal) {
                Issue.record("\(file.lastPathComponent):\(number + 1) sets a key outside MenuKey: \(line)")
            }
        }
    }

    private static func same(_ one: KeyboardShortcut, _ other: KeyboardShortcut) -> Bool {
        one.key.character == other.key.character && one.modifiers == other.modifiers
    }
}

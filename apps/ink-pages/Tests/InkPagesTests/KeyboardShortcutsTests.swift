import Foundation
import SwiftUI
import Testing

@testable import InkPages

/// Help › Keyboard Shortcuts lists every key the app handles, read from the tables the menus and
/// the window's handlers read, and nothing else (#521).
@MainActor
struct KeyboardShortcutsTests {
    private var groups: [(group: ShortcutGroup, entries: [ShortcutEntry])] { ShortcutList.groups }

    @Test func everyMenuItemIsListedInItsMenuWithItsKey() {
        for key in MenuKey.allCases {
            let entries = groups.first { $0.group == key.menu }?.entries ?? []
            let entry = entries.first { $0.title == key.title }
            #expect(entry?.keys.first == ShortcutKeys(key.shortcut), "\(key) is not listed under its menu")
        }
    }

    @Test func everyPageKeyIsListedAndNoneTwice() {
        // A Go item's line also shows the page keys of its move; the arrows turn pages and nudge a
        // selection, two lines, which the Pages group's footer tells apart.
        let menuKeys = MenuKey.allCases.map { ShortcutKeys($0.shortcut) }
        #expect(!pageEntries.flatMap(\.keys).contains { menuKeys.contains($0) })
        for entry in groups.flatMap(\.entries) {
            #expect(entry.keys.count == Set(entry.keys.map(\.text)).count, "\(entry.title) shows a key twice")
        }
        let all = groups.flatMap(\.entries).flatMap(\.keys).filter { $0.modifiers.isEmpty }
        let listed = Set(all.map(\.key))
        let handled = Set(PageKeys.moves.keys).union(PageKeys.nudges.keys)
            .union([PageKeys.openPage, PageKeys.clear, PageKeys.delete, PageKeys.forwardDelete])
            .union(ModeKeys.handleArrows).union([ModeKeys.endText, ModeKeys.placeShape])
        #expect(listed == handled)
        // Shift moves a selection ten steps, with each nudge arrow.
        let far = Set(pageEntries.flatMap(\.keys).filter { $0.modifiers == .shift }.map(\.key))
        #expect(far == Set(PageKeys.nudges.keys))
    }

    @Test func theListHoldsNoEntryTheAppDoesNotHandle() {
        let menus = groups.filter { ![.pages, .modes, .openFromTablet].contains($0.group) }.flatMap(\.entries)
        #expect(menus.count == MenuKey.allCases.count)
        #expect(groups.map(\.group) == ShortcutGroup.allCases)
        #expect(groups.allSatisfy { !$0.entries.isEmpty })
        #expect(groups.flatMap(\.entries).allSatisfy { !$0.keys.isEmpty })
        // Each line of a group has its own name: the list's rows are told apart by it.
        #expect(groups.allSatisfy { Set($0.entries.map(\.id)).count == $0.entries.count })
        let browser = groups.first { $0.group == .openFromTablet }?.entries.flatMap(\.keys) ?? []
        #expect(browser == [ShortcutKeys(OpenFromTabletView.upKey), ShortcutKeys(OpenFromTabletView.refreshKey)])
    }

    /// A key handler set with its own key escapes the list, so each one reads `PageKeys` or, for a
    /// mode, `ModeKeys` (#521). Command-A is Edit › Select All, the system's own item
    /// (`MenuKey.system`), which the window answers for its pages.
    @Test func everyKeyHandlerReadsPageKeysOrModeKeys() throws {
        let sources = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appending(path: "Sources/InkPages")
        let files = try FileManager.default.contentsOfDirectory(at: sources, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "swift" }
        var handlers = 0
        for file in files {
            for line in try String(contentsOf: file, encoding: .utf8).split(separator: "\n")
            where line.contains("onKeyPress(") && !line.contains(#"characters: ["a"]"#) {
                handlers += 1
                #expect(
                    line.contains("PageKeys.") || line.contains("ModeKeys."),
                    "\(file.lastPathComponent) sets its own key: \(line)")
            }
        }
        #expect(handlers >= 7)
    }

    /// A mode's keys are listed under While Editing, read from `ModeKeys` (#521).
    @Test func everyModeKeyIsListedUnderWhileEditing() {
        let modes = groups.first { $0.group == .modes }?.entries.flatMap(\.keys) ?? []
        #expect(modes.contains(ModeKeys.sendText))
        #expect(modes.contains(ShortcutKeys(ModeKeys.endText)))
        #expect(modes.contains(ShortcutKeys(ModeKeys.placeShape)))
        #expect(modes.contains(ShortcutKeys(ModeKeys.applyBar)))
        #expect(modes.contains(ShortcutKeys(ModeKeys.cancelBar)))
        for arrow in ModeKeys.handleArrows {
            #expect(modes.contains(ShortcutKeys(arrow)))
            #expect(modes.contains(ShortcutKeys(arrow, modifiers: .shift)))
        }
    }

    /// VoiceOver reads each key by its name, never a glyph it reads poorly (#521 audit).
    @Test func everyKeyHasASpokenName() {
        #expect(ShortcutKeys(MenuKey.zoomToWidth.shortcut).spoken == "Option Command 9")
        #expect(ShortcutKeys(MenuKey.movePageUp.shortcut).spoken == "Control Command Up Arrow")
        #expect(ShortcutKeys(.pageUp).spoken == "Page Up")
        #expect(ModeKeys.sendText.spoken == "Command Return")
        #expect(ShortcutKeys(PageKeys.forwardDelete).spoken == "Forward Delete")
        let glyphs = Set("⌃⌥⇧⌘↑↓←→⇞⇟↖↘↩⎋⌫⌦")
        for key in groups.flatMap(\.entries).flatMap(\.keys) {
            #expect(!key.spoken.contains { glyphs.contains($0) }, "\(key.text) is spoken as a glyph")
        }
    }

    @Test func aKeyShowsAsTheMenusShowIt() {
        #expect(ShortcutKeys(MenuKey.zoomToWidth.shortcut).text == "⌥⌘9")
        #expect(ShortcutKeys(MenuKey.movePageUp.shortcut).text == "⌃⌘↑")
        #expect(ShortcutKeys(MenuKey.redo.shortcut).text == "⇧⌘Z")
        #expect(ShortcutKeys(.pageUp).text == "⇞")
        #expect(ShortcutKeys(.escape).text == "⎋")
    }

    private var pageEntries: [ShortcutEntry] { groups.first { $0.group == .pages }?.entries ?? [] }
}

import InkPagesKit
import SwiftUI

/// The keys of a notebook window's pages that no menu item holds, read by the window's handlers
/// and listed in Help › Keyboard Shortcuts (#521).
enum PageKeys {
    /// The keys that turn pages: the arrows, Page Up and Page Down, Home and End.
    static let moves: [KeyEquivalent: PageMove] = [
        .leftArrow: .previous, .upArrow: .previous, .pageUp: .previous,
        .rightArrow: .next, .downArrow: .next, .pageDown: .next,
        .home: .first, .end: .last,
    ]

    /// Each arrow's direction, for a nudge of the selection; Shift moves ten steps.
    static let nudges: [KeyEquivalent: (dx: Int, dy: Int)] = [
        .leftArrow: (-1, 0), .rightArrow: (1, 0), .upArrow: (0, -1), .downArrow: (0, 1),
    ]

    /// Opens the chosen page of the contact sheet.
    static let openPage = KeyEquivalent.return

    /// Clears the selection, or puts a waiting picture, shape or text box away.
    static let clear = KeyEquivalent.escape

    /// Deletes the selection, and Forward Delete does the same. A press of Delete arrives as U+007F
    /// on macOS 27.2, while `KeyEquivalent.delete`, which menus and the list show, is U+0008.
    static let delete = KeyEquivalent.delete
    static let forwardDelete = KeyEquivalent.deleteForward
    static let deletes: Set<KeyEquivalent> = [delete, KeyEquivalent("\u{7F}"), forwardDelete]

    /// Every key the window's one page key handler reads (#940).
    static let all = Set(moves.keys).union(deletes).union([openPage])
}

/// The keys of a mode, read by that mode's handlers and listed in Help › Keyboard Shortcuts under
/// While Editing (#521): the text box typed in place, a shape waiting for its drag, and the size
/// handles of a crop or a picture placed on the page.
enum ModeKeys {
    /// Command-Return sends the text box; Escape sends it too, or drops an empty one.
    static let sendText = ShortcutKeys(.return, modifiers: .command)
    static let endText = KeyEquivalent.escape

    /// Return puts the waiting shape in the middle of the page, with no drag.
    static let placeShape = KeyEquivalent.return

    /// The arrows move a focused size handle one step; Shift moves it ten.
    static let handleArrows: [KeyEquivalent] = [.leftArrow, .upArrow, .rightArrow, .downArrow]

    /// The keys of a crop's or a placed picture's bar: its Crop or Insert button is the default
    /// action and its Cancel the cancel action, which macOS gives Return and Escape.
    static let applyBar = KeyEquivalent.return
    static let cancelBar = KeyEquivalent.escape
}

/// The groups of Help › Keyboard Shortcuts: the menus in the menu bar's order, the keys of a
/// notebook window's pages that no menu holds, then the Open from Tablet window's own (#521).
enum ShortcutGroup: CaseIterable {
    case file, edit, view, insert, go, tools, pages, modes, openFromTablet

    var title: String {
        switch self {
        case .file: Copy.fileMenu
        case .edit: Copy.editMenu
        case .view: Copy.viewMenu
        case .insert: Copy.insertMenu
        case .go: Copy.goMenu
        case .tools: Copy.toolsMenu
        case .pages: Copy.pages
        case .modes: Copy.whileEditing
        case .openFromTablet: Copy.openFromTabletTitle
        }
    }
}

/// One line of the list: what it does and the keys that do it, any one of them.
struct ShortcutEntry: Identifiable, Equatable {
    let title: String
    let keys: [ShortcutKeys]

    var id: String { title }
}

/// A key with its modifiers, as a menu shows it: «⌥⌘2», «⇞».
struct ShortcutKeys: Equatable {
    let key: KeyEquivalent
    let modifiers: EventModifiers

    init(_ key: KeyEquivalent, modifiers: EventModifiers = []) {
        self.key = key
        self.modifiers = modifiers
    }

    init(_ shortcut: KeyboardShortcut) {
        self.init(shortcut.key, modifiers: shortcut.modifiers)
    }

    /// The menus' glyphs, in their order: Control, Option, Shift, Command, then the key.
    private static let modifierGlyphs: [(EventModifiers, String)] = [
        (.control, "⌃"), (.option, "⌥"), (.shift, "⇧"), (.command, "⌘"),
    ]

    private static let keyGlyphs: [KeyEquivalent: String] = [
        .upArrow: "↑", .downArrow: "↓", .leftArrow: "←", .rightArrow: "→",
        .pageUp: "⇞", .pageDown: "⇟", .home: "↖", .end: "↘",
        .return: "↩", .escape: "⎋", .delete: "⌫", .deleteForward: "⌦",
    ]

    var text: String {
        Self.modifierGlyphs.filter { modifiers.contains($0.0) }.map(\.1).joined()
            + (Self.keyGlyphs[key] ?? String(key.character).uppercased())
    }

    /// The modifiers' and the key's names, for VoiceOver, which reads the glyphs poorly or not at
    /// all: «Option Command 9», «Page Up».
    var spoken: String {
        let names: [(EventModifiers, String)] = [
            (.control, Copy.keyControl), (.option, Copy.keyOption), (.shift, Copy.keyShift),
            (.command, Copy.keyCommand),
        ]
        let keyNames: [KeyEquivalent: String] = [
            .upArrow: Copy.keyUpArrow, .downArrow: Copy.keyDownArrow, .leftArrow: Copy.keyLeftArrow,
            .rightArrow: Copy.keyRightArrow, .pageUp: Copy.keyPageUp, .pageDown: Copy.keyPageDown,
            .home: Copy.keyHome, .end: Copy.keyEnd, .return: Copy.keyReturn, .escape: Copy.keyEscape,
            .delete: Copy.keyDelete, .deleteForward: Copy.keyForwardDelete,
        ]
        let key = keyNames[key] ?? String(key.character).uppercased()
        return (names.filter { modifiers.contains($0.0) }.map(\.1) + [key]).joined(separator: " ")
    }
}

/// Every shortcut of the app, read from the tables the menus and the windows' handlers read:
/// `MenuKey` for the menu items, `PageKeys` for the pages' own keys, `ModeKeys` for a mode's and
/// `OpenFromTabletView`'s keys for its buttons, never a second list (#521).
enum ShortcutList {
    static var groups: [(group: ShortcutGroup, entries: [ShortcutEntry])] {
        ShortcutGroup.allCases.map { group in
            switch group {
            case .pages: (group, pageEntries)
            case .modes: (group, modeEntries)
            case .openFromTablet:
                (
                    group,
                    [
                        ShortcutEntry(title: Copy.enclosingFolder, keys: [ShortcutKeys(OpenFromTabletView.upKey)]),
                        ShortcutEntry(title: Copy.refresh, keys: [ShortcutKeys(OpenFromTabletView.refreshKey)]),
                    ]
                )
            default: (group, MenuKey.allCases.filter { $0.menu == group }.map(menuEntry))
            }
        }
    }

    /// A menu item's line; a Go item also shows the page keys that make the same move.
    private static func menuEntry(_ key: MenuKey) -> ShortcutEntry {
        let move = PageMove.allCases.first { goItem($0) == key }
        let pageKeys = move.map { move in pageKeys(for: move).filter { $0 != ShortcutKeys(key.shortcut) } } ?? []
        return ShortcutEntry(title: key.title, keys: [ShortcutKeys(key.shortcut)] + pageKeys)
    }

    private static func pageKeys(for move: PageMove) -> [ShortcutKeys] {
        PageKeys.moves.filter { $0.value == move }.keys.sorted(by: Self.order).map { ShortcutKeys($0) }
    }

    /// The keys of a notebook window's pages that no Go item shows: the selection's and the
    /// contact sheet's.
    static var pageEntries: [ShortcutEntry] {
        let nudges = PageKeys.nudges.keys.sorted(by: Self.order).map { ShortcutKeys($0) }
        return [
            ShortcutEntry(title: Copy.nudgeSelection, keys: nudges),
            ShortcutEntry(title: Copy.nudgeSelectionFar, keys: nudges.map { ShortcutKeys($0.key, modifiers: .shift) }),
            ShortcutEntry(title: Copy.openPageFromSheet, keys: [ShortcutKeys(PageKeys.openPage)]),
            ShortcutEntry(title: Copy.clearSelection, keys: [ShortcutKeys(PageKeys.clear)]),
            ShortcutEntry(
                title: Copy.deleteSelection, keys: [PageKeys.delete, PageKeys.forwardDelete].map { ShortcutKeys($0) }),
        ]
    }

    /// The keys of a mode, which its own bar also names.
    static var modeEntries: [ShortcutEntry] {
        let arrows = ModeKeys.handleArrows.map { ShortcutKeys($0) }
        return [
            ShortcutEntry(
                title: Copy.sendTextBox, keys: [ModeKeys.sendText, ShortcutKeys(ModeKeys.endText)]),
            ShortcutEntry(title: Copy.placeShape, keys: [ShortcutKeys(ModeKeys.placeShape)]),
            ShortcutEntry(title: Copy.applyBar, keys: [ShortcutKeys(ModeKeys.applyBar)]),
            ShortcutEntry(title: Copy.cancelBar, keys: [ShortcutKeys(ModeKeys.cancelBar)]),
            ShortcutEntry(title: Copy.moveHandle, keys: arrows),
            ShortcutEntry(title: Copy.moveHandleFar, keys: arrows.map { ShortcutKeys($0.key, modifiers: .shift) }),
        ]
    }

    /// The Go menu's item for the same move, whose name the page key takes.
    private static func goItem(_ move: PageMove) -> MenuKey {
        switch move {
        case .previous: .previousPage
        case .next: .nextPage
        case .first: .firstPage
        case .last: .lastPage
        }
    }

    /// Arrows first, left, up, right, down, then Page Up and Page Down, Home and End.
    private static let keyOrder: [KeyEquivalent] = [
        .leftArrow, .upArrow, .rightArrow, .downArrow, .pageUp, .pageDown, .home, .end,
    ]

    private static func order(_ one: KeyEquivalent, _ other: KeyEquivalent) -> Bool {
        (keyOrder.firstIndex(of: one) ?? keyOrder.count) < (keyOrder.firstIndex(of: other) ?? keyOrder.count)
    }
}

/// Help › Keyboard Shortcuts: every shortcut in one window, grouped as the menus are (#521), in a
/// grouped form as System Settings › Keyboard lists its shortcuts.
struct KeyboardShortcutsView: View {
    static let windowID = "keyboard-shortcuts"
    /// The first size shows the File and Edit groups; the smallest still shows a group's lines.
    static let defaultSize = CGSize(width: 440, height: 560)
    static let minimumSize = CGSize(width: 360, height: 280)

    var body: some View {
        Form {
            ForEach(ShortcutList.groups, id: \.group) { group, entries in
                Section {
                    ForEach(entries) { entry in
                        LabeledContent(entry.title) {
                            // The keys are this window's content, so they take the primary colour,
                            // which the secondary one under them fails in light (3.9:1).
                            Text(entry.keys.map(\.text).joined(separator: "  "))
                                .monospacedDigit()
                                .foregroundStyle(.primary)
                                .accessibilityLabel(entry.keys.map(\.spoken).joined(separator: ", "))
                        }
                        .accessibilityElement(children: .combine)
                    }
                } header: {
                    Text(group.title)
                } footer: {
                    // The arrows do two things: the footer says which, where they are listed.
                    if group == .pages { Text(Copy.arrowsMove) }
                    if group == .modes { Text(Copy.modeKeysFooter) }
                }
            }
        }
        .formStyle(.grouped)
        .frame(minWidth: Self.minimumSize.width, minHeight: Self.minimumSize.height)
    }
}

/// Help › Keyboard Shortcuts, before Report a Bug….
struct KeyboardShortcutsCommand: View {
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        Button(Copy.keyboardShortcuts) { openWindow(id: KeyboardShortcutsView.windowID) }
    }
}

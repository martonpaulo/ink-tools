import SwiftUI

/// The key of every item in the app's own menus, in one table, so that no two items share a key and
/// its modifiers (#658). Each command reads its key here; `MenuKeyTests` fails on a shared one and on
/// a key set anywhere else.
enum MenuKey: CaseIterable {
    case openFromTablet
    // The Edit menu's order (#521): Find follows the items after the pasteboard's.
    case undo, redo
    case duplicate, addToClipboard, copyAsText, copyNoteAsText, movePageUp, movePageDown
    case find, findAndReplace, findNext, findPrevious
    case pages, headings, keywords
    case continuousScroll, contactSheet
    case actualSize, zoomIn, zoomOut, zoomToFit, zoomToWidth
    case showStyle
    case insertPicture, insertTextBox
    case previousPage, nextPage, firstPage, lastPage
    case rotateLeft, rotateRight, cropImage, showInspector

    var shortcut: KeyboardShortcut {
        switch self {
        case .openFromTablet: KeyboardShortcut("o", modifiers: [.command, .shift])
        case .undo: KeyboardShortcut("z")
        case .redo: KeyboardShortcut("z", modifiers: [.command, .shift])
        case .find: KeyboardShortcut("f")
        // TextEdit's and Pages' key for Find and Replace (#344).
        case .findAndReplace: KeyboardShortcut("f", modifiers: [.command, .option])
        case .findNext: KeyboardShortcut("g")
        case .findPrevious: KeyboardShortcut("g", modifiers: [.command, .shift])
        // Duplicate's key in Finder, Keynote and Preview (#335).
        case .duplicate: KeyboardShortcut("d")
        case .addToClipboard: KeyboardShortcut("c", modifiers: [.command, .shift])
        case .copyAsText: KeyboardShortcut("c", modifiers: [.command, .option])
        case .copyNoteAsText: KeyboardShortcut("c", modifiers: [.command, .option, .shift])
        // Control-Command-Up and Down (owner, D92 A); Option-Command-Arrow is Go's (#330).
        case .movePageUp: KeyboardShortcut(.upArrow, modifiers: [.control, .command])
        case .movePageDown: KeyboardShortcut(.downArrow, modifiers: [.control, .command])
        // Preview's keys for Thumbnails and Table of Contents (#331, #346).
        case .pages: KeyboardShortcut("2", modifiers: [.option, .command])
        case .headings: KeyboardShortcut("3", modifiers: [.option, .command])
        case .keywords: KeyboardShortcut("4", modifiers: [.option, .command])
        case .continuousScroll: KeyboardShortcut("1")
        case .contactSheet: KeyboardShortcut("2")
        // Preview's zoom keys (#319).
        case .actualSize: KeyboardShortcut("0")
        case .zoomIn: KeyboardShortcut("+")
        case .zoomOut: KeyboardShortcut("-")
        case .zoomToFit: KeyboardShortcut("9")
        case .zoomToWidth: KeyboardShortcut("9", modifiers: [.option, .command])
        // Pages' and Keynote's key for their inspector (#658); Option-Command-4 is View › Keywords.
        case .showStyle: KeyboardShortcut("i", modifiers: [.option, .command])
        case .insertPicture: KeyboardShortcut("i", modifiers: [.command, .shift])
        // Preview's key for its Text annotation (#658); Option-Command-T is View › Show Toolbar.
        case .insertTextBox: KeyboardShortcut("t", modifiers: [.control, .command])
        case .previousPage: KeyboardShortcut(.upArrow, modifiers: [.option, .command])
        case .nextPage: KeyboardShortcut(.downArrow, modifiers: [.option, .command])
        case .firstPage: KeyboardShortcut(.home, modifiers: [])
        case .lastPage: KeyboardShortcut(.end, modifiers: [])
        // Preview's keys for its rotations and Crop (#326, #355).
        case .rotateLeft: KeyboardShortcut("l")
        case .rotateRight: KeyboardShortcut("r")
        case .cropImage: KeyboardShortcut("k")
        // Preview's key for Tools › Show Inspector (#468).
        case .showInspector: KeyboardShortcut("i")
        }
    }

    /// The menu that holds the item, for Help › Keyboard Shortcuts (#521).
    var menu: ShortcutGroup {
        switch self {
        case .openFromTablet: .file
        case .undo, .redo, .find, .findAndReplace, .findNext, .findPrevious, .duplicate, .addToClipboard, .copyAsText,
            .copyNoteAsText, .movePageUp, .movePageDown:
            .edit
        case .pages, .headings, .keywords, .continuousScroll, .contactSheet, .actualSize, .zoomIn, .zoomOut,
            .zoomToFit, .zoomToWidth, .showStyle:
            .view
        case .insertPicture, .insertTextBox: .insert
        case .previousPage, .nextPage, .firstPage, .lastPage: .go
        case .rotateLeft, .rotateRight, .cropImage, .showInspector: .tools
        }
    }

    /// The item's name, the words its menu shows when it has nothing selected (#521).
    var title: String {
        switch self {
        case .openFromTablet: Copy.openFromTablet
        case .undo: Copy.undoBare
        case .redo: Copy.redoBare
        case .find: Copy.findItem
        case .findAndReplace: Copy.findAndReplaceItem
        case .findNext: Copy.findNext
        case .findPrevious: Copy.findPrevious
        case .duplicate: Copy.duplicate
        case .addToClipboard: Copy.addToClipboard
        case .copyAsText: Copy.copyPageAsText
        case .copyNoteAsText: Copy.copyNoteAsText
        case .movePageUp: Copy.movePageUp
        case .movePageDown: Copy.movePageDown
        case .pages: SidebarMode.pages.title
        case .headings: SidebarMode.headings.title
        case .keywords: SidebarMode.keywords.title
        case .continuousScroll: Copy.continuousScroll
        case .contactSheet: Copy.contactSheet
        case .actualSize: Copy.actualSize
        case .zoomIn: Copy.zoomIn
        case .zoomOut: Copy.zoomOut
        case .zoomToFit: Copy.zoomToFit
        case .zoomToWidth: Copy.zoomToWidth
        case .showStyle: Copy.showStyle
        case .insertPicture: Copy.insertPictureEllipsis
        case .insertTextBox: Copy.insertTextBox
        case .previousPage: Copy.previousPage
        case .nextPage: Copy.nextPage
        case .firstPage: Copy.firstPage
        case .lastPage: Copy.lastPage
        case .rotateLeft: SelectionChange.rotateLeft.title
        case .rotateRight: SelectionChange.rotateRight.title
        case .cropImage: Copy.cropImage
        case .showInspector: Copy.showInspector
        }
    }

    /// The keys of the system's own items the app's menus keep or a document window may add:
    /// Settings, Hide, Hide Others and Quit; Open, Close, Duplicate, Page Setup and Print; Cut, Copy,
    /// Paste and Select All; Show Toolbar (`ToolbarCommands`), Show Sidebar and Enter Full Screen;
    /// Minimize. No item of the table may take one of them.
    static let system: [KeyboardShortcut] = [
        KeyboardShortcut(","), KeyboardShortcut("h"), KeyboardShortcut("h", modifiers: [.option, .command]),
        KeyboardShortcut("q"), KeyboardShortcut("o"), KeyboardShortcut("w"),
        KeyboardShortcut("s", modifiers: [.command, .shift]), KeyboardShortcut("p", modifiers: [.command, .shift]),
        KeyboardShortcut("p"), KeyboardShortcut("x"),
        KeyboardShortcut("c"), KeyboardShortcut("v"), KeyboardShortcut("a"),
        KeyboardShortcut("t", modifiers: [.option, .command]), KeyboardShortcut("s", modifiers: [.control, .command]),
        KeyboardShortcut("f", modifiers: [.control, .command]), KeyboardShortcut("m"),
    ]
}

extension View {
    /// The item's key from `MenuKey`, the one place the app's menu keys are set (#658).
    func keyboardShortcut(_ key: MenuKey) -> some View {
        keyboardShortcut(key.shortcut)
    }
}

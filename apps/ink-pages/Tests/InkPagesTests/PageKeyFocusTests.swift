import AppKit
import Foundation
import InkPagesTestSupport
import Testing

@testable import InkPages

/// Where the keys go as the focus moves in a notebook window (#940): back to the pages after a click
/// on one, and to the selection only while its page is the one in front.
extension PageKeyTests {
    /// Delete acts on what the person sees: a selection left on another page stays.
    @Test(arguments: deleteKeys)
    func deleteLeavesASelectionOnAnotherPageAlone(character: String, keyCode: UInt16) async throws {
        let shown = try await open(selecting: true)
        defer { shown.window.close() }
        shown.window.press(.end)
        #expect(try await shown.window.shows(Self.subtitle(4)))
        shown.window.pressKey(character, keyCode: keyCode, modifiers: [])
        shown.window.press(.home)
        #expect(try await shown.window.shows(Self.subtitle(1, selected: 1)))
        #expect(shown.editor.pending.isEmpty)
    }

    /// Only Shift changes a page key; with Command, Option or Control it is another shortcut.
    @Test func aModifiedKeyChangesNothing() async throws {
        let shown = try await open(selecting: true)
        defer { shown.window.close() }
        let offset = shown.viewer.offset
        for modifiers in [NSEvent.ModifierFlags.command, .option, .control] {
            shown.window.press(.rightArrow, modifiers: modifiers)
            shown.window.press(.downArrow, modifiers: modifiers)
            shown.window.pressKey("\u{7F}", keyCode: 51, modifiers: modifiers)
        }
        // The plain key after them is the only one that moves anything.
        shown.window.press(.rightArrow)
        #expect(try await shown.window.until { !shown.moves.isEmpty })
        #expect(shown.editor.pending.count == 1 && shown.viewer.offset == offset)
        #expect(shown.window.subtitle == Self.subtitle(1, selected: 1))
    }

    /// The alert that Delete opens from the page list may take the key's release; the next click on a
    /// row still gives the pages the keys.
    @Test func aClickInThePageListAfterALostReleaseGivesThePagesTheKeys() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        let table = try await focusPageList(shown)
        let press = NSEvent.keyEvent(
            with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: shown.window.windowNumber,
            context: nil, characters: "\u{7F}", charactersIgnoringModifiers: "\u{7F}", isARepeat: false, keyCode: 51)
        shown.window.sendEvent(try #require(press))
        #expect(try await shown.window.until { shown.editor.removalAsked == [0] })
        table.selectRowIndexes([2], byExtendingSelection: false)
        #expect(try await shown.window.until { shown.viewer.pagesFocused }, "the list kept the keys")
    }

    /// A press on a page gives it the keys, wherever they were. SwiftUI runs no gesture in a window
    /// that is never ordered in, so the test starts at what the press calls.
    @Test func aPressOnAPageGivesItTheKeys() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        try await focusPageList(shown)
        shown.viewer.takeKeys()
        try await expectPagesFocused(shown)
    }

    /// A text box opened while a picture waits takes the keys; the picture's end leaves them there.
    @Test func aTextBoxOpenedOverAPlacedPictureKeepsTheKeys() async throws {
        let shown = try await open()
        defer { shown.window.close() }
        try placePicture(shown)
        #expect(try await shown.window.until { !shown.viewer.pagesFocused }, "the handle never took the focus")
        shown.viewer.pictureDraft = nil
        let field = try await openTextBox(shown)
        // Long enough for a late move of the focus to show.
        #expect(try await !shown.window.until(within: .milliseconds(300)) { shown.window.firstResponder !== field })
    }
}

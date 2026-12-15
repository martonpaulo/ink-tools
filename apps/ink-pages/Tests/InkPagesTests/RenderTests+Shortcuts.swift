import Foundation
import SwiftUI
import Testing

@testable import InkPages

// Help › Keyboard Shortcuts (#521), beside RenderTests.swift to keep that file under SwiftLint's
// length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// The window at its smallest, first and a large size: the list scrolls, the keys stay whole; the
    /// large one is tall enough to show every group, the Pages keys last.
    @Test func keyboardShortcutsWindow() async throws {
        let sizes: [(name: String, size: CGSize)] = [
            ("small", KeyboardShortcutsView.minimumSize),
            ("default", KeyboardShortcutsView.defaultSize),
            ("large", CGSize(width: 720, height: 2400)),
        ]
        try await render("keyboard-shortcuts", sizes) { KeyboardShortcutsView() }
    }
}

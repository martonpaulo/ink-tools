import AppKit
import InkPagesKit
import SwiftUI
import Testing

@testable import InkPages

// The question before a window closes or the app quits (#886), beside RenderTests.swift to keep that
// file under SwiftLint's length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// The alert the app shows, over the note it asks about: edits waiting that a copy holds, work a
    /// copy leaves out, one open draft alone, an edit in doubt, and several notes when the app quits.
    @Test func closingStates() async throws {
        let (live, editor, _) = try await tabletNote("Garden", pullWaits: true)
        editor.movePage(from: 0, to: 2)
        let moved = await Self.drawn(editor.shown, page: 2)
        let typed = TextDraft(page: 2, origin: .zero, width: 400, text: "Tomatoes", fontSize: 40)
        let states: [(String, UnsentWork, UnsentNotes?)] = [
            ("close", UnsentWork(edits: 3), nil),
            ("close-drafts", UnsentWork(edits: 2, onTheirWay: 1, leftOutOfCopy: 1, textBox: typed), nil),
            ("close-one-draft", UnsentWork(edits: 0, textBox: typed), nil),
            ("close-in-doubt", UnsentWork(edits: 1, inDoubt: 1), nil),
            (
                "quit",
                UnsentWork(edits: 4, inDoubt: 1, leftOutOfCopy: 1)
                    + UnsentWork(edits: 1, onTheirWay: 1, textBox: typed, picture: true),
                UnsentNotes(names: ["Garden", "Recipes", "Travel", "Books"], inDoubt: ["Garden"])
            ),
        ]
        for (name, work, notes) in states {
            for dark in [false, true] {
                let question = try Self.image(of: ClosingQuestion.alert(work, notes: notes), dark: dark)
                for (sizeName, size) in Self.sizes {
                    let png = try await OffscreenWindow.png(
                        of: AnyView(
                            ZStack {
                                NotebookView(pages: moved, page: 2, live: live, editor: editor)
                                // The alert's panel draws its material behind it on screen only.
                                Image(nsImage: question)
                                    .background(.regularMaterial, in: .rect(cornerRadius: 16))
                                    .shadow(radius: 12)
                            }), size: size, dark: dark)
                    try png.write(to: folder.appending(path: "\(name)-\(dark ? "dark" : "light")-\(sizeName).png"))
                }
            }
        }
    }

    private static func image(of alert: NSAlert, dark: Bool) throws -> NSImage {
        alert.window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        alert.layout()
        guard let view = alert.window.contentView?.superview ?? alert.window.contentView,
            let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)
        else { throw CocoaError(.fileWriteUnknown) }
        view.cacheDisplay(in: view.bounds, to: bitmap)
        let image = NSImage(size: view.bounds.size)
        image.addRepresentation(bitmap)
        return image
    }
}

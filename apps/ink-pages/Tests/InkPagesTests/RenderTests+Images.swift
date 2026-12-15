import Foundation
import InkPagesKit
import SwiftUI
import Testing

@testable import InkPages

// Replace Image's render (#358), beside RenderTests.swift to keep that file under SwiftLint's
// length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// A note from a tablet that does not answer yet, so each edit stays on its way, its page 1
    /// drawn with its elements, and those elements.
    func tabletPage(_ name: String) async throws -> (LiveNote, EditSession, PageImages, [Selectable]) {
        let (live, editor, drawn) = try await tabletNote(name, pullWaits: true)
        await drawn.loadPage(0)
        await drawn.loadElements(0)
        return (live, editor, drawn, drawn.selectable(0) ?? [])
    }

    /// Replace Image… (#358): page 1's image swapped for a striped image of another aspect, drawn
    /// at once inside its frame and selected while it is on its way to a tablet that does not
    /// answer yet.
    @Test func imageReplaced() async throws {
        let (live, editor, drawn, items) = try await tabletPage("ImageReplaced")
        editor.pictureFolder = { self.scratch }
        let picture = try #require(items.first { $0.isPicture })
        let (width, height) = (240, 360)
        let stripes = PictureEdit(
            width: width, height: height,
            pixels: (0..<(width * height)).map { MantaGreys.levels[($0 % width / 12) % 2 == 0 ? 6 : 10] })
        let viewer = PageViewer()
        viewer.selection.selectAll([picture.id], page: 0)
        #expect(await editor.edit([picture], page: 0, .replace(stripes)))
        for _ in 0..<6000 where editor.liftedChanges(on: 0).isEmpty {
            // timing-independent: a poll on the new image's drawing with a deadline; checked by eye.
            try? await Task.sleep(for: .milliseconds(10))
        }
        try await render("image-replaced", Self.sizes) {
            NotebookView(pages: drawn, page: 0, viewer: viewer, live: live, editor: editor)
        }
    }
}

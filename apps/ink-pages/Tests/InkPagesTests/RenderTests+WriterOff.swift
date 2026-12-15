import Foundation
import InkPagesKit
import SwiftUI
import Testing

@testable import InkPages

// The page list while the Mac's note writer is off, beside RenderTests.swift to keep that file
// under SwiftLint's length; `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// The registry turned `notefile.writer-byte-edit` off (#294): the sentence under the page list
    /// says page moves and template changes are off. Nothing reaches a tablet: the watch never starts.
    @Test func writerOffStates() async throws {
        let (live, editor, _) = try await tabletNote("Writer", macWriter: EditSessionTests.writerOff)
        #expect(editor.macWritesOff != nil)
        let pages = await Self.drawn(editor.shown, page: 0)
        try await render("writer-off", Self.sizes) {
            NotebookView(pages: pages, page: 0, live: live, editor: editor)
        }
    }
}

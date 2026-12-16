import Foundation
import InkPagesTestSupport
import NoteFormat
import SwiftUI
import Testing

@testable import InkPages

extension RenderTests {
    /// Get Info's popover content (#468) at its width: a tablet note with every fact, and a note
    /// written on the Mac whose file holds no creation time, firmware or date, shown as Unknown.
    @Test func noteInfoStates() async throws {
        let sizes: [(name: String, size: CGSize)] = [
            ("small", CGSize(width: NoteInfoView.width, height: 420)),
            ("default", CGSize(width: NoteInfoView.width, height: 520)),
            ("large", CGSize(width: NoteInfoView.width, height: 720)),
        ]
        let full = NoteInfo(
            note: try Fixtures.note("content.note"), modified: Date(timeIntervalSince1970: 1_795_000_000))
        try await render("note-info", sizes) { NoteInfoView(info: full) }
        let unknown = NoteInfo(note: try Fixtures.note("custom-template.note"), modified: nil)
        try await render("note-info-unknown", sizes) { NoteInfoView(info: unknown) }
    }
}

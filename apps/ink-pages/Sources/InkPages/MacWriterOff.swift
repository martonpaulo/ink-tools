// The kill switch of the Mac's note writer (#294): while the registry turns
// `notefile.writer-byte-edit` off, the edits whose bytes the Mac writes are refused, and the page
// list says why. Every edit the tablet applies goes on.
import InkPagesKit
import SwiftUI

extension EditSession {
    /// Whether a page move or a template change may start: the Mac writes their bytes.
    var canWriteOnMac: Bool { canEdit && macWritesOff == nil }

    /// Whether the Mac writes `edit`'s bytes with `NoteWriter`, so the writer's kill switch refuses it.
    static func writesOnMac(_ edit: NoteEdit) -> Bool {
        switch edit {
        case .movePage, .changeTemplate: true
        default: false
        }
    }
}

/// The sentence under the page list while the Mac's writer is off; nothing while it is on.
struct MacWritesOffNote: View {
    let editor: EditSession?

    var body: some View {
        if let off = editor?.macWritesOff {
            // A row of a symbol and a text, not a Label: a Label of this sentence under the page list
            // left the off-screen notebook render with no sidebar and an unfinished layout (#294).
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Image(systemName: "exclamationmark.triangle").accessibilityHidden(true)
                    .foregroundStyle(Tokens.sidebarSecondaryText)
                // A reason at full contrast, in the sidebar's own colour, which the render draws as the app does.
                Text(off).foregroundStyle(Tokens.sidebarText)
            }
            .font(.caption)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(8)
            .accessibilityElement(children: .combine)
        }
    }
}

extension View {
    /// This view with the sentence of `editor`'s writer turned off under it.
    func macWritesOffNote(_ editor: EditSession?) -> some View {
        VStack(spacing: 0) {
            self
            MacWritesOffNote(editor: editor)
        }
    }
}

import InkPagesKit
import SwiftUI

/// The bar over the pages that says why an edit was taken back (#314), as the find bar stands:
/// one sentence and Dismiss, said aloud when it shows.
struct RefusalBar: View {
    let message: String
    /// The bar's symbol: a warning for a refusal, the shape for Insert › Shape's hint (#350).
    var systemImage = "exclamationmark.triangle.fill"
    var button = Copy.dismiss
    /// The role of that button: destructive when it drops work, as Discard Edits… does (#520).
    var buttonRole: ButtonRole?
    /// A second action beside Dismiss, such as Open Conflict Note (#475).
    var action: (title: String, run: () -> Void)?
    /// How often the refused edit was tried: each new try says the message aloud again (#896).
    var attempts = 0
    let dismiss: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Label(message, systemImage: systemImage)
                .symbolRenderingMode(.multicolor)
                .frame(maxWidth: .infinity, alignment: .leading)
                // A narrow window cuts the sentence: the whole of it shows under the pointer.
                .help(message)
            if let action { Button(action.title, action: action.run) }
            Button(button, role: buttonRole, action: dismiss)
        }
        .controlSize(.small)
        .padding(FindBar.inset)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
        .onAppear { AccessibilityNotification.Announcement(message).post() }
        .onChange(of: message) { _, message in AccessibilityNotification.Announcement(message).post() }
        .onChange(of: attempts) { AccessibilityNotification.Announcement(message).post() }
    }
}

/// The editor's refusal bar: why an edit was taken back, Dismiss, and Open Conflict Note when the
/// refusal names a conflict note (#475).
struct EditorRefusalBar: View {
    let editor: EditSession
    let live: LiveNote?
    @Environment(\.openDocument) private var openDocument
    /// The conflict note is being copied: the button waits, so a second click starts nothing.
    @State private var opening = false
    /// Discard Edits… asks first (#520).
    @State private var askingDrop = false

    var body: some View {
        VStack(spacing: 0) {
            holdNotice
            // Beside the notice: an edit refused while others wait says why at once (#884).
            refusalNotice
        }
    }

    @ViewBuilder private var holdNotice: some View {
        if let hold = editor.hold {
            // One notice while the edits cannot be sent: they stay drawn and wait (#520, #695).
            RefusalBar(
                message: Copy.editsWaiting(editor.pending.count, for: hold), button: Copy.dropHeldEdits,
                buttonRole: .destructive,
                action: (
                    Copy.saveHeldCopy,
                    {
                        ExportCommands.save(name: editor.heldCopyName, types: [.inkNote]) { editor.heldCopy }
                    }
                )
            ) { askingDrop = true }
            .confirmationDialog(Copy.dropHeldTitle(editor.pending.count), isPresented: $askingDrop) {
                Button(Copy.discardEdits(editor.pending.count), role: .destructive) { editor.dropHeld() }
            } message: {
                Text(Copy.dropHeldMessage(leftOut: editor.leftOutOfCopy, inDoubt: editor.doubt != nil))
            }
        }
    }

    @ViewBuilder private var refusalNotice: some View {
        if let refusal = editor.refusal {
            RefusalBar(
                message: refusal,
                action: editor.conflictNote.map { note in
                    (opening ? Copy.openingConflictNote : Copy.openConflictNote, { if !opening { open(note) } })
                },
                attempts: editor.refusalRepeats
            ) { editor.refusal = nil }
        }
    }

    /// Opens the conflict note in its own window, copied as File › Open from Tablet copies a note;
    /// a failure takes the bar's place with its reason.
    private func open(_ note: String) {
        guard let live else { return }
        let browser = TabletBrowser(inkctl: live.inkctl, copies: TabletBrowser.defaultCopies())
        opening = true
        Task {
            defer { opening = false }
            let reason: String
            do {
                try await openDocument(at: try await browser.copy(note))
                editor.refusal = nil
                return
            } catch let failure as InkctlFailure {
                reason = failure.words
            } catch {
                reason = error.localizedDescription
            }
            // The note stays named, and the button stays for another try.
            editor.refuse(
                Copy.cannotOpenConflict(URL(filePath: note).deletingPathExtension().lastPathComponent, reason),
                conflict: note)
        }
    }
}

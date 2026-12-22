import AppKit
import InkPagesKit
import SwiftUI

/// The question before a window closes, or the app quits, with work the tablet does not have (#886).
/// As Preview asks: a sheet on the window that closes, one alert for the app that quits.
enum ClosingQuestion {
    /// `nothingLeft`: the last edit was answered for while the question stood, so nobody had to answer it.
    enum Answer { case cancel, saveCopy, discard, nothingLeft }

    /// Cancel is the safe default: Return and Escape both pick it. `notes` is nil for a window's sheet.
    static func alert(_ work: UnsentWork, notes: UnsentNotes? = nil) -> NSAlert {
        let alert = NSAlert()
        alert.messageText = Copy.unsentTitle(work)
        alert.informativeText = Copy.unsentMessage(work, notes: notes)
        let cancel = alert.addButton(withTitle: Copy.cancel)
        alert.addButton(withTitle: Copy.saveHeldCopy)
        alert.addButton(withTitle: Copy.discardEdits(work.count)).hasDestructiveAction = true
        alert.layout()
        // NSAlert gives a button named Cancel the Escape key only, and the default button Return only.
        alert.window.defaultButtonCell = cancel.cell as? NSButtonCell
        alert.window.contentView?.addSubview(EscapeKey(presses: cancel))
        return alert
    }

    static func answer(_ response: NSApplication.ModalResponse) -> Answer {
        switch response {
        case .alertSecondButtonReturn: .saveCopy
        case .alertThirdButtonReturn: .discard
        case .OK: .nothingLeft
        default: .cancel
        }
    }

    /// Returns true once `isDone` is, or false when its task is cancelled first.
    static func until(_ isDone: @escaping @MainActor () -> Bool) async -> Bool {
        // `Observations` says this in one line, but it crashes the compiler of Xcode 26 (#951).
        while !Task.isCancelled {
            let (changes, change) = AsyncStream.makeStream(of: Void.self)
            if withObservationTracking(isDone, onChange: { change.finish() }) { return true }
            for await _ in changes {}
        }
        return false
    }

    private static func onWindow(
        _ work: UnsentWork, _ window: NSWindow, _ isDone: @escaping @MainActor () -> Bool
    ) async -> Answer {
        let alert = alert(work)
        let sent = Task { if await until(isDone) { window.endSheet(alert.window, returnCode: .OK) } }
        defer { sent.cancel() }
        return answer(await alert.beginSheetModal(for: window))
    }

    private static func onApp(
        _ work: UnsentWork, _ notes: UnsentNotes, _ isDone: @escaping @MainActor () -> Bool
    ) -> Answer {
        // Quitting from the Dock or logging out can find another app in front.
        NSApp.activate()
        let sent = Task { if await until(isDone) { NSApp.stopModal(withCode: .OK) } }
        defer { sent.cancel() }
        return answer(alert(work, notes: notes).runModal())
    }

    /// Presses a button that has another key of its own when Escape or Command-Period is typed.
    private final class EscapeKey: NSView {
        private weak var button: NSButton?

        init(presses button: NSButton) {
            self.button = button
            super.init(frame: .zero)
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { nil }

        override func performKeyEquivalent(with event: NSEvent) -> Bool {
            let modifiers = event.modifierFlags.intersection([.command, .option, .control, .shift])
            let typed = event.charactersIgnoringModifiers
            guard (typed == "\u{1B}" && modifiers.isEmpty) || (typed == "." && modifiers == .command), let button
            else { return super.performKeyEquivalent(with: event) }
            button.performClick(nil)
            return true
        }
    }

    /// Asks before its window closes. SwiftUI's own window delegate answers everything else, so this one
    /// stands in front of it and passes each other call on: `dismissalConfirmationDialog` would ask once
    /// per window on quit, before the app delegate hears of it.
    final class Guard: NSObject, NSWindowDelegate {
        fileprivate(set) weak var editor: EditSession?
        fileprivate(set) weak var viewer: PageViewer?
        fileprivate(set) var name = ""
        /// Shows the question until it is answered or nothing is left to ask about; a test answers it instead.
        var ask: @MainActor (UnsentWork, NSWindow, @escaping @MainActor () -> Bool) async -> Answer = onWindow
        /// Saves a copy of the note, true once it is written; a test writes nothing.
        var save: (EditSession) -> Bool = { editor in
            ExportCommands.save(name: editor.heldCopyName, types: [.inkNote]) { editor.heldCopy }
        }
        private weak var window: NSWindow?
        /// Read off the main actor only by the Objective-C runtime's `responds(to:)`, which AppKit calls on it.
        nonisolated(unsafe) private weak var inner: (any NSWindowDelegate)?
        private var asking = false
        private var agreed = false
        /// A closed window stays in `NSApp.windows` for a while, and no longer counts.
        private var closed = false

        var unsent: UnsentWork {
            guard !closed, let viewer else { return UnsentWork() }
            // A Revert to Backup on its way, and a picture's change whose new file is still being made, are
            // each one edit more, which no copy holds.
            let unlisted = (editor?.restoring == true ? 1 : 0) + (editor?.preparing ?? 0)
            return UnsentWork(
                edits: (editor?.pending.count ?? 0) + unlisted, inDoubt: editor?.doubt == nil ? 0 : 1,
                onTheirWay: (editor?.sending ?? 0) > 0 ? 1 : 0,
                leftOutOfCopy: (editor?.leftOutOfCopy ?? 0) + unlisted, textBox: viewer.textDraft,
                picture: viewer.pictureDraft != nil)
        }

        /// The bar says why the tablet refused an edit, so the note stays open to be read.
        var wasRefused: Bool { editor?.refusal != nil }

        func attach(to window: NSWindow) {
            guard window.delegate !== self else { return }
            (self.window, inner) = (window, window.delegate)
            window.delegate = self
        }

        /// Gives the window its own delegate back, as a window keeps its delegate weakly.
        func detach() {
            if let window, window.delegate === self { window.delegate = inner }
            window = nil
        }

        func windowShouldClose(_ sender: NSWindow) -> Bool {
            let work = unsent
            guard !agreed, !work.isEmpty else { return inner?.windowShouldClose?(sender) ?? true }
            if !asking {
                asking = true
                Task {
                    let answer = await ask(work, sender) { self.unsent.isEmpty }
                    asking = false
                    switch answer {
                    case .cancel:
                        return
                    case .saveCopy:
                        // What the question said holds, even when an edit arrived since.
                        guard saveCopy(), work.leftOutOfCopy == 0, unsent.leftOutOfCopy == 0 else { return }
                    case .discard:
                        discard()
                    case .nothingLeft:
                        guard !wasRefused else { return }
                    }
                    close(sender)
                }
            }
            return false
        }

        func windowWillClose(_ notification: Notification) {
            closed = true
            inner?.windowWillClose?(notification)
        }

        /// Whether a copy of the note was written. While it leaves something out, the note stays open: the
        /// copy alone would lose it.
        func saveCopy() -> Bool { editor.map(save) == true }

        func discard() { editor?.stopSending() }

        private func close(_ window: NSWindow) {
            agreed = true
            window.performClose(nil)
            agreed = false
        }

        nonisolated override func responds(to selector: Selector!) -> Bool {
            super.responds(to: selector) || inner?.responds(to: selector) == true
        }

        nonisolated override func forwardingTarget(for selector: Selector!) -> Any? {
            inner?.responds(to: selector) == true ? inner : super.forwardingTarget(for: selector)
        }
    }

    /// Asks once before the app quits, for every open note together: Quit, logout, restart and shut
    /// down all come here.
    final class Quit {
        var windows: () -> [NSWindow] = { NSApp.windows }
        /// Shows the question; a test answers it instead.
        var ask: @MainActor (UnsentWork, UnsentNotes, @escaping @MainActor () -> Bool) -> Answer = onApp

        func mayQuit() -> Bool {
            let notes = windows().compactMap { $0.delegate as? Guard }.filter { !$0.unsent.isEmpty }
            guard !notes.isEmpty else { return true }
            let work = notes.map(\.unsent).reduce(UnsentWork(), +)
            let named = UnsentNotes(
                names: notes.map(\.name), inDoubt: notes.filter { $0.unsent.inDoubt > 0 }.map(\.name))
            switch ask(work, named, { notes.allSatisfy(\.unsent.isEmpty) }) {
            case .cancel:
                return false
            case .saveCopy:
                // Each note in turn; the first save that writes nothing ends the round.
                return notes.allSatisfy { $0.saveCopy() } && work.leftOutOfCopy == 0
                    && notes.allSatisfy { $0.unsent.leftOutOfCopy == 0 }
            case .discard:
                for note in notes { note.discard() }
                return true
            case .nothingLeft:
                return !notes.contains(where: \.wasRefused)
            }
        }
    }
}

/// Puts the window's `ClosingQuestion.Guard` in place, with the edits and the drafts it asks about.
struct ClosingGuard: NSViewRepresentable {
    let editor: EditSession?
    let viewer: PageViewer
    let name: String

    final class Anchor: NSView {
        let closing = ClosingQuestion.Guard()

        override func viewWillMove(toWindow newWindow: NSWindow?) {
            super.viewWillMove(toWindow: newWindow)
            closing.detach()
        }

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            if let window { closing.attach(to: window) }
        }
    }

    func makeNSView(context: Context) -> Anchor { Anchor() }

    func updateNSView(_ view: Anchor, context: Context) {
        view.closing.editor = editor
        view.closing.viewer = viewer
        view.closing.name = name
    }
}

final class QuitDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        ClosingQuestion.Quit().mayQuit() ? .terminateNow : .terminateCancel
    }
}

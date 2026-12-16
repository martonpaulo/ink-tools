// Find and Replace in the note's typed text boxes (#344): each changed box is one `editText`, so
// it draws at once, is sent in the background and is taken back with a message if refused (#314).
// Ink is never read nor changed.
import AppKit
import InkPagesKit
import NoteFormat
import SwiftUI

extension EditSession {
    /// The note's typed text boxes as the window shows them, with the edits on their way, in page
    /// order and from the top of each page.
    func textBoxes() -> [TextDraft] {
        base.pages.indices.flatMap { page -> [TextDraft] in
            let deleted = Set(
                drawnEdits.flatMap { waiting -> [Int] in
                    if case .deleteElements(page, let elements) = waiting.edit { elements.map(\.record) } else { [] }
                })
            return ((try? base.elements(page: page)) ?? [])
                .filter { $0.kind == .textBox && !deleted.contains($0.record) }
                .compactMap { element in
                    let item = Selectable(
                        id: element.record, bounds: element.bounds, points: element.points, isArea: true,
                        isPicture: false, record: element.record)
                    return textDraft([item], page: page)
                }
                .sorted { ($0.origin.y, $0.origin.x) < ($1.origin.y, $1.origin.x) }
        }
    }

    /// Whether Replace may start: not while a page edit is on its way, which renumbers the pages.
    var canReplaceText: Bool {
        canEdit
            && !pending.contains { waiting in
                switch waiting.edit {
                case .movePage, .insertPage, .removePages, .restorePages: true
                default: false
                }
            }
    }

    /// Sends the box `draft` with `text`; false, with its reason in the refusal bar, when that
    /// would leave the box empty, which no edit does.
    @discardableResult
    func replaceText(of draft: TextDraft, with text: String) -> Bool {
        var changed = draft
        changed.text = text
        guard !changed.isEmpty else {
            refusal = Copy.replaceWouldEmptyBox
            return false
        }
        return commit(changed)
    }
}

/// Continuous spelling check in the text box being typed, the Mac's own, in the note's language
/// when the checker has it, else in the Mac's languages (#344). Nothing is written to the note.
struct TextBoxSpelling: NSViewRepresentable {
    /// The `.note` header's recognition language, `pt_BR` or `none`.
    let noteLanguage: String?
    let focused: Bool

    final class Coordinator {
        /// The checker's settings before this box, put back when it closes.
        var before: (automatic: Bool, language: String)?
        weak var checked: NSTextView?
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeNSView(context: Context) -> NSView {
        let checker = NSSpellChecker.shared
        if let language = SpellingLanguage.pick(note: noteLanguage, available: checker.availableLanguages) {
            context.coordinator.before = (checker.automaticallyIdentifiesLanguages, checker.language())
            checker.automaticallyIdentifiesLanguages = false
            _ = checker.setLanguage(language)
        }
        return NSView()
    }

    func updateNSView(_ view: NSView, context: Context) {
        guard focused else { return }
        let coordinator = context.coordinator
        // The focus reaches the text view after this update.
        Task { @MainActor [weak view] in
            guard let text = view?.window?.firstResponder as? NSTextView, !text.isFieldEditor,
                text !== coordinator.checked
            else { return }
            coordinator.checked = text
            text.isContinuousSpellCheckingEnabled = true
        }
    }

    static func dismantleNSView(_ view: NSView, coordinator: Coordinator) {
        guard let before = coordinator.before else { return }
        _ = NSSpellChecker.shared.setLanguage(before.language)
        NSSpellChecker.shared.automaticallyIdentifiesLanguages = before.automatic
    }
}

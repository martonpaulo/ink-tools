// A keyword's text as the tablet helper takes it (#346): 1 to 100 characters on one line, checked
// on the Mac before any send, as `plugins/device-link/src/editor/operations.ts` checks it again.
import PortableFoundation

/// Why a keyword's text is refused before it is sent.
public enum KeywordRefusal: Sendable, Equatable {
    case empty
    case tooLong
    case lineBreak
}

public enum KeywordText {
    /// The most characters the helper takes (registry/edit-requests.json, #894).
    public static let maxLength = EditLimit.keyword.most

    /// The text sent: `text` without spaces at either end.
    public static func cleaned(_ text: String) -> String {
        text.trimmingCharacters(in: .whitespaces)
    }

    /// The refusal of `text` once cleaned, nil when the helper takes it. The helper counts UTF-16
    /// units, as JavaScript's `length` does.
    public static func refusal(_ text: String) -> KeywordRefusal? {
        if text.contains(where: \.isNewline) { return .lineBreak }
        let sent = cleaned(text)
        if sent.isEmpty { return .empty }
        return sent.utf16.count > maxLength ? .tooLong : nil
    }
}

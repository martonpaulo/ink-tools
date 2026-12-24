// Written by scripts/registry.py from registry/edit-requests.json (#894); never edit it by hand.

/// A limit of one edit request to Device Link's helper.
public enum EditLimit: String, Sendable, CaseIterable {
    case operations
    case elements
    case text
    case keyword
    case requestBytes

    /// The most the helper takes.
    public var most: Int {
        switch self {
        case .operations: 64
        case .elements: 64
        case .text: 500
        case .keyword: 100
        case .requestBytes: 65536
        }
    }

    /// The refusal's sentence, with `{most}`, `{count}` and `{operation}` to fill.
    var sentence: String {
        switch self {
        case .operations: "This edit has {count} changes; the tablet takes at most {most} in one request."
        case .elements: "Change {operation} names {count} elements; the tablet takes at most {most} in one change."
        case .text: "A text in change {operation} has {count} characters; the tablet takes at most {most}."
        case .keyword: "The keyword in change {operation} has {count} characters; the tablet takes at most {most}."
        case .requestBytes: "This edit is larger than the {most} bytes the tablet reads in one request."
        }
    }
}

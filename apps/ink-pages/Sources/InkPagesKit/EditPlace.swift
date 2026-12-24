// Where a selection is now (#893): the edits still on their way are not in the copy Ink Pages keeps, so a
// command reads each element there by its box and applies every waiting edit that names it, in order. A
// second edit of the same selection then starts from where the first left it, and its target stays the
// boxes on the kept copy, which the queue aims at the send (#892). Pure: the extension gives the edits.
import PortableFoundation

/// What an edit does to the elements of its target, for the edits made after it.
public enum ElementEffect: Sendable, Equatable, Codable {
    /// Moved, resized, turned or flipped by one map in page pixels: a move is a map that only shifts.
    case mapped(PageMatrix)
    /// Deleted.
    case removed

    /// The extension's form: `"removed"`, or the map's six values in the helper's order.
    public init(from decoder: any Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let word = try? container.decode(String.self) {
            guard word == "removed" else {
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "not an effect: \(word)")
            }
            self = .removed
            return
        }
        let values = try container.decode([Double].self)
        guard values.count == PageMatrix.identity.values.count else {
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "a map has six values")
        }
        self = .mapped(PageMatrix(a: values[0], b: values[1], c: values[2], d: values[3], tx: values[4], ty: values[5]))
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .mapped(let matrix): try container.encode(matrix.values)
        case .removed: try container.encode("removed")
        }
    }
}

/// An edit still on its way, as a later command reads it: its target, and what it does there; nil for an
/// edit that leaves its elements where they are, a text change for one.
public struct WaitingEdit: Sendable, Equatable, Codable {
    public let target: EditTarget
    public let effect: ElementEffect?

    public init(target: EditTarget, effect: ElementEffect?) {
        self.target = target
        self.effect = effect
    }
}

extension EditTarget {
    /// Each element's box after `edits`, the edits made before this one that will still be sent, in order:
    /// mapped by every edit of the same page that names the element's box, nil once one deleted it. The box
    /// of a mapped element is the bounds of its mapped box, as `ElementTransform.transformed` gives it.
    public func placed(after edits: [WaitingEdit]) -> [EditRect?] {
        elements.map { box in
            edits.reduce(box) { now, edit -> EditRect? in
                guard let now, edit.target.page == page, edit.target.elements.contains(box) else { return now }
                switch edit.effect {
                case .mapped(let matrix): return EditRect(ElementTransform.mapped(now.rect, by: matrix))
                case .removed: return nil
                case nil: return now
                }
            }
        }
    }
}

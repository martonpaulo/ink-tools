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
    /// Each element moved by a shift of its own, in the order of the target's elements: Align and Distribute (#336).
    case shifted([ElementShift])

    /// The extension's form: `"removed"`, the map's six values in the helper's order, or one `[dx, dy]` per element.
    public init(from decoder: any Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let word = try? container.decode(String.self) {
            guard word == "removed" else {
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "not an effect: \(word)")
            }
            self = .removed
            return
        }
        if let shifts = try? container.decode([ElementShift].self) {
            guard !shifts.isEmpty else {
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "no shift")
            }
            self = .shifted(shifts)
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
        case .shifted(let shifts): try container.encode(shifts)
        }
    }

    /// The effect that takes this one back exactly (#314): the opposite shift of a move, or of each element's
    /// shift (#336). Nil for any other
    /// map, whose inverse would drift by the tablet's whole-pixel rounding, and for a deletion: those are
    /// taken back from the backup, as `NoteEdit.inverse` takes back a transform and a delete.
    public var inverse: ElementEffect? {
        if case .shifted(let shifts) = self { return .shifted(shifts.map(\.inverse)) }
        guard case .mapped(let matrix) = self, matrix.a == 1, matrix.b == 0, matrix.c == 0, matrix.d == 1 else {
            return nil
        }
        return .mapped(PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: -matrix.tx, ty: -matrix.ty))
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
    /// mapped by every edit of the same page that names the element's box, or moved by its own shift (#336), nil
    /// once one deleted it. The box of a mapped element is the bounds of its mapped box, as
    /// `ElementTransform.transformed` gives it.
    public func placed(after edits: [WaitingEdit]) -> [EditRect?] {
        elements.map { box in
            edits.reduce(box) { now, edit -> EditRect? in
                guard let now, edit.target.page == page, let at = edit.target.elements.firstIndex(of: box) else {
                    return now
                }
                switch edit.effect {
                case .mapped(let matrix): return EditRect(ElementTransform.mapped(now.rect, by: matrix))
                case .removed: return nil
                case .shifted(let shifts): return shifts.indices.contains(at) ? shifts[at].moved(now) : now
                case nil: return now
                }
            }
        }
    }
}

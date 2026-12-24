// What Undo and Redo do in the browser extension (#314), and the table `BackgroundSender.reverse` asks, on
// the state of the edit that gave the note its present state, as the extension's queue holds it. Pure, so
// the page asks the reader and writes no rule of its own.
import PortableFoundation

/// Where the edit that an Undo or a Redo takes back stands: the edit itself, its Undo, or its Redo.
public enum UndoTarget: String, Sendable, Equatable, Codable {
    /// Kept and not sent yet.
    case waiting
    /// An earlier Undo took it off the queue before it was sent: the note never had it.
    case dropped
    /// Being sent: the note will have it once its answer comes.
    case onItsWay
    /// The note has it.
    case applied
    /// Refused, or nobody can say whether the note has it (#888).
    case missed
}

/// What an Undo or a Redo does to its target.
public enum UndoChoice: Sendable, Equatable {
    /// Takes the waiting edit off the queue: neither one is sent.
    case drop
    /// Keeps the dropped edit again, as it was made.
    case again
    /// Sends `effect` on the target's elements, after the target: the exact inverse.
    case reverse(ElementEffect)
    /// Puts back the backup kept before the target's send, only on the note the target left (#889).
    case backup
    /// Does nothing: the note does not have the target for certain, so taking it back would change
    /// something else (#888).
    case nothing

    /// The choice for a target in `state` whose effect is `effect`, nil for an edit that leaves its
    /// elements where they are.
    public static func of(_ state: UndoTarget, effect: ElementEffect?) -> UndoChoice {
        switch state {
        case .missed: .nothing
        case .waiting: .drop
        case .dropped: .again
        case .onItsWay, .applied: effect?.inverse.map(UndoChoice.reverse) ?? .backup
        }
    }
}

extension UndoChoice: Encodable {
    private enum CodingKeys: String, CodingKey {
        case choice, effect
    }

    /// The extension's form: `{"choice": "drop"}`, and `effect` beside `reverse`.
    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case .drop: try container.encode("drop", forKey: .choice)
        case .again: try container.encode("again", forKey: .choice)
        case .backup: try container.encode("backup", forKey: .choice)
        case .nothing: try container.encode("nothing", forKey: .choice)
        case .reverse(let effect):
            try container.encode("reverse", forKey: .choice)
            try container.encode(effect, forKey: .effect)
        }
    }
}

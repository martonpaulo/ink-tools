// The name an edit keeps from the Mac to the tablet's ledger (#888), so an edit whose answer is lost
// is asked about, or sent again, and is applied once. The tablet's side is
// `plugins/device-link/src/editor/ledger.ts`.
import PortableFoundation

/// An edit's key, made with the edit and kept until the tablet answers for it: 32 lowercase hex
/// characters, the only form Device Link takes.
public struct EditKey: Sendable, Hashable {
    public let text: String

    /// A key no other edit has.
    public init() {
        text = UUID().uuidString.replacing("-", with: "").lowercased()
    }
}

/// How Device Link stopped an edit, as data: how much of it the note holds (#470, #888).
public struct EditRefusal: Sendable, Equatable {
    /// The refusal's name, such as `pen-busy`.
    public let name: String
    /// The operations written before the stop.
    public let written: Int
    /// Whether the operation that stopped had written a part of itself.
    public let partial: Bool

    public init(name: String, written: Int = 0, partial: Bool = false) {
        self.name = name
        self.written = written
        self.partial = partial
    }

    /// Whether the note holds a part of the edit.
    public var wroteSomething: Bool { written > 0 || partial }
}

/// What the tablet knows of an edit by its key. The cases carry no words: who asks writes them.
public enum EditState: Sendable, Equatable {
    /// The note has the whole edit.
    case done
    /// The tablet stopped it.
    case refused(EditRefusal)
    /// It began, and the ledger does not hold its end: it may run now, or its run was cut.
    case started
    /// It never started.
    /// shortcut: a Device Link installed again after the edit answers this too, as its ledger went
    /// with it; compare the note's bytes here as well if a doubled edit is ever reported.
    case neverStarted
    /// No ledger answers: it cannot be read, or Device Link or inkctl is older than the ledger.
    case noLedger
}

// What a window still holds that the tablet does not have for certain (#886): the one rule the
// question before closing a window and the one before quitting both read.
import PortableFoundation

/// The work of one note, or of several added together, that closing would lose.
public struct UnsentWork: Sendable, Equatable {
    /// The edits with no answer yet: waiting, on their way, or in doubt.
    public private(set) var edits = 0
    /// How many of `edits` the tablet may already have, as its answer was lost (#888).
    public private(set) var inDoubt = 0
    /// How many of `edits` are being sent now, so they may arrive whatever the person picks.
    public private(set) var onTheirWay = 0
    /// The open text boxes with something to send.
    public private(set) var textBoxes = 0
    /// The pictures placed on a page and not inserted yet.
    public private(set) var pictures = 0
    /// The part of `edits` a saved copy does not hold.
    private var editsLeftOut = 0

    public init() {}

    /// The work of one note: its `edits`, and the drafts open on its pages. A text box with nothing
    /// to send is not work.
    public init(
        edits: Int, inDoubt: Int = 0, onTheirWay: Int = 0, leftOutOfCopy: Int = 0, textBox: TextDraft? = nil,
        picture: Bool = false
    ) {
        self.edits = edits
        self.inDoubt = inDoubt
        self.onTheirWay = onTheirWay
        editsLeftOut = leftOutOfCopy
        textBoxes = textBox?.hasSomethingToSend == true ? 1 : 0
        pictures = picture ? 1 : 0
    }

    /// Each edit and each draft counts once: what Discard loses.
    public var count: Int { edits + textBoxes + pictures }

    public var isEmpty: Bool { count == 0 }

    /// How much of `count` a saved copy does not hold: an open draft is never in it.
    public var leftOutOfCopy: Int { editsLeftOut + textBoxes + pictures }

    /// The work of two notes, for the one question before quitting.
    public static func + (one: UnsentWork, other: UnsentWork) -> UnsentWork {
        var sum = one
        sum.edits += other.edits
        sum.inDoubt += other.inDoubt
        sum.onTheirWay += other.onTheirWay
        sum.textBoxes += other.textBoxes
        sum.pictures += other.pictures
        sum.editsLeftOut += other.editsLeftOut
        return sum
    }
}

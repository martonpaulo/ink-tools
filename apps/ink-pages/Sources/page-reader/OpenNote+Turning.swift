import InkPagesKit
import NoteFormat
import PortableFoundation

/// Turn a page between portrait and landscape (#341), apart from `OpenNote.swift`, whose struct stays within
/// SwiftLint's length limits.
extension OpenNote {
    /// What `turn` answers: why the page cannot be turned, a `PageTurnRefusal` or `readOnly`, or null; and the
    /// elements, by their ids, that are on the page now and would leave it once turned (`HiddenContent`).
    struct Turn: Encodable, Equatable {
        @OrNull var refusal: String?
        let hidden: [Int]
    }

    /// The refusal of a note that stays read-only (#891).
    static let readOnlyTurn = "readOnly"

    /// Page `page` turned, as `NoteWriter.turnPage` writes and proves it, and what the page is told first. The
    /// bytes are nil when the turn is refused.
    func turn(page: Int) throws -> (answer: Turn, bytes: [UInt8]?) {
        let sizes = pages
        guard sizes.indices.contains(page) else { throw PageFailure.damaged }
        let (width, height) = (sizes[page].width, sizes[page].height)
        let items = try selectable(page: page)
        let hidden = HiddenContent.elements(
            items.map { EditRect($0.bounds) }, width: width, height: height, newWidth: height, newHeight: width
        ).map { items[$0 - 1].id }
        if check.problem != nil { return (Turn(refusal: Self.readOnlyTurn, hidden: hidden), nil) }
        if let refusal = try NoteWriter.turnRefusal(note, page: page) {
            return (Turn(refusal: refusal.rawValue, hidden: hidden), nil)
        }
        return (Turn(refusal: nil, hidden: hidden), try NoteWriter.turnPage(note, page: page))
    }
}

// A text box typed in place on the page (#509): our own model of the box the Text tool opens, its
// place, width, text and font size in page pixels, before it goes to the tablet as its own text
// box through the write path.
import PortableFoundation

/// A text box being typed on a page: a new one at a click or a drag, or one already on the page
/// opened by a double-click.
public struct TextDraft: Sendable, Equatable {
    /// The narrowest a dragged box may be, as a share of the page's width.
    public static let narrowestShare = 0.1

    public let page: Int
    /// The box's top-left corner, in page pixels.
    public var origin: CGPoint
    /// The box's width, in page pixels.
    public var width: Double
    public var text: String
    public var fontSize: Int
    /// The text box on the page this draft edits, with its text and size before; nil for a new box.
    public let editing: MovedElement?
    public let before: (text: String, fontSize: Int)?

    public init(
        page: Int, origin: CGPoint, width: Double, text: String = "", fontSize: Int,
        editing: MovedElement? = nil, before: (text: String, fontSize: Int)? = nil
    ) {
        self.page = page
        self.origin = origin
        self.width = width
        self.text = text
        self.fontSize = fontSize
        self.editing = editing
        self.before = before
    }

    /// A new box at a click on `point`, as wide as `TextBoxPlacement.widthShare` of the page; or,
    /// for a drag to `dragTo`, from the drag's left edge and as wide as the drag, at least
    /// `narrowestShare` of the page. Either way it starts inside the page.
    public static func at(
        _ point: CGPoint, page: Int, pageSize: CGSize, dragTo: CGPoint? = nil, fontSize: Int
    ) -> TextDraft {
        var left = point.x
        var width = (pageSize.width * TextBoxPlacement.widthShare).rounded()
        if let end = dragTo {
            left = min(point.x, end.x)
            width = max(abs(end.x - point.x).rounded(), (pageSize.width * narrowestShare).rounded())
        }
        width = min(width, pageSize.width)
        let line = Double(fontSize) * TextBoxPlacement.lineShare
        let origin = CGPoint(
            x: min(max(left, 0), pageSize.width - width).rounded(),
            y: min(max(point.y, 0), max(pageSize.height - line, 0)).rounded())
        return TextDraft(page: page, origin: origin, width: width, fontSize: fontSize)
    }

    /// A draft of the text box `element` already on `page`, with its `text` and `fontSize`.
    public static func editing(_ element: MovedElement, page: Int, text: String, fontSize: Int) -> TextDraft {
        TextDraft(
            page: page, origin: CGPoint(x: element.box.left, y: element.box.top),
            width: Double(element.box.right - element.box.left), text: text, fontSize: fontSize,
            editing: element, before: (text, fontSize))
    }

    /// The box the draft is sent at, for `lines` lines of its text, inside a page of `pageSize`.
    public func box(pageSize: CGSize, lines: Int) -> EditRect {
        TextBoxPlacement.box(topLeft: origin, width: width, lines: lines, fontSize: fontSize, page: pageSize)
    }

    /// The draft on `page`, where its own page now is, with the box it edits (#895).
    public func following(to page: Int) -> TextDraft {
        TextDraft(
            page: page, origin: origin, width: width, text: text, fontSize: fontSize, editing: editing, before: before)
    }

    /// The draft on `page`, of `pageSize`, after its own page was removed (#895): a new box there with
    /// what was typed, inside that page; nil when nothing was typed in a box the removed page held.
    public func rescued(to page: Int, pageSize: CGSize) -> TextDraft? {
        guard isChanged else { return nil }
        let width = min(width, pageSize.width)
        let line = Double(fontSize) * TextBoxPlacement.lineShare
        let inside = CGPoint(
            x: min(max(origin.x, 0), pageSize.width - width), y: min(max(origin.y, 0), max(pageSize.height - line, 0)))
        return TextDraft(page: page, origin: inside, width: width, text: text, fontSize: fontSize)
    }

    /// Only whitespace counts as empty: an empty box is never sent.
    public var isEmpty: Bool { text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    /// Whether an opened text box differs from what it was; a new box always does.
    public var isChanged: Bool {
        guard let before else { return true }
        return text != before.text || fontSize != before.fontSize
    }

    /// Whether closing the box sends it: an empty or unchanged one closes and sends nothing.
    public var hasSomethingToSend: Bool { !isEmpty && isChanged }

    /// Whether `point`, in page pixels, falls inside the draft's box of `lines` lines.
    public func contains(_ point: CGPoint, pageSize: CGSize, lines: Int) -> Bool {
        let box = box(pageSize: pageSize, lines: lines)
        return CGRect(x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top)
            .contains(point)
    }

    public static func == (lhs: TextDraft, rhs: TextDraft) -> Bool {
        lhs.page == rhs.page && lhs.origin == rhs.origin && lhs.width == rhs.width && lhs.text == rhs.text
            && lhs.fontSize == rhs.fontSize && lhs.editing == rhs.editing && lhs.before?.text == rhs.before?.text
            && lhs.before?.fontSize == rhs.before?.fontSize
    }
}

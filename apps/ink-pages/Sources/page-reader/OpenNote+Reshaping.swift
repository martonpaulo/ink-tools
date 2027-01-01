import InkPagesKit
import NoteFormat
import PortableFoundation

/// A shape changed by its handles (#352), apart from `OpenNote.swift`, whose struct stays within SwiftLint's length
/// limits. The rules are the core's `ShapeHandles`; the helper deletes the shape, then inserts the new one.
extension OpenNote {
    /// A shape's handles as the page draws them: what they change, `line`, `arrow`, `rectangle`, `ellipse` or
    /// `polygon`, and each handle `[x, y]` in page pixels, in the order `reshape` numbers them.
    struct Handles: Codable, Equatable {
        let kind: ShapeHandles.Kind
        let handles: [[Double]]

        init(_ shape: ShapeHandles) {
            kind = shape.kind
            handles = shape.handles.map { [Double($0.x), Double($0.y)] }
        }

        var points: [CGPoint] { handles.map { CGPoint(x: $0.first ?? 0, y: $0.last ?? 0) } }
    }

    /// A drag of handle `handle`, from 0, of the shape numbered `number` on page `page`, to `x`, `y` page pixels;
    /// `constrained`, Shift, keeps a line at a multiple of 45° and a box square.
    struct Reshape: Decodable {
        let page: Int
        let number: Int
        let handle: Int
        let x: Double
        let y: Double
        let constrained: Bool?
    }

    /// The shape a drag makes: its handles, its outline as a pen stroke's points for the page to draw while the drag
    /// goes on, its box, and the `geometry` element the helper's `insertElements` takes after a `deleteElements` of
    /// the shape. `refusal` names why it is not sent, `readOnly` or a `ShapeHandles.Refusal`; `element` is then null.
    struct Reshaped: Encodable {
        let shape: Handles
        let points: [[Double]]
        let box: EditRect
        @OrNull var element: HelperElement?
        @OrNull var refusal: String?
    }

    /// The handles of the shape numbered `number` on page `page`, where `draw` shows it; nil for an element that is
    /// no shape, a shape the rules do not know, which moves whole, or a number not on the page.
    func handles(page: Int, number: Int) throws -> Handles? {
        try reshapable(page: page, number: number).map { Handles($0.handles) }
    }

    /// The shape after a drag on one of its handles (`ShapeHandles.dragged`), kept on the page and of the same
    /// kind; nil for a shape with no handles, a handle it does not have, or a shape the helper cannot take there.
    func reshape(_ asked: Reshape) throws -> Reshaped? {
        guard let (handles, record) = try reshapable(page: asked.page, number: asked.number) else { return nil }
        guard case .stroke(let penColor, let thickness) = record.content else { throw PageFailure.damaged }
        let page = size(of: asked.page)
        let point = CGPoint(x: asked.x, y: asked.y)
        guard
            let shape = handles.dragged(asked.handle, to: point, constrained: asked.constrained ?? false, page: page),
            shape.fits(on: page), let made = ShapeHandles(shape, page: page)
        else { return nil }
        let refusal =
            check.problem != nil
            ? Unwritten.Kind.readOnly.rawValue
            : ShapeHandles.refusal(penColor: penColor, thickness: thickness)?.rawValue
        return Reshaped(
            shape: Handles(made), points: shape.strokePoints.map { [Double($0.x), Double($0.y)] }, box: shape.box,
            element: refusal == nil ? ShapeHandles.element(shape, penColor: penColor, thickness: thickness) : nil,
            refusal: refusal)
    }

    /// What the page asks once the tablet applied a reshape: the shape's target, as `target` gave it, and the shape
    /// the drag made, as `reshape` answered it.
    struct ReshapeSent: Decodable {
        let target: EditTarget
        let shape: Handles
    }

    /// What the note read again holds: `moved`, the number, from 1, of the first other element of this copy's page
    /// that moved or left, as `inkMoved` answers it, or null; and whether the page holds the new shape, of the same
    /// kind, in place of the old one.
    struct ShapeBack: Encodable {
        @OrNull var moved: Int?
        let reshaped: Bool
    }

    /// Whether the note in `bytes`, read again after a tablet applied `sent`, holds the reshape (#352): every other
    /// element of the page as this copy has it (`NoteCheck.inkMoved`), the old shape gone and the new one there
    /// (`ShapeHandles.replaced`). A page the new note no longer has took them all; a target this copy cannot aim at
    /// one element is damaged.
    func reshaped(_ sent: ReshapeSent, in bytes: [UInt8]) throws -> ShapeBack {
        let aimed = try aim(sent.target)
        guard let page = aimed.page, let numbers = aimed.elements, numbers.count == 1 else { throw PageFailure.damaged }
        let changed: Set<Int> = [numbers[0] - 1]
        let kept = try note.elements(page: page).filter { !changed.contains($0.record) }
        let after = try NoteFile(bytes: bytes)
        guard let other = after.pages.firstIndex(where: { $0.metadata["PAGEID"] == sent.target.page }) else {
            return ShapeBack(moved: kept.first.map { $0.record + 1 }, reshaped: false)
        }
        let moved = try NoteCheck.inkMoved(note, page: page, after, page: other, except: changed)
        let stored: (PageElement) -> ShapeHandles.StoredRecord = { ($0.shape?.rawValue, $0.points) }
        let replaced = ShapeHandles.replaced(
            kind: sent.shape.kind, handles: sent.shape.points, kept: kept.map(stored),
            now: try after.elements(page: other).map(stored), page: size(of: page))
        return ShapeBack(moved: moved, reshaped: moved == nil && replaced)
    }

    /// The shape numbered `number` on page `page` with its handles where `draw` shows it, and its record.
    private func reshapable(page: Int, number: Int) throws -> (handles: ShapeHandles, record: PageElement)? {
        guard pages.indices.contains(page) else { throw PageFailure.damaged }
        guard let record = try note.elements(page: page).first(where: { $0.record + 1 == number }),
            let stored = record.shape, let shown = try shownElements(page: page).first(where: { $0.id == number }),
            let shape = ShapeHandles.shape(stored: stored.rawValue, points: shown.points),
            let handles = ShapeHandles(shape, page: size(of: page))
        else { return nil }
        return (handles, record)
    }

    /// Page `page`'s size, as it is turned.
    private func size(of page: Int) -> CGSize {
        let size = pages[page]
        return CGSize(width: size.width, height: size.height)
    }
}

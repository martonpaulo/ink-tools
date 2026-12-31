// What a waiting edit's request asks of its target, when that is all it asks (#878). The queue keeps the
// tablet helper's request, `{ path, ops }`, beside the edit's effect (#893), which says where the elements go
// and not what else changes. A whole note written from the effect alone would lose the rest, so this reads the
// request itself and answers only for one that is a deletion or a move and nothing more, or an insert of pictures,
// strokes and text boxes alone (#264, #327). Pure.
import PortableFoundation

/// A new element as the page makes it and the helper's `insertElements` reads it from the browser: a picture at
/// `rect`, in page pixels, its PNG in `png` as base64, already in the Manta's greys (#264); or a stroke through
/// `points`, `[x, y]` in page pixels, with its pen tone and its width in the helper's units, the units
/// `PageElement.Content.stroke` reads (#327); or a text box at `rect`, its text at `fontSize` page pixels, as the
/// helper's `text` element takes it (#327, #976). One with a field this does not know is not read.
public enum InsertedElement: Sendable, Equatable, Codable {
    case picture(rect: EditRect, png: String)
    case stroke(points: [[Int]], penColor: Int, thickness: Int)
    case text(rect: EditRect, text: String, fontSize: Int)

    /// The kind names the helper reads.
    public static let pictureKind = "picture"
    public static let strokeKind = "stroke"

    public init(picture rect: EditRect, png: String) {
        self = .picture(rect: rect, png: png)
    }

    /// The kind name, as `kind` holds it.
    public var kind: String {
        switch self {
        case .picture: Self.pictureKind
        case .stroke: Self.strokeKind
        case .text: "text"
        }
    }

    /// The box it takes in page pixels: a picture's or a text box's rect, a stroke's points, which the writer and the
    /// helper keep inside the page.
    public var box: EditRect {
        switch self {
        case .picture(let rect, _), .text(let rect, _, _): return rect
        case .stroke(let points, _, _):
            let xs = points.map { $0.first ?? 0 }
            let ys = points.map { $0.last ?? 0 }
            return EditRect(left: xs.min() ?? 0, top: ys.min() ?? 0, right: xs.max() ?? 0, bottom: ys.max() ?? 0)
        }
    }

    /// The same element `dx` and `dy` page pixels further.
    public func moved(_ dx: Int, _ dy: Int) -> InsertedElement {
        switch self {
        case .picture(let rect, let png): .picture(rect: ElementMove.offset(rect, dx, dy), png: png)
        case .stroke(let points, let penColor, let thickness):
            .stroke(
                points: points.map { [($0.first ?? 0) + dx, ($0.last ?? 0) + dy] }, penColor: penColor,
                thickness: thickness)
        case .text(let rect, let text, let fontSize):
            .text(rect: ElementMove.offset(rect, dx, dy), text: text, fontSize: fontSize)
        }
    }

    private enum Key: String, CodingKey {
        case kind, rect, png, points, penColor, thickness, text, fontSize
    }

    public init(from decoder: any Decoder) throws {
        let fields = try decoder.container(keyedBy: Key.self)
        // Every name it holds, not only those of `Key`: one with a field this does not know is not written whole.
        let names = Set(try decoder.container(keyedBy: FieldName.self).allKeys.map(\.stringValue))
        switch try fields.decode(String.self, forKey: .kind) {
        case Self.pictureKind where names == ["kind", "rect", "png"]:
            self = .picture(
                rect: try fields.decode(EditRect.self, forKey: .rect), png: try fields.decode(String.self, forKey: .png)
            )
        case Self.strokeKind where names == ["kind", "points", "penColor", "thickness"]:
            let points = try fields.decode([[Int]].self, forKey: .points)
            guard !points.isEmpty, points.allSatisfy({ $0.count == 2 }) else {
                throw DecodingError.dataCorruptedError(
                    forKey: .points, in: fields, debugDescription: "a point is not [x, y]")
            }
            self = .stroke(
                points: points, penColor: try fields.decode(Int.self, forKey: .penColor),
                thickness: try fields.decode(Int.self, forKey: .thickness))
        case "text" where names == ["kind", "rect", "text", "fontSize"]:
            self = .text(
                rect: try fields.decode(EditRect.self, forKey: .rect),
                text: try fields.decode(String.self, forKey: .text),
                fontSize: try fields.decode(Int.self, forKey: .fontSize))
        default:
            throw DecodingError.dataCorruptedError(
                forKey: .kind, in: fields, debugDescription: "not an element the page inserts")
        }
    }

    public func encode(to encoder: any Encoder) throws {
        var fields = encoder.container(keyedBy: Key.self)
        try fields.encode(kind, forKey: .kind)
        switch self {
        case .picture(let rect, let png):
            try fields.encode(rect, forKey: .rect)
            try fields.encode(png, forKey: .png)
        case .stroke(let points, let penColor, let thickness):
            try fields.encode(points, forKey: .points)
            try fields.encode(penColor, forKey: .penColor)
            try fields.encode(thickness, forKey: .thickness)
        case .text(let rect, let text, let fontSize):
            try fields.encode(rect, forKey: .rect)
            try fields.encode(text, forKey: .text)
            try fields.encode(fontSize, forKey: .fontSize)
        }
    }
}

/// A waiting edit's change as the queue keeps it, of which only the operations count here. The numbers in it
/// are not read: they name places on the copy it was made on, and the aim names them now (#892).
public struct WaitingChange: Sendable, Equatable, Decodable {
    private let ops: [Operation]

    /// The whole of what this does to `target`'s elements; nil when it is another kind, more than one
    /// operation, or holds a field this does not know, so nothing it asks is ever left out.
    /// shortcut: one operation; read several once the writer makes them in one save.
    public func effect(on target: EditTarget) -> ElementEffect? {
        guard ops.count == 1, let operation = ops.first, let first = target.elements.first else { return nil }
        switch operation {
        case .delete(let count):
            return count == target.elements.count ? .removed : nil
        case .place(let rect):
            guard target.elements.count == 1, rect.right - rect.left == first.right - first.left,
                rect.bottom - rect.top == first.bottom - first.top, rect != first
            else { return nil }
            let shift = (x: Double(rect.left - first.left), y: Double(rect.top - first.top))
            return .mapped(PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: shift.x, ty: shift.y))
        case .insert, .other:
            return nil
        }
    }

    /// The pictures, strokes and text boxes this inserts on `target`'s page, in order, when that is all it does: `insertElements`
    /// of them alone, one or more, as a paste larger than one operation's elements is split (#327), on a target that
    /// names no element; nil for any other request (#264).
    public func inserted(on target: EditTarget) -> [InsertedElement]? {
        guard !ops.isEmpty, target.elements.isEmpty else { return nil }
        var inserted: [InsertedElement] = []
        for operation in ops {
            guard case .insert(let elements) = operation, !elements.isEmpty else { return nil }
            inserted += elements
        }
        return inserted
    }

    /// The text boxes and other elements a Convert to Text that replaces its target puts on the page (#342), when
    /// that is all it does: `deleteElements` of every element of the target, then `insertElements` alone, one or
    /// more; nil for any other request.
    public func replacing(on target: EditTarget) -> [InsertedElement]? {
        // A deletion larger than one operation's elements is split, as an insert is (#327).
        let deletes = ops.prefix { if case .delete = $0 { true } else { false } }
        let count = deletes.reduce(0) { sum, operation in
            if case .delete(let count) = operation { sum + count } else { sum }
        }
        guard !deletes.isEmpty, deletes.count < ops.count, count == target.elements.count, count > 0 else {
            return nil
        }
        var inserted: [InsertedElement] = []
        for operation in ops.dropFirst(deletes.count) {
            guard case .insert(let elements) = operation, !elements.isEmpty else { return nil }
            inserted += elements
        }
        return inserted
    }

    private enum Operation: Sendable, Equatable, Decodable {
        /// `deleteElements` of so many elements.
        case delete(count: Int)
        /// `modifyElements` with a new box alone.
        case place(EditRect)
        /// `insertElements` of pictures, each with its PNG, strokes and text boxes alone, each with nothing more.
        case insert([InsertedElement])
        case other

        /// An element of `insertElements`, read whole: nil for one this does not write, so nothing is left out.
        private struct Element: Decodable {
            let inserted: InsertedElement?

            init(from decoder: any Decoder) throws {
                inserted = try? InsertedElement(from: decoder)
            }
        }

        init(from decoder: any Decoder) throws {
            let fields = try decoder.container(keyedBy: FieldName.self)
            let names = Set(fields.allKeys.map(\.stringValue))
            switch try fields.decode(String.self, forKey: FieldName("op")) {
            case "deleteElements" where names == ["op", "page", "nums"]:
                self = .delete(count: try fields.decode([Int].self, forKey: FieldName("nums")).count)
            case "modifyElements" where names == ["op", "page", "num", "rect"]:
                self = .place(try fields.decode(EditRect.self, forKey: FieldName("rect")))
            case "insertElements" where names == ["op", "page", "elements"]:
                let elements = try fields.decode([Element].self, forKey: FieldName("elements"))
                let inserted = elements.compactMap(\.inserted)
                self = inserted.count == elements.count ? .insert(inserted) : .other
            default:
                self = .other
            }
        }
    }
}

/// Any field name of a request, so a field this does not know is seen, never dropped.
private struct FieldName: CodingKey {
    let stringValue: String
    let intValue: Int? = nil
    init(_ name: String) { stringValue = name }
    init?(stringValue: String) { self.init(stringValue) }
    init?(intValue: Int) { nil }
}

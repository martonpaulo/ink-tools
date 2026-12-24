// What a waiting edit's request asks of its target, when that is all it asks (#878). The queue keeps the
// tablet helper's request, `{ path, ops }`, beside the edit's effect (#893), which says where the elements go
// and not what else changes. A whole note written from the effect alone would lose the rest, so this reads the
// request itself and answers only for one that is a deletion or a move and nothing more, or an insert of pictures
// alone (#264). Pure.
import PortableFoundation

/// A new element as the page makes it and the helper's `insertElements` reads it from the browser (#264): a picture
/// at `rect`, in page pixels, its PNG in `png` as base64, already in the Manta's greys.
public struct InsertedElement: Sendable, Equatable, Codable {
    public let kind: String
    public let rect: EditRect
    public let png: String

    /// The one kind the page inserts so far.
    public static let picture = "picture"

    public init(picture rect: EditRect, png: String) {
        kind = Self.picture
        self.rect = rect
        self.png = png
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

    /// The pictures this inserts on `target`'s page, when that is all it does: one `insertElements` of pictures
    /// alone, on a target that names no element; nil for any other request (#264).
    public func inserted(on target: EditTarget) -> [InsertedElement]? {
        guard ops.count == 1, case .insert(let elements)? = ops.first, target.elements.isEmpty, !elements.isEmpty else {
            return nil
        }
        return elements
    }

    private enum Operation: Sendable, Equatable, Decodable {
        /// `deleteElements` of so many elements.
        case delete(count: Int)
        /// `modifyElements` with a new box alone.
        case place(EditRect)
        /// `insertElements` of pictures alone, each with its PNG and nothing more.
        case insert([InsertedElement])
        case other

        private struct Key: CodingKey {
            let stringValue: String
            let intValue: Int? = nil
            init(_ name: String) { stringValue = name }
            init?(stringValue: String) { self.init(stringValue) }
            init?(intValue: Int) { nil }
        }

        /// An element of `insertElements`, read whole, so one with a field this does not know is no picture here.
        private struct Element: Decodable {
            let inserted: InsertedElement?
            let isPicture: Bool

            init(from decoder: any Decoder) throws {
                let fields = try decoder.container(keyedBy: Key.self)
                let names = Set(fields.allKeys.map(\.stringValue))
                inserted = try? InsertedElement(from: decoder)
                isPicture = names == ["kind", "rect", "png"] && inserted?.kind == InsertedElement.picture
            }
        }

        init(from decoder: any Decoder) throws {
            let fields = try decoder.container(keyedBy: Key.self)
            let names = Set(fields.allKeys.map(\.stringValue))
            switch try fields.decode(String.self, forKey: Key("op")) {
            case "deleteElements" where names == ["op", "page", "nums"]:
                self = .delete(count: try fields.decode([Int].self, forKey: Key("nums")).count)
            case "modifyElements" where names == ["op", "page", "num", "rect"]:
                self = .place(try fields.decode(EditRect.self, forKey: Key("rect")))
            case "insertElements" where names == ["op", "page", "elements"]:
                let elements = try fields.decode([Element].self, forKey: Key("elements"))
                self = elements.allSatisfy(\.isPicture) ? .insert(elements.compactMap(\.inserted)) : .other
            default:
                self = .other
            }
        }
    }
}

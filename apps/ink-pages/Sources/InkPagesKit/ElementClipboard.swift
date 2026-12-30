// Cut, Copy and Paste of a selection's elements across pages and notes (#327): one pasteboard
// type of our own that holds what the tablet helper needs to insert each element again, read from
// the Mac's copy of the note. Our own model: the helper inserts the pasted elements as new
// elements, through the write path; a stroke stays a stroke, never a picture of its ink, and a
// shape stays a shape (#884). Where a paste lands is `InsertPlace.clipping`'s rule alone (#1047).
import PortableFoundation

/// One element on the clipboard, in page pixels of the page it was copied from.
public enum ClipElement: Sendable, Equatable, Codable {
    case stroke(points: [CGPoint], penColor: PenTone, thickness: Int)
    /// A line, a polygon, a circle or an ellipse of the tablet's own, its line as wide as `penWidth`.
    case geometry(GeometryShape, penColor: PenTone, penWidth: Int)
    case textBox(text: String, frame: EditRect, fontSize: Int)
    /// A picture's PNG file, already in Manta greys, since it was read from a note.
    case picture(png: Data, frame: EditRect)

    /// The box the element covers.
    public var box: EditRect {
        switch self {
        case .stroke(let points, _, _): EditRect(around: points)
        case .geometry(let shape, _, _): shape.box
        case .textBox(_, let frame, _), .picture(_, let frame): frame
        }
    }

    /// How far from the page's top left corner an element may lie, and how thick or tall it may be, in
    /// page pixels: far past any page, and small enough that every sum of a paste holds (#895).
    private static let furthest = 1 << 20

    /// Whether a page could hold the element. Another app can write our pasteboard type too, so a
    /// paste trusts no number of it.
    var isPossible: Bool {
        let near = -Self.furthest...Self.furthest
        let size = 1...Self.furthest
        func isPossible(_ frame: EditRect) -> Bool {
            [frame.left, frame.top, frame.right, frame.bottom].allSatisfy(near.contains)
                && frame.left <= frame.right && frame.top <= frame.bottom
        }
        switch self {
        case .stroke(let points, _, let thickness):
            let furthest = CGFloat(Self.furthest)
            return !points.isEmpty && size.contains(thickness)
                && points.allSatisfy { abs($0.x) <= furthest && abs($0.y) <= furthest }
        case .geometry(let shape, _, let penWidth):
            return size.contains(penWidth) && shape.isPossible(within: Self.furthest)
        case .textBox(_, let frame, let fontSize): return isPossible(frame) && size.contains(fontSize)
        case .picture(_, let frame): return isPossible(frame)
        }
    }
}

/// What one Cut or Copy put on the pasteboard, or several copies gathered before a paste, as the
/// tablet's Collection gathers lassoed pieces (#249): every element keeps its place relative to
/// the others, so they land together.
public struct ElementClipping: Sendable, Equatable, Codable {
    /// The pasteboard type of our own: only this app reads it; other apps get the PNG and the
    /// recognised text the app puts beside it.
    public static let pasteboardType = "com.martonpaulo.inktools.inkpages.elements"

    /// Where a copy came from: the note on the tablet, by its full path, and its page from 0.
    public struct Source: Sendable, Equatable, Codable {
        public let note: String
        public let page: Int

        public init(note: String, page: Int) {
            self.note = note
            self.page = page
        }
    }

    public let elements: [ClipElement]
    /// Each copy gathered, in order.
    public let sources: [Source]

    /// One copy; nil for no element, since an empty clipping pastes nothing.
    public init?(_ elements: [ClipElement], from source: Source) {
        guard !elements.isEmpty else { return nil }
        self.elements = elements
        self.sources = [source]
    }

    private init(elements: [ClipElement], sources: [Source]) {
        self.elements = elements
        self.sources = sources
    }

    /// This clipping with `other` gathered after it: every element keeps its place on its own
    /// page, and a paste places them all as one selection.
    public func gathering(_ other: ElementClipping) -> ElementClipping {
        ElementClipping(elements: elements + other.elements, sources: sources + other.sources)
    }

    /// The box of every element.
    public var frame: EditRect {
        // A clipping always holds an element: `init` refuses none, and `init(data:)` throws.
        elements.dropFirst().reduce(elements[0].box) { $0.union($1.box) }
    }

    /// The pasteboard data of this clipping.
    public func data() throws -> Data {
        try JSONEncoder().encode(self)
    }

    /// The clipping a pasteboard holds; throws on data that is not one, holds no element, or holds
    /// one no page could.
    public init(data: Data) throws {
        let decoded = try JSONDecoder().decode(ElementClipping.self, from: data)
        guard !decoded.elements.isEmpty else {
            throw DecodingError.dataCorrupted(.init(codingPath: [], debugDescription: "a clipping with no element"))
        }
        guard decoded.elements.allSatisfy(\.isPossible) else {
            throw DecodingError.dataCorrupted(
                .init(codingPath: [], debugDescription: "a clipping with an element no page could hold"))
        }
        self = decoded
    }
}

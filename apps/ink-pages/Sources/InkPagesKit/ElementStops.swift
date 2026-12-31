// The stops of the keyboard on a page (#916): what Tab goes to, one after another, in reading order. Handwriting is
// one stop for each written line, never one for each stroke; a picture and a text box are one each.
import PortableFoundation

/// One stop: the elements it selects, what it is, its box in page pixels, and the words the tablet read in it.
public struct ElementStop: Sendable, Equatable {
    public enum Kind: String, Sendable, Codable {
        case handwriting, picture, textBox
    }

    public let ids: [Int]
    public let kind: Kind
    public let box: CGRect
    /// Nil where no word was read.
    public let words: String?

    public init(ids: [Int], kind: Kind, box: CGRect, words: String?) {
        self.ids = ids
        self.kind = kind
        self.box = box
        self.words = words
    }
}

public enum ElementStops {
    /// The stops of one page's `elements`, whose recognized `words` give the written lines. A stroke belongs to the
    /// line whose box holds its middle; the strokes of no line, such as a drawing or ink the tablet did not read, are
    /// grouped into lines by the rule of the words themselves.
    /// shortcut: a drawing beside such ink joins its line; split them by the space between once a note shows the need.
    public static func of(_ elements: [Selectable], words: [IndexedWord]) -> [ElementStop] {
        let lines = ReadingOrder.lines(words)
        let boxes = lines.map { union($0.map(\.box)) }
        var written: [Int: [Selectable]] = [:]
        var loose: [Selectable] = []
        for stroke in elements where !stroke.isArea {
            let middle = CGPoint(x: stroke.bounds.midX, y: stroke.bounds.midY)
            let holding = boxes.indices.filter { boxes[$0].contains(middle) }
            let nearest = holding.min { abs(boxes[$0].midY - middle.y) < abs(boxes[$1].midY - middle.y) }
            if let nearest { written[nearest, default: []].append(stroke) } else { loose.append(stroke) }
        }
        var stops = written.map { line, strokes in
            handwriting(strokes, words: lines[line].map(\.text).joined(separator: " "))
        }
        stops += ReadingOrder.lines(loose, box: \.bounds).map { handwriting($0, words: nil) }
        stops += elements.filter(\.isArea).map { area in
            // The words written over a picture or a text box are the handwriting's, never the area's.
            ElementStop(ids: [area.id], kind: area.isPicture ? .picture : .textBox, box: area.bounds, words: nil)
        }
        // A dictionary has no order of its own, so stops of one place go by their first element.
        stops.sort { $0.ids[0] < $1.ids[0] }
        return ReadingOrder.lines(stops, box: \.box).flatMap { $0 }
    }

    private static func handwriting(_ strokes: [Selectable], words: String?) -> ElementStop {
        ElementStop(
            ids: strokes.map(\.id).sorted(), kind: .handwriting, box: union(strokes.map(\.bounds)), words: words)
    }

    private static func union(_ boxes: [CGRect]) -> CGRect {
        boxes.dropFirst().reduce(boxes.first ?? .null) { $0.union($1) }
    }
}

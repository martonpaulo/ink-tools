// What the Style panel shows of a selection and the restyle it sends (#510). Our own model: the
// lists it offers (pen tones, widths, patterns, densities) come from the registry through the app
// layer, never from here.
import CoreGraphics
import Foundation

/// A value every selected stroke shares, «Mixed» when they differ, or none when no stroke is selected.
public enum Shared<Value: Sendable & Equatable>: Sendable, Equatable {
    case one(Value)
    case mixed
    case none

    /// The value the elements share.
    public init(_ values: [Value]) {
        guard let first = values.first else {
            self = .none
            return
        }
        self = values.allSatisfy { $0 == first } ? .one(first) : .mixed
    }
}

/// One selected stroke as the Mac's copy holds it: its record, path, pen colour and thickness in
/// hundredths of a page pixel, as a stroke record stores it.
public struct StyledStroke: Sendable, Equatable {
    public let element: MovedElement
    public let penColor: Int
    public let thickness: Int

    public init(element: MovedElement, penColor: Int, thickness: Int) {
        self.element = element
        self.penColor = penColor
        self.thickness = thickness
    }

    /// The stroke's pen tone; nil for a colour no pen tone has.
    public var tone: PenTone? { PenTone(rawValue: penColor) }
    /// Whether its ends meet, so it takes a fill.
    public var isClosed: Bool { ShapeFill.isClosed(element.points) }
}

/// The selection as the Style panel reads it (#510): its strokes, those that are closed, the
/// text boxes and pictures it leaves as they are, and the colour and width the strokes share.
/// shortcut: the Mac's copy keeps a shape the tablet made as a stroke record, so a shape counts
/// as a stroke; a shape's own count waits for the reader to tell the two apart.
public struct StyleSummary: Sendable, Equatable {
    public let strokes: Int
    public let closed: Int
    public let skipped: Int
    public let colour: Shared<PenTone>
    public let width: Shared<Int>

    public init(strokes: [StyledStroke], skipped: Int) {
        self.strokes = strokes.count
        closed = strokes.filter(\.isClosed).count
        self.skipped = skipped
        // A stroke in a colour no pen tone has makes the colour mixed: no tone names it.
        let tones = strokes.map(\.tone)
        colour = tones.contains(nil) ? (tones.isEmpty ? .none : .mixed) : Shared(tones.compactMap(\.self))
        width = Shared(strokes.map(\.thickness))
    }

    /// Whether any stroke is selected, so the Stroke controls are on.
    public var canRestyle: Bool { strokes > 0 }
    /// Whether a closed stroke is selected, so Fill is on.
    public var canFill: Bool { closed > 0 }
}

/// One change of the Style panel on a page's selected strokes (#510): a colour or width set in
/// place on the tablet, a line pattern that replaces each stroke by its pieces, or a fill added
/// inside each closed stroke.
public struct Restyle: Sendable, Equatable {
    public enum Kind: Sendable, Equatable {
        case colour(PenTone)
        case width(Int)
        case line(LinePattern)
        case fill(Fill)
    }

    public let page: Int
    public let kind: Kind
    /// The strokes the change replaces on the page: set in place by a colour or a width, deleted
    /// by a line pattern; none for a fill, which keeps its outlines.
    public let elements: [MovedElement]
    /// What the page shows after it: the restyled strokes, the pieces or the fill lines.
    public let drawn: [HelperElement]

    /// The change of `kind` on `strokes` of `page`; nil when it changes nothing: a fill with no
    /// closed stroke, or a colour or a width every stroke already has. `lengths` is the pattern's
    /// dash and gap lengths and `unitsPerPixel` the thickness units in a page pixel, both from the
    /// registry.
    public init?(page: Int, strokes: [StyledStroke], kind: Kind, lengths: [Int] = [], unitsPerPixel: Double) {
        self.page = page
        self.kind = kind
        let px = unitsPerPixel
        switch kind {
        case .colour(let tone):
            let changed = strokes.filter { $0.penColor != tone.rawValue }
            elements = changed.map(\.element)
            drawn = changed.map { .stroke(points: $0.element.points, penColor: tone, thickness: $0.thickness) }
        case .width(let thickness):
            let changed = strokes.filter { $0.thickness != thickness }
            elements = changed.map(\.element)
            drawn = changed.map {
                .stroke(points: $0.element.points, penColor: $0.tone ?? .black, thickness: thickness)
            }
        case .line:
            elements = strokes.map(\.element)
            drawn = strokes.flatMap { stroke -> [HelperElement] in
                let pieces = StrokeStyle.segments(
                    of: stroke.element.points, lengths: lengths, width: Double(stroke.thickness) / px)
                return pieces.map { .stroke(points: $0, penColor: stroke.tone ?? .black, thickness: stroke.thickness) }
            }
        case .fill(let fill):
            elements = []
            guard let tone = fill.tone else { return nil }
            drawn = strokes.filter(\.isClosed).flatMap { stroke -> [HelperElement] in
                ShapeFill.lines(inside: stroke.element.points, fill: fill, width: Double(stroke.thickness) / px)
                    .map { HelperElement.stroke(points: $0, penColor: tone, thickness: stroke.thickness) }
            }
        }
        // A solid line is what a stroke already is: no change.
        guard !drawn.isEmpty, kind != .line(.solid) else { return nil }
    }

    /// The tablet change it sends: a colour or a width in place, a pattern's pieces inserted and
    /// the strokes deleted after, or a fill's lines inserted.
    public var change: TabletOperation.Change {
        let numbers = elements.map { $0.record + 1 }.sorted()
        switch kind {
        case .colour(let tone): return .restyleElements(numbers, penColor: tone, thickness: nil)
        case .width(let thickness): return .restyleElements(numbers, penColor: nil, thickness: thickness)
        case .line: return .replaceElements(numbers, with: drawn)
        case .fill: return .insertElements(drawn)
        }
    }
}

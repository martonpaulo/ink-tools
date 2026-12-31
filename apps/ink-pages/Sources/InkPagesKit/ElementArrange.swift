// Align and distribute the elements of a selection, and snap a dragged selection to guides (#336). Our own
// model, after Keynote's Arrange › Align and Distribute: aligning takes the selection's own frame as its
// reference, distributing keeps the first and the last element where they are. Every place is in whole page
// pixels, so an edit moves each element by a shift alone, as `ElementMove` does.
import PortableFoundation

/// How far one element moves, in page pixels.
public struct ElementShift: Sendable, Equatable, Codable {
    public let dx: Int
    public let dy: Int

    public init(dx: Int, dy: Int) {
        self.dx = dx
        self.dy = dy
    }

    public static let none = ElementShift(dx: 0, dy: 0)

    /// The extension's form: `[dx, dy]`.
    public init(from decoder: any Decoder) throws {
        var values = try decoder.unkeyedContainer()
        dx = try values.decode(Int.self)
        dy = try values.decode(Int.self)
        guard values.isAtEnd else {
            throw DecodingError.dataCorruptedError(in: values, debugDescription: "a shift has two values")
        }
    }

    public func encode(to encoder: any Encoder) throws {
        var values = encoder.unkeyedContainer()
        try values.encode(dx)
        try values.encode(dy)
    }

    /// The box moved by this shift.
    public func moved(_ box: EditRect) -> EditRect { ElementMove.offset(box, dx, dy) }

    /// The shift back.
    public var inverse: ElementShift { ElementShift(dx: -dx, dy: -dy) }
}

/// The six ways to line up a selection, as Keynote's Arrange › Align names them.
public enum ElementAlignment: String, Sendable, CaseIterable, Codable {
    case left, center, right, top, middle, bottom
}

/// The two ways to space a selection out evenly, as Keynote's Arrange › Distribute names them.
public enum ElementDistribution: String, Sendable, CaseIterable, Codable {
    case horizontally, vertically
}

/// Align and Distribute: each element's shift, in the order of the boxes given.
public enum ElementArrange {
    /// The fewest elements that can be aligned: one element has nothing to line up with.
    public static let leastAligned = 2
    /// The fewest elements that can be distributed: the first and the last stay, so a third is needed.
    public static let leastDistributed = 3

    /// The shifts that line every box up with the selection's frame: its left side, its middle across, its right
    /// side, its top, its middle down or its bottom. A middle that falls between two pixels is taken as the one
    /// above or to the left, the same for every box. Nil for fewer than `leastAligned` boxes.
    public static func align(_ boxes: [EditRect], _ alignment: ElementAlignment) -> [ElementShift]? {
        guard boxes.count >= leastAligned, let first = boxes.first else { return nil }
        let frame = boxes.dropFirst().reduce(first) { $0.union($1) }
        return boxes.map { box in
            switch alignment {
            case .left: ElementShift(dx: frame.left - box.left, dy: 0)
            case .center: ElementShift(dx: half(frame.left + frame.right - box.left - box.right), dy: 0)
            case .right: ElementShift(dx: frame.right - box.right, dy: 0)
            case .top: ElementShift(dx: 0, dy: frame.top - box.top)
            case .middle: ElementShift(dx: 0, dy: half(frame.top + frame.bottom - box.top - box.bottom))
            case .bottom: ElementShift(dx: 0, dy: frame.bottom - box.bottom)
            }
        }
    }

    /// The shifts that leave the same space between each box and the next, across or down: the boxes are taken
    /// in the order of their left side (or top), the first and the last stay, and a space that does not divide
    /// into whole pixels gives the extra pixels to the later spaces. Boxes that overlap keep the same overlap.
    /// Nil for fewer than `leastDistributed` boxes.
    public static func distribute(_ boxes: [EditRect], _ distribution: ElementDistribution) -> [ElementShift]? {
        guard boxes.count >= leastDistributed else { return nil }
        let across = distribution == .horizontally
        let start = { (box: EditRect) in across ? box.left : box.top }
        let end = { (box: EditRect) in across ? box.right : box.bottom }
        // Equal starts keep the order the boxes were given in, so the same selection always gives the same places.
        let order = boxes.indices.sorted { (start(boxes[$0]), $0) < (start(boxes[$1]), $1) }
        guard let firstIndex = order.first, let lastIndex = order.last else { return nil }
        let sizes = order.map { end(boxes[$0]) - start(boxes[$0]) }
        let free = end(boxes[lastIndex]) - start(boxes[firstIndex]) - sizes.reduce(0, +)
        let spaces = order.count - 1
        var shifts = Array(repeating: ElementShift.none, count: boxes.count)
        var place = start(boxes[firstIndex])
        for (rank, index) in order.enumerated() {
            if rank == spaces {
                break
            }
            let moved = place - start(boxes[index])
            shifts[index] = across ? ElementShift(dx: moved, dy: 0) : ElementShift(dx: 0, dy: moved)
            // The space after this box: what is free so far, less what the spaces before it took.
            place += sizes[rank] + floorDiv(free * (rank + 1), spaces) - floorDiv(free * rank, spaces)
        }
        return shifts
    }

    /// Half of `value`, rounded down.
    static func half(_ value: Int) -> Int { floorDiv(value, 2) }

    static func floorDiv(_ value: Int, _ by: Int) -> Int {
        let quotient = value / by
        return value % by != 0 && (value < 0) != (by < 0) ? quotient - 1 : quotient
    }
}

/// One guide a dragged selection snapped to (#336): a line across the page at `at` page pixels, drawn from
/// `from` to `to` along it. A `vertical` guide is a line at one x, a horizontal one at one y.
public struct SnapGuide: Sendable, Equatable, Encodable {
    public let vertical: Bool
    public let at: Int
    public let from: Int
    public let to: Int

    public init(vertical: Bool, at: Int, from: Int, to: Int) {
        self.vertical = vertical
        self.at = at
        self.from = from
        self.to = to
    }
}

/// Where a dragged selection goes once it snapped, and the guides it shows.
public struct SnappedMove: Sendable, Equatable {
    public let dx: Int
    public let dy: Int
    public let guides: [SnapGuide]
}

/// Snapping while a selection is dragged (#336): its sides and its middle are drawn to the sides and middles of
/// the other elements of the page and of the page itself, once they come within reach, as Keynote's alignment
/// guides draw. Only the dragged selection moves: the other elements are read, never placed.
public enum ElementSnap {
    /// How near, in points of the view, a side must come before it snaps: Keynote's and Figma's few points.
    static let reachPoints = 6.0

    /// The reach in page pixels at `perPixel` page pixels for each point of the view; never less than one pixel.
    public static func reach(perPixel: Double) -> Int {
        max(Int((reachPoints * perPixel).rounded()), 1)
    }

    /// The move `dx`, `dy` of the selection whose frame is `frame`, snapped on each axis it moves along
    /// (`across`, `down`) to the nearest line of `others` or of a page of `width` by `height` within `reach`
    /// page pixels. An axis with no line in reach keeps its distance. Each guide is a line the moved frame
    /// then meets, drawn over the frame and the elements on it.
    public static func snap(
        frame: EditRect, dx: Int, dy: Int, others: [EditRect], width: Int, height: Int, reach: Int,
        across: Bool = true, down: Bool = true
    ) -> SnappedMove {
        let page = EditRect(left: 0, top: 0, right: width, bottom: height)
        let moved = ElementMove.offset(frame, dx, dy)
        let x = across ? nearest(lines(of: moved, vertical: true), [page] + others, vertical: true, reach: reach) : 0
        let y = down ? nearest(lines(of: moved, vertical: false), [page] + others, vertical: false, reach: reach) : 0
        let snapped = ElementMove.offset(moved, x, y)
        let guides =
            (across ? guides(of: snapped, others: others, page: page, vertical: true) : [])
            + (down ? guides(of: snapped, others: others, page: page, vertical: false) : [])
        return SnappedMove(dx: dx + x, dy: dy + y, guides: guides)
    }

    /// A box's three lines on one axis, in half pixels so that a middle is whole: its start, middle and end.
    static func lines(of box: EditRect, vertical: Bool) -> [Int] {
        let (start, end) = vertical ? (box.left, box.right) : (box.top, box.bottom)
        return [2 * start, start + end, 2 * end]
    }

    /// The shift in whole pixels that brings the nearest of `own` onto a line of `boxes`, 0 when none is in reach.
    /// Of two as near, the earlier line of the frame wins, then the earlier box: the page first.
    static func nearest(_ own: [Int], _ boxes: [EditRect], vertical: Bool, reach: Int) -> Int {
        var best: Int?
        for box in boxes {
            for line in lines(of: box, vertical: vertical) {
                for mine in own where abs(line - mine) <= 2 * reach && abs(line - mine) < abs(best ?? .max) {
                    best = line - mine
                }
            }
        }
        // A line between two pixels is met from the pixel above or to the left of it.
        return best.map(ElementArrange.half) ?? 0
    }

    /// The guides of `frame` on one axis: each line of the page or of another box it meets, to within half a
    /// pixel, drawn over the frame and every box on that line; a line of the page alone spans the page.
    static func guides(of frame: EditRect, others: [EditRect], page: EditRect, vertical: Bool) -> [SnapGuide] {
        let own = lines(of: frame, vertical: vertical)
        let span = { (box: EditRect) in vertical ? (box.top, box.bottom) : (box.left, box.right) }
        var found: [SnapGuide] = []
        for line in own {
            let meets = { (box: EditRect) in lines(of: box, vertical: vertical).contains { abs($0 - line) <= 1 } }
            let touched = others.filter(meets)
            let onPage = meets(page)
            guard onPage || !touched.isEmpty else { continue }
            let spans = ([frame] + touched).map(span) + (onPage && touched.isEmpty ? [span(page)] : [])
            let guide = SnapGuide(
                vertical: vertical, at: ElementArrange.half(line), from: spans.map(\.0).min() ?? 0,
                to: spans.map(\.1).max() ?? 0)
            if !found.contains(guide) {
                found.append(guide)
            }
        }
        return found
    }
}

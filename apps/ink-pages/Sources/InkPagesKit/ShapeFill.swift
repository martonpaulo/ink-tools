// A closed shape's fill drawn as plain strokes (#510): the tablet has no fill of its own, so a
// solid fill is close lines that touch and a hatch is spaced diagonal lines, each clipped to the
// outline by the even-odd rule and kept half a line's width inside it, as the Palette plugin draws
// a fill. Back and forth lines of one run join into one stroke, so a large fill stays a few strokes.
import CoreGraphics
import Foundation

/// The way a hatch's lines lean: `forward` as «/», `backward` as «\».
public enum HatchDirection: String, Sendable, Equatable, CaseIterable {
    case forward, backward
}

/// What fills a closed shape: nothing, one pen tone, or a hatch at a density in percent, the
/// share of the area its lines cover (`notefile.stroke-styles` › `hatchDensities`).
public enum Fill: Sendable, Equatable {
    case none
    case solid(PenTone)
    case hatch(HatchDirection, PenTone, density: Int)

    /// The fill's tone; nil for none.
    public var tone: PenTone? {
        switch self {
        case .none: nil
        case .solid(let tone), .hatch(_, let tone, _): tone
        }
    }
}

public enum ShapeFill {
    /// The most rows one stroke joins, two points each: well under the points the helper reads of
    /// one stroke, so a fill's stroke is never refused for its length.
    public static let rowsPerStroke = 900

    /// How far apart a closed shape's ends may be: 8 page pixels, or a twentieth of its longer side.
    static let closingGap = 8.0
    static let closingParts = 20.0
    /// A solid fill's line spacing, in line widths: a little closer than one, so no paper shows.
    static let solidSpacing = 0.9

    /// A hatch line's angle to the page's x axis, in radians: 45°.
    static let diagonal = Double.pi / 4

    /// Whether `points` close a shape a fill can go in: three points or more whose ends meet,
    /// within a twentieth of the shape's longer side or 8 page pixels.
    public static func isClosed(_ points: [CGPoint]) -> Bool {
        guard points.count > 2, let first = points.first, let last = points.last else { return false }
        let xs = points.map(\.x)
        let ys = points.map(\.y)
        let side = max((xs.max() ?? 0) - (xs.min() ?? 0), (ys.max() ?? 0) - (ys.min() ?? 0))
        guard side > 0 else { return false }
        return hypot(last.x - first.x, last.y - first.y) <= max(closingGap, side / closingParts)
    }

    /// The strokes that fill `outline` with `fill`, lines `width` page pixels wide: a solid fill's
    /// lines a little closer than their width, so no paper shows between them; a hatch's spaced
    /// so they cover `density` percent of the area. Every point lies inside the outline. Empty for
    /// `.none`, an outline that is not closed, or one too small to hold a line.
    public static func lines(inside outline: [CGPoint], fill: Fill, width: Double) -> [[CGPoint]] {
        guard isClosed(outline), width > 0 else { return [] }
        let spacing: Double
        let angle: Double
        switch fill {
        case .none: return []
        case .solid:
            spacing = width * solidSpacing
            angle = 0
        case .hatch(let direction, _, let density):
            spacing = width * 100 / Double(min(max(density, 1), 100))
            // Page y runs down: «/» rises to the right.
            angle = direction == .forward ? -diagonal : diagonal
        }
        // Turn the outline so the lines run along x, scan it, and turn the lines back.
        let turned = outline.map { rotate($0, by: -angle) }
        let rows = scan(turned, spacing: spacing, inset: width / 2)
        return join(rows).map { $0.map { rotate($0, by: angle) } }
    }

    /// The point turned by `angle` radians around the page's origin.
    static func rotate(_ point: CGPoint, by angle: Double) -> CGPoint {
        CGPoint(
            x: point.x * cos(angle) - point.y * sin(angle), y: point.x * sin(angle) + point.y * cos(angle))
    }

    /// One inside run of a scanned row.
    struct Run {
        let left: CGFloat
        let right: CGFloat
        let y: CGFloat
    }

    /// Each row's inside runs, from left to right: the horizontal lines every `spacing` from half
    /// a spacing below the top, cut by the outline's edges (even-odd), each end moved `inset` in.
    static func scan(_ outline: [CGPoint], spacing: Double, inset: Double) -> [[Run]] {
        let ring = outline.first == outline.last ? outline : outline + outline.prefix(1)
        let ys = ring.map(\.y)
        guard let top = ys.min(), let bottom = ys.max(), spacing > 0 else { return [] }
        var rows: [[Run]] = []
        var y = top + spacing / 2
        while y < bottom {
            var crossings: [CGFloat] = []
            for (a, b) in zip(ring, ring.dropFirst()) where (a.y <= y) != (b.y <= y) {
                crossings.append(a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x))
            }
            crossings.sort()
            var runs: [Run] = []
            for pair in stride(from: 0, to: crossings.count - 1, by: 2) {
                let left = crossings[pair] + inset
                let right = crossings[pair + 1] - inset
                if right > left { runs.append(Run(left: left, right: right, y: y)) }
            }
            rows.append(runs)
            y += spacing
        }
        return rows
    }

    /// The runs as strokes: rows of one run each join back and forth into one stroke, up to
    /// `maxPoints`; a row of several runs, where the outline turns in, gives a stroke per run.
    static func join(_ rows: [[Run]]) -> [[CGPoint]] {
        var strokes: [[CGPoint]] = []
        var open: [CGPoint] = []
        var rightward = true
        func close() {
            if open.count > 1 { strokes.append(open) }
            open = []
            rightward = true
        }
        for runs in rows {
            guard runs.count == 1, let run = runs.first else {
                close()
                strokes += runs.map { [CGPoint(x: $0.left, y: $0.y), CGPoint(x: $0.right, y: $0.y)] }
                continue
            }
            if open.count >= rowsPerStroke * 2 { close() }
            let left = CGPoint(x: run.left, y: run.y)
            let right = CGPoint(x: run.right, y: run.y)
            open += rightward ? [left, right] : [right, left]
            rightward.toggle()
        }
        close()
        return strokes
    }
}

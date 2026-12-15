// A line's pattern drawn as plain strokes (#510): the tablet has no dash style of its own, so a
// dashed line is its stroke cut into pieces along its path, as the Palette plugin draws one. The
// patterns' lengths come from the registry (`notefile.stroke-styles`) through the app layer.
import CoreGraphics
import Foundation

/// A line's pattern, by its name in the registry (`notefile.stroke-styles` › `patterns`).
public enum LinePattern: String, Sendable, Equatable, CaseIterable {
    case solid, dashed, longDashes, dotted, dashDot
}

public enum StrokeStyle {
    /// The shortest unit a pattern counts in, in page pixels, so a thin line's dashes still show.
    public static let shortestUnit = 4.0

    /// The pieces of the path `points` drawn with `lengths`: dash, gap, dash, gap, and so on, each
    /// a multiple of the line's `width` in page pixels (at least `shortestUnit`), repeated along
    /// the path. Each piece has two points or more. The whole path is one piece when `lengths` is
    /// empty (a solid line) or the path is shorter than the first dash, so a short stroke never
    /// vanishes.
    public static func segments(of points: [CGPoint], lengths: [Int], width: Double) -> [[CGPoint]] {
        let unit = max(width, shortestUnit)
        let pattern = lengths.map { Double($0) * unit }
        guard points.count > 1, !pattern.isEmpty, pattern.allSatisfy({ $0 > 0 }) else { return [points] }
        var pieces: [[CGPoint]] = []
        var piece: [CGPoint] = [points[0]]
        var index = 0
        var left = pattern[0]
        var drawing = true
        for (start, end) in zip(points, points.dropFirst()) {
            var from = start
            var edge = hypot(end.x - from.x, end.y - from.y)
            while edge >= left, edge > 0 {
                let share = left / edge
                let cut = CGPoint(x: from.x + (end.x - from.x) * share, y: from.y + (end.y - from.y) * share)
                if drawing {
                    piece.append(cut)
                    if piece.count > 1 { pieces.append(piece) }
                    piece = []
                } else {
                    piece = [cut]
                }
                drawing.toggle()
                edge -= left
                from = cut
                index = (index + 1) % pattern.count
                left = pattern[index]
            }
            left -= edge
            if drawing { piece.append(end) }
        }
        // A gap that ends where the path ends leaves a piece of no length: it is no dash.
        if drawing, piece.count > 1, piece.contains(where: { $0 != piece[0] }) { pieces.append(piece) }
        return pieces.isEmpty ? [points] : pieces
    }
}

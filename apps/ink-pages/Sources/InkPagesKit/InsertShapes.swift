// The shapes and the table of Insert in the extension (#351, #350): one list of entries, each a function from a
// box to the strokes that outline it, written as the pen strokes the tablet already accepts (#973). The page lists
// `ids` and asks for one by its id; it holds no code of its own for a shape. Pure geometry in page pixels.
import PortableFoundation

public enum InsertShapes {
    /// One shape of the Insert list: its id, and the strokes, each a path of points, that outline it in `box`.
    struct Entry: Sendable {
        let id: String
        let strokes: @Sendable (CGRect) -> [[CGPoint]]
    }

    /// The id of the table, which takes a number of rows and columns and is not in `entries`.
    public static let tableID = "table"

    /// A regular polygon of `sides` corners, one corner at the top, closed on its first corner.
    static func polygon(sides: Int) -> @Sendable (CGRect) -> [[CGPoint]] {
        { box in
            let points = (0...sides).map { corner -> CGPoint in
                let turn = -CGFloat.pi / 2 + 2 * CGFloat.pi * CGFloat(corner % sides) / CGFloat(sides)
                return CGPoint(x: box.midX + box.width / 2 * cos(turn), y: box.midY + box.height / 2 * sin(turn))
            }
            return [points]
        }
    }

    /// A star of `points` tips, one tip at the top; each inner corner at `innerShare` of the tip's distance.
    static func star(points tips: Int, innerShare: CGFloat) -> @Sendable (CGRect) -> [[CGPoint]] {
        { box in
            let corners = (0...(2 * tips)).map { corner -> CGPoint in
                let turn = -CGFloat.pi / 2 + CGFloat.pi * CGFloat(corner % (2 * tips)) / CGFloat(tips)
                let share = corner % 2 == 0 ? 1 : innerShare
                return CGPoint(
                    x: box.midX + share * box.width / 2 * cos(turn), y: box.midY + share * box.height / 2 * sin(turn))
            }
            return [corners]
        }
    }

    /// A square bracket, one open path: `[` has its back on the left and opens to the right.
    static func bracket(opensRight: Bool) -> @Sendable (CGRect) -> [[CGPoint]] {
        { box in
            let back = opensRight ? box.minX : box.maxX
            let tips = opensRight ? box.maxX : box.minX
            return [
                [
                    CGPoint(x: tips, y: box.minY), CGPoint(x: back, y: box.minY), CGPoint(x: back, y: box.maxY),
                    CGPoint(x: tips, y: box.maxY),
                ]
            ]
        }
    }

    /// A shape the geometry of Insert › Shape (`ShapeDrawing`) already makes, as the strokes of its outline.
    static func drawn(_ kind: ShapeKind) -> @Sendable (CGRect) -> [[CGPoint]] {
        { box in
            let page = CGSize(width: box.maxX, height: box.maxY)
            let shape: GeometryShape
            if kind.isStroke {
                shape = ShapeDrawing.shape(
                    kind, from: CGPoint(x: box.minX, y: box.midY), to: CGPoint(x: box.maxX, y: box.midY),
                    constrained: false, page: page)
            } else {
                shape = ShapeDrawing.shape(
                    kind, from: CGPoint(x: box.minX, y: box.minY), to: CGPoint(x: box.maxX, y: box.maxY),
                    constrained: false, page: page)
            }
            return [shape.strokePoints]
        }
    }

    /// The list: every entry the Insert menu offers besides the table, in its order. A new shape is one line here.
    static let entries: [Entry] = [
        Entry(id: "line", strokes: drawn(.line)),
        Entry(id: "arrow", strokes: drawn(.arrow)),
        Entry(id: "rectangle", strokes: drawn(.rectangle)),
        Entry(id: "roundedRectangle", strokes: drawn(.roundedRectangle)),
        Entry(id: "ellipse", strokes: drawn(.ellipse)),
        Entry(id: "triangle", strokes: drawn(.triangle)),
        Entry(id: "diamond", strokes: drawn(.diamond)),
        Entry(id: "pentagon", strokes: polygon(sides: 5)),
        Entry(id: "hexagon", strokes: polygon(sides: 6)),
        Entry(id: "star", strokes: star(points: 5, innerShare: 0.4)),
        Entry(id: "bracketLeft", strokes: bracket(opensRight: true)),
        Entry(id: "bracketRight", strokes: bracket(opensRight: false)),
    ]

    /// The ids of the Insert list, in order, the table last.
    public static var ids: [String] { entries.map(\.id) + [tableID] }

    /// A shape's side, as a share of the page's width, as the box of a click (`ShapeDrawing`).
    static let sideParts: CGFloat = 5

    /// The fewest page pixels a table's cell has, so a table of many lines still has cells.
    public static let minimumCell = 8
    /// A table's cell at most this wide and this tall, in page pixels; a table of many cells is made smaller.
    static let cell = (width: 240, height: 120)
    /// The part of the safe area a table may fill.
    static let tableShare: Double = 1

    /// The strokes of the shape `id`, as elements for a page of `page` pixels, at its top left corner; nil for an id
    /// the list does not hold, or for the table (`table(rows:columns:page:)`).
    public static func elements(id: String, page: (width: Int, height: Int)) -> [InsertedElement]? {
        guard let entry = entries.first(where: { $0.id == id }) else { return nil }
        let side = (CGFloat(page.width) / sideParts).rounded()
        let box = CGRect(x: 0, y: 0, width: side, height: side)
        return entry.strokes(box).compactMap(stroke)
    }

    /// The most lines of a table: one edit holds at most this many elements (`EditLimit.elements`).
    public static var mostLines: Int { EditLimit.elements.most }

    /// A table of `rows` by `columns` equal cells, drawn as one stroke for each line: rows + 1 lines across and
    /// columns + 1 down. Nil for fewer than one row or column, for more lines than one edit holds, or for a cell
    /// under `minimumCell` pixels on `page`.
    public static func table(rows: Int, columns: Int, page: (width: Int, height: Int)) -> [InsertedElement]? {
        guard rows >= 1, columns >= 1, rows + columns + 2 <= mostLines else { return nil }
        let area = PageSafeArea.of(width: page.width, height: page.height)
        let room = (
            width: Double(area.right - area.left) * tableShare, height: Double(area.bottom - area.top) * tableShare
        )
        let scale = min(
            1, room.width / Double(columns * cell.width), room.height / Double(rows * cell.height))
        let (width, height) = (Int(Double(cell.width) * scale), Int(Double(cell.height) * scale))
        guard width >= minimumCell, height >= minimumCell else { return nil }
        let (right, bottom) = (columns * width, rows * height)
        let across = (0...rows).map { [CGPoint(x: 0, y: $0 * height), CGPoint(x: right, y: $0 * height)] }
        let down = (0...columns).map { [CGPoint(x: $0 * width, y: 0), CGPoint(x: $0 * width, y: bottom)] }
        return (across + down).compactMap(stroke)
    }

    /// One pen stroke through `points`, at whole pixels with none twice in a row, in the tablet's black and the width
    /// of every inserted shape; nil when the path is a dot.
    static func stroke(_ points: [CGPoint]) -> InsertedElement? {
        let pixels = points.map { [Int($0.x.rounded()), Int($0.y.rounded())] }
        let path = pixels.indices.filter { $0 == 0 || pixels[$0] != pixels[$0 - 1] }.map { pixels[$0] }
        guard path.count > 1 else { return nil }
        return .stroke(points: path, penColor: 0, thickness: ShapeDrawing.penWidth)
    }
}

// The one write path's operation (#313): what the Mac sends for one edit, in our own words. The
// tablet helper inside Device Link applies it (#312, route T); a page move, a template change and a
// restore are written by the Mac (route B), the recorded exceptions of AGENTS.md. A stroke's colour is a `PenTone`, and no
// other field carries one, so no colour can enter a note through an operation (only Manta tones,
// owner 2026-11-26).
import PortableFoundation

/// The Manta's four pen tones (`docs/supernote.md` › Greys and colours), by the value the tablet
/// helper's stroke insert takes; no other colour can be written (#327).
public enum PenTone: Int, Sendable, Equatable, Codable, CaseIterable {
    case black = 0x00
    case darkGrey = 0x9D
    case grey = 0xC9
    case white = 0xFE
}

/// A rectangle on a page, in page pixels.
public struct EditRect: Sendable, Equatable, Codable {
    public let left: Int
    public let top: Int
    public let right: Int
    public let bottom: Int

    public init(left: Int, top: Int, right: Int, bottom: Int) {
        self.left = left
        self.top = top
        self.right = right
        self.bottom = bottom
    }

    /// The smallest rect that holds this one and `other`.
    public func union(_ other: EditRect) -> EditRect {
        EditRect(
            left: min(left, other.left), top: min(top, other.top), right: max(right, other.right),
            bottom: max(bottom, other.bottom))
    }

    /// The smallest rect of whole pixels that holds every point; empty at the origin for none.
    public init(around points: [CGPoint]) {
        let xs = points.map(\.x)
        let ys = points.map(\.y)
        self.init(
            left: Int((xs.min() ?? 0).rounded(.down)), top: Int((ys.min() ?? 0).rounded(.down)),
            right: Int((xs.max() ?? 0).rounded(.up)), bottom: Int((ys.max() ?? 0).rounded(.up)))
    }
}

/// Who writes an operation's bytes.
public enum WriteRoute: Sendable, Equatable {
    /// The tablet helper, with the tablet's own file API.
    case tablet
    /// The Mac writes the note and copies it back: a page move, a template change (#263, #337).
    case mac
}

/// One edit of one note, made on the Mac's copy whose hash is `baseHash`.
public struct TabletOperation: Sendable, Equatable {
    public enum Change: Sendable, Equatable {
        /// Moves page `from` to `to`, both from 0.
        case movePage(from: Int, to: Int)
        /// A typed text box at `rect`.
        case insertText(String, rect: EditRect, fontSize: Int)
        /// A picture file on the Mac, already in Manta greys, at `rect`.
        case insertPicture(URL, rect: EditRect)
        /// Inserts strokes, text boxes and pictures together, as a paste does (#327).
        case insertElements([HelperElement])
        /// Moves or resizes each element, by its number on the page from 1, to its rect.
        case placeElements([ElementPlacement])
        /// Resizes, rotates or flips elements: each target one tablet call, in order (#326).
        case transformElements([TransformTarget])
        /// Deletes the elements, by their numbers on the page from 1.
        case deleteElements([Int])
        /// Makes the elements numbered from 1 a Heading of `level` 1 to 4, the level of the
        /// tablet's own buttons (#252, #345): one call, at most `ElementTransform.numbersPerCall`.
        case setHeading([Int], level: Int)
        /// Sets the pen colour or the thickness of the strokes and shapes numbered from 1, in
        /// place (#510); at least one of the two is set.
        case restyleElements([Int], penColor: PenTone?, thickness: Int?)
        /// Inserts `with` and deletes the elements numbered from 1 after it, in one send: a line
        /// pattern's pieces in place of its strokes (#510). The insert comes first, so a failure
        /// never loses a stroke.
        case replaceElements([Int], with: [HelperElement])
        /// Sets the text and font size of the text box numbered `number` from 1, its box at `rect` (#264).
        case editText(number: Int, rect: EditRect, text: String, fontSize: Int)
        /// Inserts a page at `page` with a system template such as `style_white`.
        case insertPage(template: String)
        /// Removes the pages at these places, each from 0; `page` is the lowest.
        case removePages([Int])
        /// Adds a typed keyword to the page with the tablet's keyword call (#346).
        case insertKeyword(String)
        /// Removes the page's keyword `index`, from 0. shortcut: the index counts the page's keywords
        /// in footer order, as `NoteFile.keywords()` lists them; the device round of #346 measures
        /// the tablet's order, and the Kit maps from it then.
        case deleteKeyword(index: Int)
        /// Puts the pages at these places, each from 0, on `template`, a value as `insertPage`
        /// takes it (#337, route B): the Mac points each page at the template's stored background.
        /// `scratchAdded` when the write path added a last page on the template for the note to
        /// store it, which the Mac's bytes leave out; an edit never sets it.
        case changeTemplate(pages: [Int], template: String, scratchAdded: Bool = false)
        /// Puts the note back as the backup kept before an edit: Revert to Backup's route, for
        /// the undo of a removal (#329). `restoresPages` names the pages, from 0 and still in the
        /// note, whose content it puts back: the undo of an insert, a delete, a transform or a
        /// text box edit (#264), or of a template change (#337), whose pages change back.
        case restoreBackup(URL, restoresPages: [Int] = [])
    }

    /// The note on the tablet, by its full path.
    public let note: String
    /// The hash of the Mac's copy the edit was made on.
    public let baseHash: String
    /// The page the change targets, from 0.
    public let page: Int
    public let change: Change
    /// The name the tablet's ledger knows this edit by (#888). It says which edit this is, not what
    /// it does, so `==` leaves it out; an edit aimed or based again is the same edit and keeps it.
    public let key: EditKey

    public init(note: String, baseHash: String, page: Int, change: Change, key: EditKey = EditKey()) {
        self.note = note
        self.baseHash = baseHash
        self.page = page
        self.change = change
        self.key = key
    }

    public static func == (left: Self, right: Self) -> Bool {
        left.note == right.note && left.baseHash == right.baseHash && left.page == right.page
            && left.change == right.change
    }

    /// The same change under another key: a new one makes it an edit of its own, for another note or
    /// after a run of this one that left the note as it was.
    public func renewed(as key: EditKey = EditKey()) -> TabletOperation {
        TabletOperation(note: note, baseHash: baseHash, page: page, change: change, key: key)
    }

    /// The operation of an edit from the history (#328); nil for the restore of a page without
    /// the backup kept before its removal, the only copy of that page's content.
    public init?(_ edit: NoteEdit, note: String, baseHash: String, backup: URL? = nil) {
        switch edit {
        case .movePage(let from, let to):
            self.init(note: note, baseHash: baseHash, page: from, change: .movePage(from: from, to: to))
        case .insertPage(let at, let template):
            self.init(note: note, baseHash: baseHash, page: at, change: .insertPage(template: template))
        case .removePages(let at):
            guard let lowest = at.min() else { return nil }
            self.init(note: note, baseHash: baseHash, page: lowest, change: .removePages(at.sorted()))
        case .insertKeyword(let page, let text):
            self.init(note: note, baseHash: baseHash, page: page, change: .insertKeyword(text))
        case .removeKeyword(let page, let index, _):
            self.init(note: note, baseHash: baseHash, page: page, change: .deleteKeyword(index: index))
        case .restoreKeywords(let page):
            guard let backup else { return nil }
            self.init(
                note: note, baseHash: baseHash, page: page, change: .restoreBackup(backup, restoresPages: [page]))
        case .changeTemplate(let pages, let template):
            guard let lowest = pages.min() else { return nil }
            self.init(
                note: note, baseHash: baseHash, page: lowest,
                change: .changeTemplate(pages: pages.sorted(), template: template))
        case .restoreTemplates(let pages):
            guard let backup, let lowest = pages.min() else { return nil }
            self.init(
                note: note, baseHash: baseHash, page: lowest,
                change: .restoreBackup(backup, restoresPages: pages.sorted()))
        case .moveElements(let move):
            self.init(note: note, baseHash: baseHash, page: move.page, change: .placeElements(move.placements))
        case .insertPicture(let page, let file, let rect):
            self.init(note: note, baseHash: baseHash, page: page, change: .insertPicture(file, rect: rect))
        case .insertText(let page, let text, let rect, let fontSize):
            self.init(
                note: note, baseHash: baseHash, page: page, change: .insertText(text, rect: rect, fontSize: fontSize))
        case .insertShape(let page, let shape, let penColor, let penWidth):
            self.init(
                note: note, baseHash: baseHash, page: page,
                change: .insertElements([.geometry(shape, penColor: penColor, penWidth: penWidth)]))
        case .transformElements(let transform):
            guard transform.refusal == nil else { return nil }
            self.init(
                note: note, baseHash: baseHash, page: transform.page, change: .transformElements(transform.targets))
        case .pasteElements(let page, let elements):
            self.init(note: note, baseHash: baseHash, page: page, change: .insertElements(elements))
        case .deleteElements(let page, let elements):
            self.init(
                note: note, baseHash: baseHash, page: page,
                change: .deleteElements(elements.map { $0.record + 1 }.sorted()))
        case .setHeading(let page, let elements, let level):
            self.init(
                note: note, baseHash: baseHash, page: page,
                change: .setHeading(elements.map { $0.record + 1 }.sorted(), level: level))
        case .editText(let page, let element, let text, let fontSize, let rect):
            self.init(
                note: note, baseHash: baseHash, page: page,
                change: .editText(number: element.record + 1, rect: rect, text: text, fontSize: fontSize))
        case .restyleElements(let restyle):
            self.init(note: note, baseHash: baseHash, page: restyle.page, change: restyle.change)
        case .restorePages(let pages):
            guard let backup, let lowest = pages.min() else { return nil }
            self.init(note: note, baseHash: baseHash, page: lowest, change: .restoreBackup(backup))
        case .revertInsert(let page), .restoreElements(let page):
            guard let backup else { return nil }
            self.init(
                note: note, baseHash: baseHash, page: page, change: .restoreBackup(backup, restoresPages: [page]))
        }
    }

    public var route: WriteRoute {
        switch change {
        case .movePage, .changeTemplate, .restoreBackup: .mac
        default: .tablet
        }
    }

    /// The pages of the note before the edit that the edit may change, from 0; every other page
    /// must keep its bytes. A page move changes none: each page keeps its bytes at a new place. An
    /// added page counts the pages beside it, the one the person is on among them, which the tablet
    /// saves as it adds the page (#512).
    public var editedPages: Set<Int> {
        switch change {
        case .insertPage: Set([page - 1, page].filter { $0 >= 0 })
        // A page put back in place is edited; pages put back after a removal are new to the copy.
        case .restoreBackup(_, let restoresPages): Set(restoresPages)
        case .changeTemplate(let pages, _, _): Set(pages)
        case .movePage: []
        case .removePages(let pages): Set(pages)
        default: [page]
        }
    }

    /// The bounds the edit writes into, when it writes into one place of a page.
    public var bounds: EditRect? {
        switch change {
        case .insertText(_, let rect, _), .insertPicture(_, let rect), .editText(_, let rect, _, _): rect
        case .placeElements(let placements) where placements.count == 1: placements[0].rect
        case .insertElements(let elements):
            elements.first.map { first in elements.dropFirst().reduce(first.box) { $0.union($1.box) } }
        default: nil
        }
    }

    /// The refusal of this operation on a copy whose hash is `hash`: nil on its own base.
    public func refusal(onBase hash: String) -> WriteFailure? {
        hash == baseHash ? nil : .staleBase
    }

    /// The helper's operations, as `plugins/device-link/src/editor/operations.ts` reads them; empty
    /// for an operation the Mac writes. A picture names its local file; inkctl copies it.
    public var helperOperations: [HelperOperation] {
        switch change {
        case .movePage, .changeTemplate, .restoreBackup: []
        case .insertText(let text, let rect, let fontSize):
            [.insertElements(page: page, elements: [.text(text, rect: rect, fontSize: fontSize)])]
        case .insertPicture(let file, let rect):
            [.insertElements(page: page, elements: [.picture(file.path(percentEncoded: false), rect: rect)])]
        case .placeElements(let placements):
            placements.map { .modifyElements(page: page, num: $0.number, rect: $0.rect) }
        case .transformElements(let targets):
            targets.map { target in
                switch target {
                case .strokes(let numbers, let matrix):
                    .transformElements(page: page, nums: numbers, matrix: matrix.values)
                case .textBox(let number, let rect): .modifyElements(page: page, num: number, rect: rect)
                case .picture(let number, let rect, let file):
                    .modifyElements(page: page, num: number, rect: rect, file: file.path(percentEncoded: false))
                }
            }
        case .deleteElements(let numbers):
            Self.calls(numbers).map { .deleteElements(page: page, nums: $0) }
        case .editText(let number, let rect, let text, let fontSize):
            [.modifyElements(page: page, num: number, rect: rect, text: TextChange(text: text, fontSize: fontSize))]
        case .setHeading(let numbers, let level):
            [.setHeading(page: page, nums: numbers, level: level)]
        case .insertElements(let elements):
            Self.calls(elements).map { .insertElements(page: page, elements: $0) }
        case .restyleElements(let numbers, let penColor, let thickness):
            Self.calls(numbers).map {
                .restyleElements(page: page, nums: $0, penColor: penColor, thickness: thickness)
            }
        case .replaceElements(let numbers, let elements):
            Self.calls(elements).map { .insertElements(page: page, elements: $0) }
                + Self.calls(numbers).map { .deleteElements(page: page, nums: $0) }
        case .insertPage(let template): [.insertPage(page: page, template: template)]
        case .insertKeyword(let text): [.insertKeyword(page: page, text: text)]
        case .deleteKeyword(let index): [.deleteKeyword(page: page, index: index)]
        // Highest first, so each number still names the page the owner picked.
        case .removePages(let pages): pages.sorted(by: >).map { .removePage(page: $0) }
        }
    }

    /// `items` in runs of at most `ElementTransform.numbersPerCall`, the most elements one helper
    /// operation holds (`LIMITS.elements`): a paste or a delete of more is several operations of
    /// one send, never one the helper refuses.
    static func calls<Item>(_ items: [Item]) -> [[Item]] {
        stride(from: 0, to: items.count, by: ElementTransform.numbersPerCall).map {
            Array(items[$0..<min($0 + ElementTransform.numbersPerCall, items.count)])
        }
    }
}

/// One element's new place.
public struct ElementPlacement: Sendable, Equatable {
    public let number: Int
    public let rect: EditRect

    public init(number: Int, rect: EditRect) {
        self.number = number
        self.rect = rect
    }
}

/// An operation of the tablet helper, in its JSON shape.
public enum HelperOperation: Sendable, Equatable, Encodable {
    case insertElements(page: Int, elements: [HelperElement])
    /// A picture names its new file: the helper inserts it at `rect` and deletes the old one. A
    /// text box may take a new text and font size (#264).
    case modifyElements(page: Int, num: Int, rect: EditRect, file: String? = nil, text: TextChange? = nil)
    case transformElements(page: Int, nums: [Int], matrix: [Double])
    case deleteElements(page: Int, nums: [Int])
    case setHeading(page: Int, nums: [Int], level: Int)
    /// A pen colour or a thickness set on strokes and shapes in place (#510).
    case restyleElements(page: Int, nums: [Int], penColor: PenTone?, thickness: Int?)
    case insertPage(page: Int, template: String)
    case removePage(page: Int)
    case insertKeyword(page: Int, text: String)
    case deleteKeyword(page: Int, index: Int)
    case openNote

    private enum Key: String, CodingKey {
        case op, page, elements, num, rect, file, text, fontSize, nums, matrix, template, index, penColor, thickness,
            level
    }

    /// The helper's name of the operation.
    private var name: String {
        switch self {
        case .insertElements: "insertElements"
        case .modifyElements: "modifyElements"
        case .transformElements: "transformElements"
        case .deleteElements: "deleteElements"
        case .setHeading: "setHeading"
        case .restyleElements: "restyleElements"
        case .insertPage: "insertPage"
        case .removePage: "removePage"
        case .insertKeyword: "insertKeyword"
        case .deleteKeyword: "deleteKeyword"
        case .openNote: "openNote"
        }
    }

    /// The page the operation targets, from 0; none for `openNote`.
    private var page: Int? {
        switch self {
        case .insertElements(let page, _), .modifyElements(let page, _, _, _, _), .transformElements(let page, _, _),
            .deleteElements(let page, _), .setHeading(let page, _, _), .restyleElements(let page, _, _, _),
            .insertPage(let page, _),
            .removePage(let page),
            .insertKeyword(let page, _), .deleteKeyword(let page, _):
            page
        case .openNote: nil
        }
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: Key.self)
        try container.encode(name, forKey: .op)
        try container.encodeIfPresent(page, forKey: .page)
        switch self {
        case .insertElements(_, let elements):
            try container.encode(elements, forKey: .elements)
        case .modifyElements(_, let num, let rect, let file, let text):
            try container.encode(num, forKey: .num)
            try container.encode(rect, forKey: .rect)
            try container.encodeIfPresent(file, forKey: .file)
            try container.encodeIfPresent(text?.text, forKey: .text)
            try container.encodeIfPresent(text?.fontSize, forKey: .fontSize)
        case .transformElements(_, let nums, let matrix):
            try container.encode(nums, forKey: .nums)
            try container.encode(matrix, forKey: .matrix)
        case .deleteElements(_, let nums):
            try container.encode(nums, forKey: .nums)
        case .setHeading(_, let nums, let level):
            try container.encode(nums, forKey: .nums)
            try container.encode(level, forKey: .level)
        case .restyleElements(_, let nums, let penColor, let thickness):
            try container.encode(nums, forKey: .nums)
            try container.encodeIfPresent(penColor?.rawValue, forKey: .penColor)
            try container.encodeIfPresent(thickness, forKey: .thickness)
        case .insertPage(_, let template):
            try container.encode(template, forKey: .template)
        case .insertKeyword(_, let text):
            try container.encode(text, forKey: .text)
        case .deleteKeyword(_, let index):
            try container.encode(index, forKey: .index)
        case .removePage, .openNote:
            break
        }
    }
}

/// A text box's new text and font size, as the helper's `modifyElements` takes them (#264).
public struct TextChange: Sendable, Equatable {
    public let text: String
    public let fontSize: Int

    public init(text: String, fontSize: Int) {
        self.text = text
        self.fontSize = fontSize
    }
}

/// A shape the tablet keeps as its own geometry element, type 700, in page pixels (#463): the
/// Device Link helper's `geometry` element takes exactly these.
public enum GeometryShape: Sendable, Equatable, Codable {
    /// The tablet's line tool, `straightLine`.
    case line(from: CGPoint, to: CGPoint)
    /// `GEO_polygon`: the corners in order; the closing point is added when sent.
    case polygon([CGPoint])
    /// `GEO_circle` when the two radii are equal, else `GEO_ellipse`; never turned, as the helper
    /// takes angle 0 only (#463).
    case ellipse(center: CGPoint, horizontal: Int, vertical: Int)

    /// The most points the helper takes for a polygon, the closing one included.
    public static let maxPolygonPoints = 64
    /// The fewest corners a polygon has: a triangle.
    public static let minPolygonCorners = 3

    /// The box the shape covers.
    public var box: EditRect {
        switch self {
        case .line(let from, let to): EditRect(around: [from, to])
        case .polygon(let corners): EditRect(around: corners)
        case .ellipse(let center, let horizontal, let vertical):
            EditRect(
                around: [
                    CGPoint(x: center.x - CGFloat(horizontal), y: center.y - CGFloat(vertical)),
                    CGPoint(x: center.x + CGFloat(horizontal), y: center.y + CGFloat(vertical)),
                ])
        }
    }

    /// Whether the helper takes the shape on a page of `size` pixels: a line of two distinct ends,
    /// a polygon of 3 corners up to one under the limit, radii from 1, all of it on the page.
    public func fits(on size: CGSize) -> Bool {
        let box = box
        let onPage =
            box.left >= 0 && box.top >= 0 && CGFloat(box.right) <= size.width
            && CGFloat(box.bottom) <= size.height
        switch self {
        case .line(let from, let to):
            return onPage && from != to
        case .polygon(let corners):
            return onPage && (Self.minPolygonCorners..<Self.maxPolygonPoints).contains(corners.count)
        case .ellipse(_, let horizontal, let vertical):
            return onPage && horizontal >= 1 && vertical >= 1
        }
    }
}

/// An element the helper inserts, in its JSON shape.
public enum HelperElement: Sendable, Equatable, Encodable {
    /// A text box; `style` and a Heading `heading` of 1 to 4 when a Markdown text asks for them (#404).
    case text(String, rect: EditRect, fontSize: Int, style: TextBoxStyle = .plain, heading: Int? = nil)
    case picture(String, rect: EditRect)
    /// A pen stroke through `points`, in page pixels, as the helper's `stroke` element reads it.
    case stroke(points: [CGPoint], penColor: PenTone, thickness: Int)
    /// A shape as the tablet's geometry element, its line `penWidth` from 100 to 5000 as the helper checks (#463).
    case geometry(GeometryShape, penColor: PenTone, penWidth: Int)

    private enum Key: String, CodingKey {
        case kind, text, rect, fontSize, file, points, penColor, thickness, shape, center, major, minor, angle, penWidth
        case bold, italic, heading
    }

    /// The box the element covers: a stroke's points, a shape's box, a text box's or a picture's rect.
    public var box: EditRect {
        switch self {
        case .text(_, let rect, _, _, _), .picture(_, let rect): rect
        case .stroke(let points, _, _): EditRect(around: points)
        case .geometry(let shape, _, _): shape.box
        }
    }

    /// `[x, y]` in whole page pixels, as the helper's `parsePoint` reads it.
    private static func pixels(_ points: [CGPoint]) -> [[Int]] {
        points.map { [Int($0.x.rounded()), Int($0.y.rounded())] }
    }

    /// A stroke's points as `pixels` gives them, less each on the same pixel as the one before: an
    /// outline the tablet drew has several in one pixel (#884). A dot keeps the 2 points a stroke needs.
    private static func path(_ points: [CGPoint]) -> [[Int]] {
        let pixels = pixels(points)
        let path = pixels.indices.filter { $0 == 0 || pixels[$0] != pixels[$0 - 1] }.map { pixels[$0] }
        return path.count > 1 ? path : Array(pixels.prefix(2))
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: Key.self)
        switch self {
        case .stroke(let points, let penColor, let thickness):
            try container.encode("stroke", forKey: .kind)
            try container.encode(Self.path(points), forKey: .points)
            for (value, key) in [(penColor.rawValue, Key.penColor), (thickness, Key.thickness)] {
                try container.encode(value, forKey: key)
            }
        case .text(let text, let rect, let fontSize, let style, let heading):
            try container.encode("text", forKey: .kind)
            try container.encode(text, forKey: .text)
            try container.encode(rect, forKey: .rect)
            try container.encode(fontSize, forKey: .fontSize)
            // Flat on the element, as Device Link reads them, each left out when off: a plain box's
            // JSON stays as it was.
            if style.bold { try container.encode(true, forKey: .bold) }
            if style.italic { try container.encode(true, forKey: .italic) }
            try container.encodeIfPresent(heading, forKey: .heading)
        case .picture(let file, let rect):
            try container.encode("picture", forKey: .kind)
            try container.encode(file, forKey: .file)
            try container.encode(rect, forKey: .rect)
        case .geometry(let shape, let penColor, let penWidth):
            try container.encode("geometry", forKey: .kind)
            switch shape {
            case .line(let from, let to):
                try container.encode("straightLine", forKey: .shape)
                try container.encode(Self.pixels([from, to]), forKey: .points)
            case .polygon(let corners):
                try container.encode("GEO_polygon", forKey: .shape)
                try container.encode(Self.pixels(corners + corners.prefix(1)), forKey: .points)
            case .ellipse(let center, let horizontal, let vertical):
                try container.encode(horizontal == vertical ? "GEO_circle" : "GEO_ellipse", forKey: .shape)
                try container.encode(Self.pixels([center])[0], forKey: .center)
                try container.encode(horizontal, forKey: .major)
                try container.encode(vertical, forKey: .minor)
                try container.encode(0, forKey: .angle)
            }
            try container.encode(penColor.rawValue, forKey: .penColor)
            try container.encode(penWidth, forKey: .penWidth)
        }
    }
}

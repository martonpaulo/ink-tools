// Where an inserted element lands on a page (#264, #881): one rule for a pick, a drop and a paste, for every kind.
// A drop lands where it was dropped; a pick and a paste land in the middle of what is seen of the page that fills
// more of the view. The element stays inside the page's safe area. Pure: the extension gives what the view shows.
import PortableFoundation

/// The part of a page a placed element may cover (#577): above the note's page bar, and clear of the note
/// toolbar's band on either side, as the toolbar can be on either side.
/// shortcut: these are the measured values of ink-core's `pageArea.ts`, the owner of the safe area; the
/// extension's `insert.test.mjs` fails when the two differ. Read both from the registry once it has room.
public enum PageSafeArea {
    /// The page bar over a page's bottom edge, in page pixels [measured, Manta, #553].
    public static let pageBar = 116
    /// The note toolbar's band over a page's side, in page pixels [measured, Manta, #577].
    public static let toolbar = 116
    /// The space kept between the toolbar's band and what is placed beside it [measured, Manta, #577].
    public static let toolbarClearance = 12

    /// The safe area of a page of `width` by `height` page pixels.
    public static func of(width: Int, height: Int) -> EditRect {
        let left = min(toolbar + toolbarClearance, width / 2)
        return EditRect(left: left, top: 0, right: width - left, bottom: max(height - pageBar, 0))
    }
}

/// A page as the view shows it: its place in the note, the part of it that is seen, in page pixels, and how much
/// of the view it fills, in any unit the same for every page.
public struct SeenPage: Sendable, Equatable, Codable {
    public let page: Int
    public let seen: EditRect
    public let area: Double

    public init(page: Int, seen: EditRect, area: Double) {
        self.page = page
        self.seen = seen
        self.area = area
    }
}

public enum InsertPlace {
    /// A point on page `page`, from 0, in page pixels.
    public struct Point: Sendable, Equatable, Codable {
        public let page: Int
        public let x: Double
        public let y: Double

        public init(page: Int, x: Double, y: Double) {
            self.page = page
            self.x = x
            self.y = y
        }
    }

    /// Where a pick and a paste land: the middle of what is seen of the page that fills more of the view, the
    /// first one in the note on a tie; nil when no page is seen.
    public static func inView(_ pages: [SeenPage]) -> Point? {
        let most = pages.filter { $0.area > 0 }.min { one, other in
            one.area != other.area ? one.area > other.area : one.page < other.page
        }
        guard let most else { return nil }
        let seen = most.seen
        return Point(page: most.page, x: Double(seen.left + seen.right) / 2, y: Double(seen.top + seen.bottom) / 2)
    }

    /// The box of a picture of `width` by `height` pixels centred on `point`, on a page of `page` pixels: at most
    /// `PicturePlacement.widestShare` of the page's width, and `widest` pixels when it is given (the size limit of
    /// an edit), its aspect kept, and inside the page's safe area. Nil for a picture with no pixels or a page with no
    /// safe area.
    public static func picture(
        width: Int, height: Int, at point: Point, page: (width: Int, height: Int), widest: Int? = nil
    ) -> EditRect? {
        let area = PageSafeArea.of(width: page.width, height: page.height)
        let room = (width: Double(area.right - area.left), height: Double(area.bottom - area.top))
        guard width > 0, height > 0, room.width > 0, room.height > 0 else { return nil }
        let pixels = (width: Double(width), height: Double(height))
        var wanted = min(pixels.width, Double(page.width) * PicturePlacement.widestShare)
        if let widest { wanted = min(wanted, Double(max(widest, 1))) }
        let scale = min(wanted / pixels.width, room.width / pixels.width, room.height / pixels.height)
        let size = (
            width: max(Int((pixels.width * scale).rounded(.down)), 1),
            height: max(Int((pixels.height * scale).rounded(.down)), 1)
        )
        let (left, top) = corner(of: size, at: point, in: area)
        return EditRect(left: left, top: top, right: left + size.width, bottom: top + size.height)
    }

    /// A clipping Ink Pages cut or copied, `elements`, as it lands centered on `point`, on a page of `page` pixels
    /// (#327): every element moved by the same offset, so their layout stays, and the whole of them inside the
    /// page's safe area. Nil for no element, or one whose box is wider or taller than the safe area: a paste is never
    /// made smaller, as its strokes keep their width.
    public static func clipping(
        _ elements: [InsertedElement], at point: Point, page: (width: Int, height: Int)
    ) -> [InsertedElement]? {
        guard let first = elements.first?.box else { return nil }
        let frame = elements.dropFirst().reduce(first) { $0.union($1.box) }
        let area = PageSafeArea.of(width: page.width, height: page.height)
        let size = (width: frame.right - frame.left, height: frame.bottom - frame.top)
        guard size.width <= area.right - area.left, size.height <= area.bottom - area.top else { return nil }
        let (left, top) = corner(of: size, at: point, in: area)
        return elements.map { $0.moved(left - frame.left, top - frame.top) }
    }

    /// How far a duplicate lies from its original, across and down, in page pixels: 5 mm on the Manta.
    public static let duplicateStep = 60

    /// The last duplicate made: the box of its copy, and how far the copy lies from its original.
    public struct Duplicate: Sendable, Equatable, Codable {
        public let frame: EditRect
        public let dx: Int
        public let dy: Int
    }

    /// `elements` once more beside themselves (#335), all moved by one offset, so their layout stays: `duplicateStep`
    /// down and to the right, or another diagonal when the page's safe area has no room there. `last` is the duplicate
    /// before: when `elements` are its copy, the new one goes on by the same offset, so a run of them is evenly
    /// spaced, and never turns back onto the one before. Nil when no diagonal has room.
    public static func duplicate(
        _ elements: [InsertedElement], page: (width: Int, height: Int), last: Duplicate? = nil
    ) -> (elements: [InsertedElement], made: Duplicate)? {
        guard let first = elements.first?.box else { return nil }
        let frame = elements.dropFirst().reduce(first) { $0.union($1.box) }
        let area = PageSafeArea.of(width: page.width, height: page.height)
        let step = duplicateStep
        var offsets = [(step, step), (-step, step), (step, -step), (-step, -step)]
        if let last, last.frame == frame {
            offsets = offsets.filter { $0 != (last.dx, last.dy) && $0 != (-last.dx, -last.dy) }
            offsets.insert((last.dx, last.dy), at: 0)
        }
        for (dx, dy) in offsets {
            let moved = ElementMove.offset(frame, dx, dy)
            guard moved.left >= area.left, moved.right <= area.right, moved.top >= area.top, moved.bottom <= area.bottom
            else { continue }
            return (elements.map { $0.moved(dx, dy) }, Duplicate(frame: moved, dx: dx, dy: dy))
        }
        return nil
    }

    /// The top left corner of a box of `size` centered on `point`, moved the least that keeps it inside `area`.
    private static func corner(of size: (width: Int, height: Int), at point: Point, in area: EditRect) -> (Int, Int) {
        let left = min(max(Int((point.x - Double(size.width) / 2).rounded()), area.left), area.right - size.width)
        let top = min(max(Int((point.y - Double(size.height) / 2).rounded()), area.top), area.bottom - size.height)
        return (left, top)
    }
}

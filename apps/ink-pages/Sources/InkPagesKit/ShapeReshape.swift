// The edit a drag on a shape's handle makes (#352): the tablet's helper deletes the shape, then inserts the
// geometry element of the new one, in the stored shape's tone and width; the note read again must hold it as
// the same kind of shape where the drag left it, and every other element as it was. Pure: the reader gives
// each record's stored kind name and points.
import PortableFoundation

extension ShapeHandles {
    /// The line widths the helper's `geometry` element takes, as it checks them (#463).
    public static let penWidths = 100...5000

    /// Why a shape changed by its handles is not sent, by name.
    public enum Refusal: String, Sendable, Equatable {
        /// The stored shape's tone is none of the pen tones, so no geometry element can carry it.
        case tone
        /// The stored shape's width is outside `penWidths`.
        case width
    }

    /// One record of a page as the read-back reads it: its stored kind name, nil for ink, a picture or a text
    /// box, and its points in page pixels.
    public typealias StoredRecord = (stored: String?, points: [CGPoint])

    /// Why a stored shape of `penColor`, as its record stores it (0 is black), and `thickness` cannot be sent
    /// again as a geometry element; nil when it can.
    public static func refusal(penColor: Int, thickness: Int) -> Refusal? {
        if PenTone(rawValue: penColor) == nil { return .tone }
        return penWidths.contains(thickness) ? nil : .width
    }

    /// The element the helper's `insertElements` takes for `shape`, in the tone and the width of the stored shape
    /// it replaces; nil for what `refusal` names.
    /// shortcut: the line width is the stored record's thickness as it is; the tablet round of #352 measures which
    /// width a geometry insert takes for a stored shape's thickness, and the rule changes here then.
    public static func element(_ shape: GeometryShape, penColor: Int, thickness: Int) -> HelperElement? {
        guard refusal(penColor: penColor, thickness: thickness) == nil, let tone = PenTone(rawValue: penColor) else {
            return nil
        }
        return .geometry(shape, penColor: tone, penWidth: thickness)
    }

    /// Whether a record stored as `stored` with `points` reads as a shape of `kind` with a handle near each of
    /// `handles`, in order, within the reading tolerance, as the tablet keeps whole pixels or parts of one.
    public static func readsBack(
        kind: Kind, handles: [CGPoint], stored: String, points: [CGPoint], page: CGSize
    ) -> Bool {
        guard let shape = shape(stored: stored, points: points), let read = ShapeHandles(shape, page: page) else {
            return false
        }
        return read.kind == kind && read.handles.count == handles.count && zip(read.handles, handles).allSatisfy(isNear)
    }

    /// Whether a page read again after the reshape, `now`, holds one more shape of `kind` at `handles` than
    /// `kept`, the page's other records before it, and no other record more or less: the old shape is gone and
    /// the new one is there. Each other record keeping its ink is `NoteCheck.inkMoved`'s check.
    public static func replaced(
        kind: Kind, handles: [CGPoint], kept: [StoredRecord], now: [StoredRecord], page: CGSize
    ) -> Bool {
        func count(_ records: [StoredRecord]) -> Int {
            records.filter { record in
                record.stored.map {
                    readsBack(kind: kind, handles: handles, stored: $0, points: record.points, page: page)
                } ?? false
            }.count
        }
        return now.count == kept.count + 1 && count(now) == count(kept) + 1
    }
}

// A picture placed on the page before it is sent (#511): our own model of its page, its pixel size
// and its box, sized in place by its handles, as Preview and Freeform size a placed image. The box
// shown is the box sent.
import PortableFoundation

/// A picture being placed on a page: where it lands and how big, in page pixels.
public struct PictureDraft: Sendable, Equatable {
    public let page: Int
    /// The picture's own size, in its pixels: the aspect every resize keeps.
    public let pixels: CGSize
    /// The box the picture is drawn and sent at, in page pixels.
    public private(set) var box: EditRect

    public init(page: Int, pixels: CGSize, box: EditRect) {
        self.page = page
        self.pixels = pixels
        self.box = box
    }

    /// A draft of a picture of `pixels` centred on `centre`, at `PicturePlacement.box`'s default
    /// width and inside a page of `pageSize`.
    public static func at(_ centre: CGPoint, page: Int, pixels: CGSize, pageSize: CGSize) -> PictureDraft {
        PictureDraft(
            page: page, pixels: pixels, box: PicturePlacement.box(pixels: pixels, centredOn: centre, page: pageSize))
    }

    /// The draft with `handle` dragged to `point`, in page pixels: the opposite corner or side
    /// stays, a side handle keeps the other axis centred, and the picture's aspect is always kept,
    /// as a picture never stretches. The box stops at the page's edge and is never narrower than
    /// `PicturePlacement.narrowestShare` of the page, unless the page has no room for that.
    public func resized(_ handle: ResizeHandle, to point: CGPoint, pageSize: CGSize) -> PictureDraft {
        guard pixels.width > 0, pixels.height > 0 else { return self }
        let frame = box.rect
        let wanted = ElementTransform.resized(frame, handle: handle, to: point, keepRatio: true)
        let aspect = pixels.width / pixels.height
        // The room the fixed side leaves, on each axis, as a width.
        let roomX =
            handle.movesLeft
            ? frame.maxX
            : handle.movesRight ? pageSize.width - frame.minX : 2 * min(frame.midX, pageSize.width - frame.midX)
        let roomY =
            handle.movesTop
            ? frame.maxY
            : handle.movesBottom ? pageSize.height - frame.minY : 2 * min(frame.midY, pageSize.height - frame.midY)
        let room = min(roomX, roomY * aspect)
        let narrowest = min((pageSize.width * PicturePlacement.narrowestShare).rounded(), room)
        let width = min(max(wanted.width, narrowest), room).rounded()
        let height = (width / aspect).rounded()
        let left = handle.movesLeft ? frame.maxX - width : handle.movesRight ? frame.minX : frame.midX - width / 2
        let top = handle.movesTop ? frame.maxY - height : handle.movesBottom ? frame.minY : frame.midY - height / 2
        let x = min(max(left.rounded(), 0), max(pageSize.width - width, 0))
        let y = min(max(top.rounded(), 0), max(pageSize.height - height, 0))
        var draft = self
        draft.box = EditRect(CGRect(x: x, y: y, width: width, height: height))
        return draft
    }

    /// The draft with `handle` moved by `dx`, `dy` page pixels, as an arrow key moves it.
    public func nudged(_ handle: ResizeHandle, dx: CGFloat, dy: CGFloat, pageSize: CGSize) -> PictureDraft {
        let at = ResizeHandle.point(of: handle, in: box.rect)
        return resized(handle, to: CGPoint(x: at.x + dx, y: at.y + dy), pageSize: pageSize)
    }

    /// The draft moved by `dx`, `dy` page pixels, its size kept and its box inside the page.
    public func moved(dx: CGFloat, dy: CGFloat, pageSize: CGSize) -> PictureDraft {
        let frame = box.rect
        let x = min(max((frame.minX + dx).rounded(), 0), max(pageSize.width - frame.width, 0))
        let y = min(max((frame.minY + dy).rounded(), 0), max(pageSize.height - frame.height, 0))
        var draft = self
        draft.box = EditRect(CGRect(x: x, y: y, width: frame.width, height: frame.height))
        return draft
    }

    /// The draft on `page`, of `pageSize`: where its own page now is, or the nearest page after its own
    /// was removed (#895). A box larger than the page is made smaller, and the box stays inside it.
    public func following(to page: Int, pageSize: CGSize) -> PictureDraft {
        let frame = box.rect
        let share = min(1, pageSize.width / max(frame.width, 1), pageSize.height / max(frame.height, 1))
        let size = CGSize(width: (frame.width * share).rounded(.down), height: (frame.height * share).rounded(.down))
        return PictureDraft(page: page, pixels: pixels, box: EditRect(CGRect(origin: frame.origin, size: size)))
            .moved(dx: 0, dy: 0, pageSize: pageSize)
    }

    /// The box's width as a share of the page's width, from 0 to 1.
    public func widthShare(pageSize: CGSize) -> Double {
        pageSize.width > 0 ? Double(box.right - box.left) / Double(pageSize.width) : 0
    }

    /// Whether `point`, in page pixels, falls inside the draft's box.
    public func contains(_ point: CGPoint) -> Bool {
        box.rect.contains(point)
    }
}

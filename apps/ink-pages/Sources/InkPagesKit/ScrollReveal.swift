// The least scroll that shows a rectangle, as AppKit's `scrollRectToVisible` (#651): crop mode
// opens with its image and bar in view on a zoomed page.
import PortableFoundation

public enum ScrollReveal {
    /// The origin of `visible` moved as little as needed to show `target`, both in the content's
    /// coordinates. An axis that already shows the target does not move; a target longer than the
    /// view on an axis shows its top or left edge.
    public static func origin(showing target: CGRect, in visible: CGRect) -> CGPoint {
        CGPoint(
            x: axis(target.minX, target.maxX, visible.minX, visible.width),
            y: axis(target.minY, target.maxY, visible.minY, visible.height))
    }

    /// As `origin(showing:in:)`, and then `first`, inside `target`, moved into view too: on a view
    /// shorter than the target, crop mode's bar shows rather than the image's far edge.
    public static func origin(showing target: CGRect, first: CGRect, in visible: CGRect) -> CGPoint {
        let whole = origin(showing: target, in: visible)
        return origin(showing: first, in: CGRect(origin: whole, size: visible.size))
    }

    private static func axis(_ low: CGFloat, _ high: CGFloat, _ origin: CGFloat, _ length: CGFloat) -> CGFloat {
        if high - low > length || low < origin { return low }
        if high > origin + length { return high - length }
        return origin
    }
}

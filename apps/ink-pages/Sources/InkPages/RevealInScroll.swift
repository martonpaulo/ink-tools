import AppKit
import InkPagesKit
import SwiftUI

/// Asks the enclosing scroll, once per `key`, for the least move that shows this view's frame
/// (#651): crop mode opens with its image and bar in view on a zoomed page. `reveal` gets the
/// content offset to move to, in the inset-adjusted coordinates of `PageViewer.scrollTarget`, so the
/// page keys' scroll path makes the move. `first`, in this view's coordinates, shows even when the
/// whole frame cannot. Nothing is drawn and nothing is hit.
struct RevealInScroll<Key: Equatable>: NSViewRepresentable {
    let key: Key
    let first: CGRect
    /// Asked once the frame is laid out: false when an earlier view of the same key made the move.
    var isDue: () -> Bool = { true }
    let reveal: (CGPoint) -> Void

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeNSView(context: Context) -> RevealView { RevealView() }

    func updateNSView(_ view: RevealView, context: Context) {
        view.reveal = reveal
        view.isDue = isDue
        view.first = first
        guard context.coordinator.key != key else { return }
        context.coordinator.key = key
        view.pending = true
        // The frame may be laid out after this update; a later frame change reveals then.
        Task { @MainActor in view.revealIfPending() }
    }

    final class Coordinator {
        var key: Key?
    }

    final class RevealView: NSView {
        var reveal: (CGPoint) -> Void = { _ in }
        var isDue: () -> Bool = { true }
        var pending = false
        var first = CGRect.zero

        override func hitTest(_ point: NSPoint) -> NSView? { nil }

        /// `first` counts y from the top, as SwiftUI does.
        override var isFlipped: Bool { true }

        override func setFrameSize(_ newSize: NSSize) {
            super.setFrameSize(newSize)
            revealIfPending()
        }

        override func setFrameOrigin(_ newOrigin: NSPoint) {
            super.setFrameOrigin(newOrigin)
            revealIfPending()
        }

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            revealIfPending()
        }

        func revealIfPending() {
            guard pending, window != nil, bounds.width > 0, bounds.height > 0, let scroll = enclosingScrollView,
                let document = scroll.documentView
            else { return }
            let insets = scroll.contentInsets
            let shown = scroll.documentVisibleRect
            let visible = CGRect(
                x: shown.minX + insets.left, y: shown.minY + insets.top,
                width: shown.width - insets.left - insets.right, height: shown.height - insets.top - insets.bottom)
            guard visible.width > 0, visible.height > 0 else { return }
            pending = false
            guard isDue() else { return }
            let origin = ScrollReveal.origin(
                showing: convert(bounds, to: document), first: convert(first, to: document), in: visible)
            if origin != visible.origin { reveal(origin) }
        }
    }
}

extension RevealInScroll {
    /// The reveal laid over `frame`, in its parent's coordinates, with `first` in the frame's own:
    /// it draws nothing and takes no click or VoiceOver focus.
    static func over(
        _ frame: CGRect, key: Key, first: CGRect, isDue: @escaping () -> Bool = { true },
        reveal: @escaping (CGPoint) -> Void
    ) -> some View {
        RevealInScroll(key: key, first: first, isDue: isDue, reveal: reveal)
            .frame(width: frame.width, height: frame.height)
            .offset(x: frame.minX, y: frame.minY)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

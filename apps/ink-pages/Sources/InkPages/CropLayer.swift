import InkPagesKit
import SwiftUI

/// Crop mode of one image on its page (#355), as Preview's and Keynote's crop in place: the image
/// keeps its place, the part cut away is dimmed, eight handles pull the kept box, snapped to whole
/// image pixels. Tab reaches each handle and the arrow keys move it, by 10 pixels with Shift. The
/// bar names the size kept; Return or Crop applies, Escape or Cancel leaves the image unchanged.
/// Nothing fades in, so Reduce Motion needs no other path.
struct CropLayer: View {
    let viewer: PageViewer
    let editor: EditSession
    let item: Selectable
    /// Page pixels per point.
    let pixels: CGFloat
    /// The page's drawn size, in points.
    let size: CGSize
    /// The crop when the drag under the pointer started.
    @State private var dragStart: PictureCrop?
    /// The bar's width as laid out, in points, to keep it inside the page.
    @State private var barWidth: CGFloat = 0
    @FocusState private var focused: ResizeHandle?

    /// How much the cut part is dimmed: a grey over the image, never a colour (Manta tones).
    static let dim = 0.5
    /// The bar's height and its gap from the image, in points.
    static let barHeight: CGFloat = 30
    static let barGap: CGFloat = 8
    /// How far one arrow key moves a handle, in image pixels, and with Shift.
    static let step: CGFloat = 1
    static let shiftStep: CGFloat = 10

    var body: some View {
        if let crop = viewer.crop {
            let box = points(crop.box)
            let kept = points(crop.keptOnPage)
            ZStack(alignment: .topLeading) {
                // One handle wider than the page on each side, so a handle on the page's edge shows whole.
                Canvas { context, _ in
                    context.translateBy(x: SelectionLayer.handle, y: SelectionLayer.handle)
                    var cut = Path(box)
                    cut.addRect(kept)
                    context.fill(cut, with: .color(.black.opacity(Self.dim)), style: FillStyle(eoFill: true))
                    let accent = GraphicsContext.Shading.color(.accentColor)
                    context.stroke(Path(kept), with: accent, lineWidth: 1)
                    for handle in ResizeHandle.allCases {
                        let at = ResizeHandle.point(of: handle, in: kept)
                        let rect = CGRect(
                            x: at.x - SelectionLayer.handle / 2, y: at.y - SelectionLayer.handle / 2,
                            width: SelectionLayer.handle, height: SelectionLayer.handle)
                        let square = Path(rect)
                        context.fill(square, with: .color(.white))
                        context.stroke(square, with: accent, lineWidth: 1)
                        if focused == handle {
                            // The focus ring: accent on a white halo, so it stands out on any grey.
                            let ring = Path(rect.insetBy(dx: -Self.ringGap, dy: -Self.ringGap))
                            context.stroke(ring, with: .color(.white), lineWidth: Self.ringWidth + 2)
                            context.stroke(ring, with: accent, lineWidth: Self.ringWidth)
                        }
                    }
                }
                .frame(width: size.width + 2 * SelectionLayer.handle, height: size.height + 2 * SelectionLayer.handle)
                .offset(x: -SelectionLayer.handle, y: -SelectionLayer.handle)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
                ForEach(ResizeHandle.allCases, id: \.self) { handle in
                    handleTarget(handle, at: ResizeHandle.point(of: handle, in: kept), crop: crop)
                }
                let barPlace = CGPoint(x: min(max(box.minX, 0), max(size.width - barWidth, 0)), y: barTop(box))
                // The kept box, its handles and the bar scroll into view when crop mode opens (#651).
                // On a window shorter than both, the bar shows first.
                let barBox = CGRect(origin: barPlace, size: CGSize(width: barWidth, height: Self.barHeight))
                let shown = kept.insetBy(dx: -SelectionLayer.handle, dy: -SelectionLayer.handle).union(barBox)
                RevealInScroll.over(
                    shown, key: [crop.page, crop.id], first: barBox.offsetBy(dx: -shown.minX, dy: -shown.minY)
                ) { viewer.scrollTarget = $0 }
                bar(crop)
                    .offset(x: barPlace.x, y: barPlace.y)
            }
            .frame(width: size.width, height: size.height, alignment: .topLeading)
            .onAppear {
                // The first handle on the bar's side, which shows first on a short window (#651).
                focused = barTop(points(crop.box)) > points(crop.box).minY ? .bottomLeft : .topLeft
                AccessibilityNotification.Announcement(Copy.cropHint).post()
            }
            .modifier(HandleKeys(viewer: viewer, focused: focused))
        }
    }

    /// The focus ring's gap from a handle and its width, in points.
    static let ringGap: CGFloat = 3
    static let ringWidth: CGFloat = 2

    /// Below the image, or above it when the page has no room below.
    private func barTop(_ box: CGRect) -> CGFloat {
        box.maxY + Self.barGap + Self.barHeight <= size.height
            ? box.maxY + Self.barGap : max(box.minY - Self.barGap - Self.barHeight, 0)
    }

    private func bar(_ crop: PictureCrop) -> some View {
        HStack(spacing: 8) {
            Text(Copy.keepsPixels(width: Int(crop.kept.width), height: Int(crop.kept.height)))
                .monospacedDigit()
                .lineLimit(1)
                .accessibilityAddTraits(.updatesFrequently)
            Button(Copy.cancel) { viewer.crop = nil }
                .keyboardShortcut(.cancelAction)
            Button(Copy.crop) { apply(crop) }
                .keyboardShortcut(.defaultAction)
        }
        .controlSize(.small)
        .padding(.horizontal, 8)
        .frame(height: Self.barHeight)
        .fixedSize()
        .background(.bar, in: .rect(cornerRadius: 8))
        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(.separator))
        .onGeometryChange(for: CGFloat.self, of: \.size.width) { barWidth = $0 }
    }

    /// One handle: dragged with the pointer, or focused with Tab and moved with the arrow keys.
    private func handleTarget(_ handle: ResizeHandle, at point: CGPoint, crop: PictureCrop) -> some View {
        Color.clear
            .contentShape(.rect)
            .frame(width: 2 * SelectionLayer.handle, height: 2 * SelectionLayer.handle)
            .pointerStyle(.frameResize(position: handle.position))
            .focusable()
            .focused($focused, equals: handle)
            .focusEffectDisabled()
            .onKeyPress(keys: Set(ModeKeys.handleArrows)) { press in
                let step = press.modifiers.contains(.shift) ? Self.shiftStep : Self.step
                let (dx, dy): (CGFloat, CGFloat) =
                    switch press.key {
                    case .leftArrow: (-step, 0)
                    case .rightArrow: (step, 0)
                    case .upArrow: (0, -step)
                    default: (0, step)
                    }
                nudge(handle, dx: dx, dy: dy)
                return .handled
            }
            .gesture(
                DragGesture(minimumDistance: 1)
                    .onChanged { value in
                        let start = dragStart ?? crop
                        dragStart = start
                        let anchor = ResizeHandle.point(of: handle, in: start.keptOnPage)
                        var moved = start
                        moved.drag(
                            handle,
                            to: CGPoint(
                                x: anchor.x + value.translation.width * pixels,
                                y: anchor.y + value.translation.height * pixels))
                        viewer.crop = moved
                    }
                    .onEnded { _ in dragStart = nil }
            )
            .offset(x: point.x - SelectionLayer.handle, y: point.y - SelectionLayer.handle)
            .help(Copy.cropHint)
            .accessibilityLabel(Copy.cropHandle(handle))
            .accessibilityValue(placeValue(handle, crop: crop))
            .accessibilityHint(Copy.keepsPixels(width: Int(crop.kept.width), height: Int(crop.kept.height)))
            .accessibilityAdjustableAction { direction in
                // Increment moves the handle outward, growing the kept part; decrement inward.
                let sign: CGFloat = direction == .increment ? 1 : -1
                let dx: CGFloat = handle.movesLeft ? -sign : handle.movesRight ? sign : 0
                let dy: CGFloat = handle.movesTop ? -sign : handle.movesBottom ? sign : 0
                nudge(handle, dx: dx, dy: dy)
            }
    }

    /// Moves `handle` by `dx`, `dy` image pixels: the arrow keys and VoiceOver's adjust.
    private func nudge(_ handle: ResizeHandle, dx: CGFloat, dy: CGFloat) {
        guard var moved = viewer.crop else { return }
        moved.nudge(handle, dx: dx, dy: dy)
        viewer.crop = moved
    }

    /// Where `handle` is, in image pixels, for VoiceOver.
    private func placeValue(_ handle: ResizeHandle, crop: PictureCrop) -> String {
        let at = ResizeHandle.point(of: handle, in: crop.kept)
        return Copy.cropHandlePlace(x: Int(at.x), y: Int(at.y))
    }

    /// Crops the image to the kept part, drawn at once and sent in the background, then leaves
    /// crop mode; a refused crop keeps the mode and its box, with the refusal in the bar above. A
    /// crop that keeps the whole image only leaves crop mode.
    private func apply(_ crop: PictureCrop) {
        guard !crop.keepsAll else {
            viewer.crop = nil
            return
        }
        let (item, page, kept) = (item, crop.page, crop.kept)
        Task {
            if await editor.edit([item], page: page, .crop(kept)), viewer.crop == crop { viewer.crop = nil }
        }
    }

    private func points(_ rect: CGRect) -> CGRect {
        CGRect(x: rect.minX / pixels, y: rect.minY / pixels, width: rect.width / pixels, height: rect.height / pixels)
    }
}

/// Says that a size handle has the keys, so the pages leave them to it. On macOS 27 the pages' own focus
/// ends when a handle takes it; on macOS 26 it does not, and an arrow turned the page (#951).
struct HandleKeys: ViewModifier {
    let viewer: PageViewer
    let focused: ResizeHandle?

    func body(content: Content) -> some View {
        content
            .onChange(of: focused, initial: true) { _, focused in viewer.handleFocused = focused != nil }
            .onDisappear { viewer.handleFocused = false }
    }
}

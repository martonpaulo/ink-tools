import InkPagesKit
import SwiftUI

/// A picture placed on its page before it is sent (#511), as Preview and Freeform place an image:
/// drawn at its box in the page's scale, in the tablet's greys, with a frame and eight handles that
/// size it in place, its aspect always kept. Tab reaches each handle and the arrow keys move it, by
/// 10 page pixels with Shift. The bar names its width as a share of the page; Return or Insert sends
/// it at the box shown, Escape or Cancel drops it. Nothing fades in, so Reduce Motion needs no other
/// path.
struct PlacedPicture: View {
    let viewer: PageViewer
    /// Page pixels per point.
    let pixels: CGFloat
    /// The page's size in pixels.
    let pageSize: CGSize
    /// The page's drawn size, in points.
    let size: CGSize
    /// The draft when the drag under the pointer started, on a handle or on the picture.
    @State private var dragStart: PictureDraft?
    /// The bar's width as laid out, in points, to keep it inside the page.
    @State private var barWidth: CGFloat = 0
    @FocusState private var focused: ResizeHandle?

    /// How far one arrow key moves a handle, in page pixels, and with Shift.
    static let step: CGFloat = 1
    static let shiftStep: CGFloat = 10

    var body: some View {
        if let (draft, picture) = viewer.pictureDraft {
            let box = points(draft.box.rect)
            ZStack(alignment: .topLeading) {
                Image(decorative: picture.image, scale: 1)
                    .resizable()
                    .interpolation(.high)
                    .frame(width: box.width, height: box.height)
                    .contentShape(.rect)
                    // A drag on the picture moves it within the page, as Preview moves a placed image;
                    // a click on it keeps it placed, and a click outside sends it.
                    .gesture(
                        DragGesture(minimumDistance: 0)
                            .onChanged { value in
                                let start = dragStart ?? draft
                                dragStart = start
                                viewer.pictureDraft?.draft = start.moved(
                                    dx: value.translation.width * pixels, dy: value.translation.height * pixels,
                                    pageSize: pageSize)
                            }
                            .onEnded { _ in dragStart = nil }
                    )
                    .pointerStyle(.grabIdle)
                    .offset(x: box.minX, y: box.minY)
                    .help(Copy.placedPictureHint)
                    .accessibilityElement()
                    .accessibilityLabel(Copy.placedPicture)
                    .accessibilityValue(Copy.percentOfPage(draft.widthShare(pageSize: pageSize)))
                    .accessibilityHint(Copy.placedPictureKeys)
                    .accessibilityAdjustableAction { direction in
                        // One adjust changes the width by the narrowest share, a tenth of the page.
                        let sign: CGFloat = direction == .increment ? 1 : -1
                        nudge(.bottomRight, dx: sign * pageSize.width * PicturePlacement.narrowestShare, dy: 0)
                    }
                // One handle wider than the page on each side, so a handle on the page's edge shows whole.
                Canvas { context, _ in
                    context.translateBy(x: SelectionLayer.handle, y: SelectionLayer.handle)
                    let accent = GraphicsContext.Shading.color(.accentColor)
                    context.stroke(Path(box), with: accent, lineWidth: 1)
                    for handle in ResizeHandle.allCases {
                        let at = ResizeHandle.point(of: handle, in: box)
                        let rect = CGRect(
                            x: at.x - SelectionLayer.handle / 2, y: at.y - SelectionLayer.handle / 2,
                            width: SelectionLayer.handle, height: SelectionLayer.handle)
                        let square = Path(rect)
                        context.fill(square, with: .color(.white))
                        context.stroke(square, with: accent, lineWidth: 1)
                        if focused == handle {
                            // The focus ring: accent on a white halo, so it stands out on any grey.
                            let ring = Path(rect.insetBy(dx: -CropLayer.ringGap, dy: -CropLayer.ringGap))
                            context.stroke(ring, with: .color(.white), lineWidth: CropLayer.ringWidth + 2)
                            context.stroke(ring, with: accent, lineWidth: CropLayer.ringWidth)
                        }
                    }
                }
                .frame(width: size.width + 2 * SelectionLayer.handle, height: size.height + 2 * SelectionLayer.handle)
                .offset(x: -SelectionLayer.handle, y: -SelectionLayer.handle)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
                ForEach(ResizeHandle.allCases, id: \.self) { handle in
                    handleTarget(handle, at: ResizeHandle.point(of: handle, in: box), draft: draft)
                }
                let barPlace = CGPoint(x: min(max(box.minX, 0), max(size.width - barWidth, 0)), y: barTop(box))
                // The picture, its handles and the bar scroll into view when it is placed (#651).
                let barBox = CGRect(origin: barPlace, size: CGSize(width: barWidth, height: CropLayer.barHeight))
                let shown = box.insetBy(dx: -SelectionLayer.handle, dy: -SelectionLayer.handle).union(barBox)
                RevealInScroll.over(
                    shown, key: [draft.page], first: barBox.offsetBy(dx: -shown.minX, dy: -shown.minY)
                ) { viewer.scrollTarget = $0 }
                bar(draft)
                    .offset(x: barPlace.x, y: barPlace.y)
            }
            .frame(width: size.width, height: size.height, alignment: .topLeading)
            .onAppear {
                focused = .bottomRight
                AccessibilityNotification.Announcement(Copy.placedPictureKeys).post()
            }
            .modifier(HandleKeys(viewer: viewer, focused: focused))
        }
    }

    /// Below the picture, or above it when the page has no room below, as crop mode's bar sits.
    private func barTop(_ box: CGRect) -> CGFloat {
        box.maxY + CropLayer.barGap + CropLayer.barHeight <= size.height
            ? box.maxY + CropLayer.barGap : max(box.minY - CropLayer.barGap - CropLayer.barHeight, 0)
    }

    private func bar(_ draft: PictureDraft) -> some View {
        HStack(spacing: 8) {
            Text(Copy.percentOfPage(draft.widthShare(pageSize: pageSize)))
                .monospacedDigit()
                .lineLimit(1)
                .accessibilityLabel(Copy.pictureWidth)
                .accessibilityValue(Copy.percentOfPage(draft.widthShare(pageSize: pageSize)))
                .accessibilityAddTraits(.updatesFrequently)
            Button(Copy.cancel) { viewer.cancelPicture() }
                .keyboardShortcut(.cancelAction)
            Button(Copy.insert) { viewer.commitPicture() }
                .keyboardShortcut(.defaultAction)
                .help(Copy.insertPictureHelp)
        }
        .controlSize(.small)
        .padding(.horizontal, 8)
        .frame(height: CropLayer.barHeight)
        .fixedSize()
        .background(.bar, in: .rect(cornerRadius: 8))
        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(.separator))
        .onGeometryChange(for: CGFloat.self, of: \.size.width) { barWidth = $0 }
    }

    /// One handle: dragged with the pointer, or focused with Tab and moved with the arrow keys.
    private func handleTarget(_ handle: ResizeHandle, at point: CGPoint, draft: PictureDraft) -> some View {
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
                        let start = dragStart ?? draft
                        dragStart = start
                        let anchor = ResizeHandle.point(of: handle, in: start.box.rect)
                        viewer.pictureDraft?.draft = start.resized(
                            handle,
                            to: CGPoint(
                                x: anchor.x + value.translation.width * pixels,
                                y: anchor.y + value.translation.height * pixels),
                            pageSize: pageSize)
                    }
                    .onEnded { _ in dragStart = nil }
            )
            .offset(x: point.x - SelectionLayer.handle, y: point.y - SelectionLayer.handle)
            .help(Copy.placedPictureHint)
            .accessibilityLabel(Copy.pictureHandle(handle))
            .accessibilityValue(Copy.percentOfPage(draft.widthShare(pageSize: pageSize)))
            .accessibilityAdjustableAction { direction in
                // Increment moves the handle outward, growing the picture; decrement inward.
                let sign: CGFloat = direction == .increment ? 1 : -1
                let dx: CGFloat = handle.movesLeft ? -sign : handle.movesRight ? sign : 0
                let dy: CGFloat = handle.movesTop ? -sign : handle.movesBottom ? sign : 0
                nudge(handle, dx: dx * Self.shiftStep, dy: dy * Self.shiftStep)
            }
    }

    /// Moves `handle` by `dx`, `dy` page pixels: the arrow keys and VoiceOver's adjust.
    private func nudge(_ handle: ResizeHandle, dx: CGFloat, dy: CGFloat) {
        guard let draft = viewer.pictureDraft?.draft else { return }
        viewer.pictureDraft?.draft = draft.nudged(handle, dx: dx, dy: dy, pageSize: pageSize)
    }

    private func points(_ rect: CGRect) -> CGRect {
        CGRect(x: rect.minX / pixels, y: rect.minY / pixels, width: rect.width / pixels, height: rect.height / pixels)
    }
}

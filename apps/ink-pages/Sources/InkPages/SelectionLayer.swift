import AppKit
import InkPagesKit
import NoteFormat
import SwiftUI
import UniformTypeIdentifiers

/// The selection on one page (#324): a click, a drag of the rectangle or the lasso, Shift to add
/// or remove, and the selection drawn as each element's box and a dashed frame with handles
/// around them all. On a note from the tablet a drag on the selection moves it, drawn at once
/// from its lifted ink, as are the moves still on their way (#325), its handles resize it, Shift
/// keeping the proportion, and the knob above it rotates it, Shift by 15° (#326), and with Command
/// it takes the selection out to another app (#517); elsewhere a drag always takes it out (#323).
struct SelectionLayer: View {
    /// How far from a stroke a click still takes it, and a drag shorter than this is a click,
    /// in points.
    static let reach: CGFloat = 4
    /// The side of a handle, in points.
    static let handle: CGFloat = 7
    /// The dash of the frame around a selection and of a drag in progress, in points.
    static let dash: [CGFloat] = [4, 3]
    /// How far above the frame the rotation knob sits, in points.
    static let knob: CGFloat = 18
    /// The step of a rotation with Shift, as Preview's and Keynote's rotations snap.
    static let snap = CGFloat.pi / 12
    /// The layer's own coordinates, for the rotation knob's angle.
    static let space = "selection"

    let index: Int
    let pages: PageImages
    let viewer: PageViewer
    /// The page's size in pixels, from the page that holds the layer (#329).
    let pixelSize: CGSize
    /// The page's drawn size, in points.
    let size: CGSize
    /// The drag in progress, in points.
    @State private var path: [CGPoint] = []
    /// Shift, held during a drag of Insert › Shape, so the outline follows it at once (#350).
    @State private var shiftHeld = false
    /// Command, held when a drag on the selection starts, takes it out to another app (#517).
    @State private var commandHeld = false
    /// The selection's move under the pointer, and its ink lifted off the page.
    @State private var dragged: ElementMove?
    /// The resize or rotation under the pointer (#326).
    @State private var live: ElementTransform?
    @State private var lifted: LiftedInk?
    @Environment(NoteText.self) private var text: NoteText?
    @Environment(EditSession.self) private var editor: EditSession?
    @Environment(\.openDocument) private var openDocument

    /// Page pixels per point.
    private var pixels: CGFloat {
        size.width > 0 ? pixelSize.width / size.width : 1
    }

    var body: some View {
        let selected = viewer.selection.page == index ? viewer.selection.ids : []
        let items = (pages.selectable(index) ?? []).filter { selected.contains($0.id) }
        // The selection where the changes on their way put it (#326).
        let elements = editor?.chain(items, page: index).elements ?? items.map(MovedElement.init)
        let current = (live?.transformed ?? elements).map(\.selectable)
        let shift = offset()
        let editable = editor?.canEdit == true && !items.isEmpty
        // A text box only resizes: the tablet keeps it upright.
        let turnable = editable && SelectionChange.turns(items)
        // Crop mode draws the image's own frame and handles (#355).
        let cropping = viewer.crop?.page == index
        Canvas { context, _ in
            let accent = GraphicsContext.Shading.color(.accentColor)
            // The edits on their way, the selection's change under the pointer last (#325, #327,
            // #264); the page list's thumbnails draw the same (#476).
            PendingEdits.draw(
                changes: changes(items), deletions: editor?.deletions(on: index) ?? [],
                insertions: editor?.insertions(on: index) ?? [], pixels: pixels, in: &context)
            guard !cropping else { return }
            context.translateBy(x: shift.width, y: shift.height)
            // A picture or a text box shows its own frame; a stroke shows only in the frame around
            // the selection, so no box covers the ink.
            for item in current where item.isArea {
                context.stroke(Path(points(item.bounds)), with: accent, lineWidth: 1)
            }
            if let box = frame(current) {
                context.stroke(Path(box), with: accent, style: StrokeStyle(lineWidth: 1, dash: Self.dash))
                if turnable {
                    // The rotation knob, joined to the middle of the top edge, or of the bottom
                    // edge when the page has no room above (#326).
                    let knob = Self.knobPoint(of: box)
                    var stem = Path()
                    stem.move(to: CGPoint(x: box.midX, y: knob.y < box.minY ? box.minY : box.maxY))
                    stem.addLine(to: knob)
                    context.stroke(stem, with: accent, lineWidth: 1)
                    let circle = Path(
                        ellipseIn: CGRect(
                            x: knob.x - Self.handle / 2, y: knob.y - Self.handle / 2, width: Self.handle,
                            height: Self.handle))
                    context.fill(circle, with: .color(.white))
                    context.stroke(circle, with: accent, lineWidth: 1)
                }
                for corner in ResizeHandle.allCases.map({ ResizeHandle.point(of: $0, in: box) }) {
                    let square = Path(
                        CGRect(
                            x: corner.x - Self.handle / 2, y: corner.y - Self.handle / 2, width: Self.handle,
                            height: Self.handle))
                    context.fill(square, with: .color(.white))
                    context.stroke(square, with: accent, lineWidth: 1)
                }
            }
            context.translateBy(x: -shift.width, y: -shift.height)
            // The shape Insert › Shape draws, under the pointer (#350).
            if let shape = drawnShape {
                // As the tablet will draw it: black, at the shape's width.
                var mapped = context
                mapped.scaleBy(x: 1 / pixels, y: 1 / pixels)
                mapped.stroke(
                    Path(ShapeDrawing.path(shape)), with: .color(.black),
                    style: StrokeStyle(lineWidth: ShapeDrawing.lineWidth, lineCap: .round, lineJoin: .round))
            } else if path.count > 1 {
                var drag = Path()
                if viewer.tool == .lasso {
                    drag.addLines(path)
                } else if let start = path.first, let end = path.last {
                    drag.addRect(Self.rect(start, end))
                }
                context.stroke(drag, with: accent, style: StrokeStyle(lineWidth: 1, dash: Self.dash))
            }
        }
        .contentShape(.rect)
        .pointerStyle(shaping ? .rectSelection : viewer.textTool ? .horizontalText : nil)
        // Where Paste puts elements (#327).
        .onContinuousHover { phase in
            switch phase {
            case .active(let point):
                viewer.pointer = (index, CGPoint(x: point.x * pixels, y: point.y * pixels))
            case .ended:
                if viewer.pointer?.page == index { viewer.pointer = nil }
            }
        }
        .onModifierKeysChanged(mask: [.shift, .command]) { _, keys in
            shiftHeld = keys.contains(.shift)
            commandHeld = keys.contains(.command)
        }
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { value in
                    if path.isEmpty {
                        path = [value.startLocation]
                        viewer.takeKeys()
                    }
                    path.append(value.location)
                }
                .onEnded { value in
                    finish(value)
                    path = []
                }
        )
        // A drag that starts on the selection takes its ink and words out to another app (#323);
        // on a note that can be edited it moves the selection, and with Command it takes it out
        // (#517). Only the selected elements' own boxes, so a click or a new rectangle between
        // them still reaches the page.
        .overlay(alignment: .topLeading) {
            ForEach(current, id: \.id) { item in
                let box = points(item.bounds)
                let target = Color.clear
                    .contentShape(.rect)
                    .frame(width: max(box.width, Self.handle), height: max(box.height, Self.handle))
                    .offset(x: box.minX + shift.width, y: box.minY + shift.height)
                if cropping {
                    // Crop mode's handles take the pointer; the image stays in place.
                    target
                } else if let editor,
                    !Self.takesOut(canEdit: editor.canEdit, command: commandHeld, moving: dragged != nil)
                {
                    // A click with no drag moves nothing, but gives the pages the keys (#940).
                    target.gesture(move(items, elements, editor: editor))
                        .simultaneousGesture(TapGesture().onEnded { viewer.takeKeys() })
                        .pointerStyle(.grabIdle)
                } else if let text {
                    target.onDrag {
                        text.selectionProvider(of: pages.note, page: index, selected: items, editor: editor)
                    } preview: {
                        SelectionDragImage(note: pages.note, page: index, items: items, pixels: pixels)
                    }
                    // With Command on a note that can be edited, the pointer says the drag copies.
                    .pointerStyle(editor?.canEdit == true ? Self.copyPointer : nil)
                }
            }
            if let editor, editable, !cropping, let box = frame(current) {
                handles(box, items: items, elements: elements, editor: editor, turnable: turnable)
            }
        }
        .coordinateSpace(.named(Self.space))
        // A picture or a PDF dropped on a page of a note from the tablet is placed where it was
        // dropped (#264); a note dropped here opens in its own window, as on the window.
        .dropDestination(for: URL.self) { urls, location in drop(urls, at: location) }
        .accessibilityElement()
        .accessibilityLabel(Copy.selectedCount(items.count))
        .accessibilityHidden(items.isEmpty)
        .accessibilityActions {
            if let editor, editable {
                ForEach(SelectionChange.allCases.filter { !$0.turns || turnable }, id: \.self) { change in
                    Button(change.title) { change.apply(to: items, page: index, editor: editor) }
                }
                if let draft = editor.textDraft(items, page: index) {
                    Button(Copy.editTextBox) { viewer.textDraft = draft }
                }
                if items.allSatisfy(\.isPicture), !cropping, !editor.pictureWaiting(on: index) {
                    // Crop, Trim Margins and Invert of the selected image (#355).
                    if items.count == 1, let crop = editor.cropStart(items[0], page: index) {
                        Button(Copy.cropImage) { viewer.crop = crop }
                        Button(Copy.name(of: .trimMargins)) {
                            Task { await editor.edit(items, page: index, .trimMargins) }
                        }
                        Button(Copy.replaceImageItem) {
                            InsertActions.chooseReplacement(for: items[0], editor: editor, page: index)
                        }
                    }
                    Button(Copy.name(of: .invert)) { Task { await editor.edit(items, page: index, .invert) } }
                    // Remove Background and Straighten, each through its preview (#357).
                    if items.count == 1 {
                        Button(Copy.previewItem(.subject)) {
                            Task { await editor.previewImageChange(items, page: index, finding: .subject) }
                        }
                        Button(Copy.previewItem(.page)) {
                            Task { await editor.previewImageChange(items, page: index, finding: .page) }
                        }
                    }
                }
            }
        }
        // Outside the selection's one element, so each crop handle is its own (#355).
        .overlay(alignment: .topLeading) {
            if let editor, let crop = viewer.crop, crop.page == index,
                let item = items.first(where: { $0.id == crop.id })
            {
                CropLayer(viewer: viewer, editor: editor, item: item, pixels: pixels, size: size)
            }
        }
        // The picture placed on this page, to size in place before it is sent (#511).
        .overlay(alignment: .topLeading) {
            if viewer.pictureDraft?.draft.page == index {
                PlacedPicture(viewer: viewer, pixels: pixels, pageSize: pixelSize, size: size)
            }
        }
        // The text box being typed on this page, over everything else (#509).
        .overlay(alignment: .topLeading) {
            if viewer.textDraft?.page == index {
                InlineTextBox(viewer: viewer, pixels: pixels, pageSize: pixelSize)
            }
        }
    }

    /// The selection's changes on their way, and the one under the pointer in place of its own.
    private func changes(_ items: [Selectable]) -> [LiftedChange] {
        var changes = editor?.liftedChanges(on: index) ?? []
        let records = Set(items.map(\.record))
        let pointer: PageMatrix? =
            live?.matrix
            ?? dragged.map { PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: Double($0.dx), ty: Double($0.dy)) }
        guard let pointer, !items.isEmpty else { return changes }
        let earlier = changes.first { $0.records == records }
        changes.removeAll { $0.records == records }
        if let ink = earlier?.lifted ?? lifted {
            changes.append(
                LiftedChange(records: records, lifted: ink, matrix: (earlier?.matrix ?? .identity).then(pointer)))
        }
        return changes
    }

    /// The eight resize handles and the rotation knob of the frame `box`, on screen (#326).
    /// VoiceOver reaches them as the selection's actions: Make Larger and Smaller, Rotate, Flip.
    private func handles(
        _ box: CGRect, items: [Selectable], elements: [MovedElement], editor: EditSession, turnable: Bool
    ) -> some View {
        Group {
            ForEach(ResizeHandle.allCases, id: \.self) { handle in
                let at = ResizeHandle.point(of: handle, in: box)
                Color.clear
                    .contentShape(.rect)
                    .frame(width: 2 * Self.handle, height: 2 * Self.handle)
                    .offset(x: at.x - Self.handle, y: at.y - Self.handle)
                    .pointerStyle(.frameResize(position: handle.position))
                    .gesture(resize(handle, items: items, elements: elements, editor: editor))
            }
            if turnable {
                let knob = Self.knobPoint(of: box)
                Color.clear
                    .contentShape(.rect)
                    .frame(width: 2 * Self.handle, height: 2 * Self.handle)
                    .offset(x: knob.x - Self.handle, y: knob.y - Self.handle)
                    .pointerStyle(.grabIdle)
                    .gesture(rotate(items: items, elements: elements, editor: editor))
            }
        }
        .accessibilityHidden(true)
    }

    /// A drag on a handle: the frame follows the pointer, the opposite side staying, Shift keeping
    /// the proportion; the release hands the resize to the editor.
    private func resize(
        _ handle: ResizeHandle, items: [Selectable], elements: [MovedElement], editor: EditSession
    ) -> some Gesture {
        DragGesture(minimumDistance: 1)
            .onChanged { value in
                let frame = ElementTransform(page: index, elements: elements, matrix: .identity).frame
                let anchor = ResizeHandle.point(of: handle, in: frame)
                let to = CGPoint(
                    x: anchor.x + value.translation.width * pixels, y: anchor.y + value.translation.height * pixels)
                let rect = ElementTransform.resized(
                    frame, handle: handle, to: to, keepRatio: NSEvent.modifierFlags.contains(.shift))
                live = ElementTransform.resize(page: index, elements: elements, to: rect)
                liftOnce(items)
            }
            .onEnded { _ in endLive(items, editor: editor) }
    }

    /// A drag on the knob: the selection turns about its centre with the pointer, by 15° with Shift.
    private func rotate(items: [Selectable], elements: [MovedElement], editor: EditSession) -> some Gesture {
        DragGesture(minimumDistance: 1, coordinateSpace: .named(Self.space))
            .onChanged { value in
                let frame = ElementTransform(page: index, elements: elements, matrix: .identity).frame
                let centre = CGPoint(x: frame.midX / pixels, y: frame.midY / pixels)
                var angle =
                    atan2(value.location.y - centre.y, value.location.x - centre.x)
                    - atan2(value.startLocation.y - centre.y, value.startLocation.x - centre.x)
                if NSEvent.modifierFlags.contains(.shift) { angle = (angle / Self.snap).rounded() * Self.snap }
                live = ElementTransform.rotation(page: index, elements: elements, radians: Double(angle))
                liftOnce(items)
            }
            .onEnded { _ in endLive(items, editor: editor) }
    }

    /// Lifts the selection's ink once, for drawing a change under the pointer, and takes the keys.
    private func liftOnce(_ items: [Selectable]) {
        guard lifted == nil else { return }
        viewer.takeKeys()
        let note = pages.note
        Task { lifted = await LiftedInk.make(note, page: index, items: items) }
    }

    /// The release of a handle or the knob: the change goes to the editor, drawn at once.
    private func endLive(_ items: [Selectable], editor: EditSession) {
        if let change = live, !change.isEmpty {
            Task { await editor.transform(items, page: index) { _ in change } }
        }
        live = nil
        lifted = nil
    }

    /// Opens dropped notes, and places a dropped picture where it was dropped on a note from the
    /// tablet, to size in place (#511).
    private func drop(_ urls: [URL], at location: CGPoint) -> Bool {
        let notes = urls.filter { TabletListing.isNote($0.lastPathComponent) }
        for url in notes {
            Task { try? await openDocument(at: url) }
        }
        guard let dropped = urls.first(where: { !TabletListing.isNote($0.lastPathComponent) }) else {
            return !notes.isEmpty
        }
        guard let editor else {
            viewer.readOnlyNotice = true
            return !notes.isEmpty
        }
        guard editor.canEdit else { return !notes.isEmpty }
        guard let picture = urls.first(where: PictureImport.reads) else {
            // A file of another kind: the bar names it and the kinds an image may have (#896).
            editor.refusal = Copy.imageFailed(.unreadable(dropped.lastPathComponent))
            return !notes.isEmpty
        }
        InsertActions.request(editor: editor, viewer: viewer, page: index, centre: page(location)) {
            try PictureImport.image(at: picture)
        }
        return true
    }

    /// A drag on the selection: it lifts the selection's ink, follows the pointer within the page,
    /// and on release hands the move to the editor (#325).
    private func move(_ items: [Selectable], _ elements: [MovedElement], editor: EditSession) -> some Gesture {
        DragGesture(minimumDistance: 1)
            .onChanged { value in
                let size = pixelSize
                dragged = ElementMove(
                    page: index, elements: elements, dx: Int(value.translation.width * pixels),
                    dy: Int(value.translation.height * pixels)
                )
                .clamped(width: Int(size.width), height: Int(size.height))
                liftOnce(items)
            }
            .onEnded { _ in
                // The ink was lifted at the copy's place: it is the move's own only with no
                // change of the selection on its way.
                let earlier = editor.liftedChanges(on: index).contains { $0.records == Set(items.map(\.record)) }
                if let dragged, !dragged.isEmpty { editor.moveElements(dragged, lifted: earlier ? nil : lifted) }
                dragged = nil
                lifted = nil
            }
    }

    /// How far the selection's frame is drawn from where the changes on their way put it, in
    /// points: the drag under the pointer.
    private func offset() -> CGSize {
        CGSize(width: CGFloat(dragged?.dx ?? 0) / pixels, height: CGFloat(dragged?.dy ?? 0) / pixels)
    }

    /// The frame around the selected `items` on screen, its handles on its edge, or `nil`; kept
    /// inside the page by half a handle, so a selection at its edge shows every handle.
    private func frame(_ items: [Selectable]) -> CGRect? {
        let page = CGRect(origin: .zero, size: size).insetBy(dx: Self.handle / 2, dy: Self.handle / 2)
        return items.map(\.bounds).reduce(nil) { ($0 ?? $1).union($1) }
            .map { points($0).insetBy(dx: -Self.handle, dy: -Self.handle) }
            .map { box in
                let kept = box.intersection(page)
                return kept.isNull ? box : kept
            }
    }

    /// Ends a click or a drag: the elements it found replace the selection, or with Shift add to
    /// it. A drag that starts on a selected element never gets here: it takes the selection out
    /// to another app (#323). A click on a page whose elements are still being read applies once they are.
    private func finish(_ value: DragGesture.Value) {
        // A click outside the placed picture sends it and does nothing else (#511).
        if viewer.pictureDraft != nil {
            viewer.commitPicture()
            return
        }
        if let kind = viewer.shapeTool, let editor, editor.canEdit {
            insert(kind, value, editor: editor)
            return
        }
        let moved = hypot(value.translation.width, value.translation.height) >= Self.reach
        if typesText(value, moved: moved) { return }
        let adding = NSEvent.modifierFlags.contains(.shift)
        // A double-click on a text box, selected or not, opens it in place (#264, #509).
        let opens = (NSApp.currentEvent?.clickCount ?? 0) >= 2 && !adding
        let selected = viewer.selection.page == index ? viewer.selection.ids : []
        let shown = (pages.selectable(index) ?? []).filter { selected.contains($0.id) }
        let placed = editor?.chain(shown, page: index).elements.map(\.selectable) ?? shown
        if moved, let box = frame(placed),
            box.insetBy(dx: -Self.handle, dy: -Self.handle - Self.knob).contains(value.startLocation)
        {
            return
        }
        let start = page(value.startLocation)
        let end = page(value.location)
        let lasso = path.map(page)
        let tool = viewer.tool
        let tolerance = Self.reach * pixels
        let apply = { (items: [Selectable]) in
            if !moved {
                viewer.selection.click(HitTest.click(end, in: items, tolerance: tolerance), page: index, adding: adding)
                if opens, let editor,
                    let draft = editor.textDraft(items.filter { viewer.selection.ids.contains($0.id) }, page: index)
                {
                    viewer.textDraft = draft
                } else if opens, editor == nil,
                    items.contains(where: { viewer.selection.ids.contains($0.id) && $0.isArea && !$0.isPicture })
                {
                    // A text box of a read-only note does not open: the bar says why (#896).
                    viewer.readOnlyNotice = true
                }
            } else if tool == .lasso {
                viewer.selection.take(HitTest.lasso(lasso, in: items), page: index, adding: adding)
            } else {
                viewer.selection.take(HitTest.rectangle(Self.rect(start, end), in: items), page: index, adding: adding)
            }
        }
        if let items = pages.selectable(index) {
            apply(items)
        } else {
            Task {
                await pages.loadElements(index)
                if let items = pages.selectable(index) { apply(items) }
            }
        }
    }

    /// The Text tool's click or drag (#509): a click outside the open text box sends it; with the
    /// tool on, a click on a text box opens it, a click elsewhere opens a new box there and a drag
    /// sets its width. Returns whether the Text tool took it.
    private func typesText(_ value: DragGesture.Value, moved: Bool) -> Bool {
        guard viewer.textDraft != nil || viewer.textTool else { return false }
        let point = page(value.startLocation)
        if viewer.textDraft == nil, let editor, !moved, let items = pages.selectable(index),
            let hit = HitTest.click(point, in: items, tolerance: Self.reach * pixels),
            let draft = editor.textDraft(items.filter { $0.id == hit }, page: index)
        {
            viewer.textDraft = draft
            return true
        }
        return viewer.textClick(
            page: index, at: point, dragTo: moved ? page(value.location) : nil, pageSize: pixelSize)
    }

    /// Whether a drag here draws Insert › Shape's waiting shape (#350).
    private var shaping: Bool {
        viewer.shapeTool != nil && editor?.canEdit == true
    }

    /// The waiting shape the drag in progress draws, in page pixels.
    private var drawnShape: GeometryShape? {
        guard shaping, let kind = viewer.shapeTool, let start = path.first, let end = path.last, path.count > 1
        else { return nil }
        return ShapeDrawing.shape(
            kind, from: page(start), to: page(end), constrained: shiftHeld, page: pixelSize)
    }

    /// Ends a drag of Insert › Shape (#350): the shape it drew, or at a click the shape's default
    /// size around it, inserted, and the selection tool back.
    private func insert(_ kind: ShapeKind, _ value: DragGesture.Value, editor: EditSession) {
        let moved = hypot(value.translation.width, value.translation.height) >= Self.reach
        let shape =
            moved
            ? ShapeDrawing.shape(
                kind, from: page(value.startLocation), to: page(value.location),
                constrained: NSEvent.modifierFlags.contains(.shift), page: pixelSize)
            : ShapeDrawing.shape(kind, centredOn: page(value.location), page: pixelSize)
        editor.insertShape(page: index, shape: shape)
        viewer.shapeTool = nil
    }

    /// A point on screen in the page's pixels.
    private func page(_ point: CGPoint) -> CGPoint {
        CGPoint(x: point.x * pixels, y: point.y * pixels)
    }

    /// A box in the page's pixels on screen.
    private func points(_ rect: CGRect) -> CGRect {
        CGRect(x: rect.minX / pixels, y: rect.minY / pixels, width: rect.width / pixels, height: rect.height / pixels)
    }

    static func rect(_ start: CGPoint, _ end: CGPoint) -> CGRect {
        CGRect(
            x: min(start.x, end.x), y: min(start.y, end.y), width: abs(end.x - start.x), height: abs(end.y - start.y))
    }

    /// Where the rotation knob sits: above `box`, or below it when the page has no room above.
    static func knobPoint(of box: CGRect) -> CGPoint {
        box.minY - knob >= handle
            ? CGPoint(x: box.midX, y: box.minY - knob) : CGPoint(x: box.midX, y: box.maxY + knob)
    }

    /// Whether a drag on the selection takes it out to another app, rather than moving it on the
    /// page: always on a note that cannot be edited, else only with Command as it starts; Command
    /// pressed during a move never ends the move (#517).
    static func takesOut(canEdit: Bool, command: Bool, moving: Bool) -> Bool { !canEdit || (command && !moving) }

    /// The system's drag-copy pointer, its arrow's tip on the point (#517).
    static let copyPointer = PointerStyle.image(Image(nsImage: NSCursor.dragCopy.image), hotSpot: .topLeading)
}

/// The picture a drag out of the page carries under the pointer (#517): the selection's ink at
/// its size on screen, as Edit › Copy gives it. A view of its own, so the page is drawn only when
/// a drag starts.
private struct SelectionDragImage: View {
    let note: NoteFile
    let page: Int
    let items: [Selectable]
    /// Page pixels per point.
    let pixels: CGFloat

    var body: some View {
        if let image = try? PageExport.selectionImage(of: note, page: page, items: items) {
            // On white, as on the page: black ink on transparent would vanish over a dark window.
            Image(decorative: image, scale: pixels).background(.white)
        }
    }
}

/// Rotate Left and Right and Flip Horizontal and Vertical of a selection, from the Tools menu and
/// VoiceOver's actions, as Preview's Tools menu names them (#326).
enum SelectionChange: CaseIterable {
    case rotateLeft, rotateRight, flipHorizontal, flipVertical, makeLarger, makeSmaller

    /// The changes Tools holds; Make Larger and Smaller are VoiceOver's way to resize.
    static let menu: [SelectionChange] = [.rotateLeft, .rotateRight, .flipHorizontal, .flipVertical]

    /// The share Make Larger grows the selection by, and Make Smaller undoes.
    static let step: Double = 5 / 4

    /// Whether the change turns or mirrors the selection, which a text box refuses.
    var turns: Bool { self != .makeLarger && self != .makeSmaller }

    /// Whether `items` can be turned: they hold no text box.
    static func turns(_ items: [Selectable]) -> Bool {
        !items.contains { $0.isArea && !$0.isPicture }
    }

    var title: String { Copy.name(of: self) }

    /// Preview's shortcuts for its rotations; the flips have none there.
    var shortcut: KeyboardShortcut? {
        switch self {
        case .rotateLeft: MenuKey.rotateLeft.shortcut
        case .rotateRight: MenuKey.rotateRight.shortcut
        case .flipHorizontal, .flipVertical, .makeLarger, .makeSmaller: nil
        }
    }

    func transform(page: Int, elements: [MovedElement]) -> ElementTransform {
        switch self {
        case .rotateLeft: .quarterTurn(page: page, elements: elements, clockwise: false)
        case .rotateRight: .quarterTurn(page: page, elements: elements, clockwise: true)
        case .flipHorizontal: .flip(page: page, elements: elements, horizontal: true)
        case .flipVertical: .flip(page: page, elements: elements, horizontal: false)
        case .makeLarger, .makeSmaller:
            .resize(
                page: page, elements: elements,
                to: Self.scaled(elements, by: self == .makeLarger ? Self.step : 1 / Self.step))
        }
    }

    /// The selection's frame grown by `share` about its centre.
    static func scaled(_ elements: [MovedElement], by share: Double) -> CGRect {
        let frame = ElementTransform(page: 0, elements: elements, matrix: .identity).frame
        let width = frame.width * share
        let height = frame.height * share
        return CGRect(x: frame.midX - width / 2, y: frame.midY - height / 2, width: width, height: height)
    }

    /// Changes the selected `items` of `page`, drawn at once and sent in the background.
    @MainActor
    func apply(to items: [Selectable], page: Int, editor: EditSession) {
        Task { await editor.transform(items, page: page) { transform(page: page, elements: $0) } }
    }
}

extension ResizeHandle {
    /// The pointer a handle shows, as a window's edges and corners show it.
    var position: FrameResizePosition {
        switch self {
        case .topLeft: .topLeading
        case .top: .top
        case .topRight: .topTrailing
        case .right: .trailing
        case .bottomRight: .bottomTrailing
        case .bottom: .bottom
        case .bottomLeft: .bottomLeading
        case .left: .leading
        }
    }
}

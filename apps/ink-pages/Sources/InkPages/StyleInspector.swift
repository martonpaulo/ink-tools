import InkPagesKit
import NoteFormat
import SwiftUI

/// The Style panel's lists, from the registry (`pen.pen-tones-and-sizes`, `notefile.stroke-styles`,
/// #510), never a literal list in the app: the same pen item the Pen tool reads (#514).
nonisolated enum StyleLists {
    static let tones = Registry.PenPenTonesAndSizes.tones.compactMap(PenTone.init(rawValue:))
    static let widths = Registry.PenPenTonesAndSizes.widths
    static let patterns = Registry.NotefileStrokeStyles.patterns.compactMap(LinePattern.init(rawValue:))
    static let densities = Registry.NotefileStrokeStyles.hatchDensities
    static let defaultDensity = Registry.NotefileStrokeStyles.defaultHatchDensity
    /// A thickness counts this many units in a page pixel, as a stroke record stores it.
    static let unitsPerPixel = Registry.NotefileWriterByteEdit.widthUnitsPerPixel

    /// A line pattern's dash and gap lengths, in multiples of the line's width; none for another kind.
    static func lengths(of kind: Restyle.Kind) -> [Int] {
        guard case .line(let pattern) = kind else { return [] }
        return switch pattern {
        case .solid: []
        case .dashed: Registry.NotefileStrokeStyles.dashed
        case .longDashes: Registry.NotefileStrokeStyles.longDashes
        case .dotted: Registry.NotefileStrokeStyles.dotted
        case .dashDot: Registry.NotefileStrokeStyles.dashDot
        }
    }
}

/// The fill Add Fill adds; a fill is taken away by Undo, as the tablet keeps it as plain strokes.
enum FillKind: CaseIterable {
    case solid, hatch
}

/// The Style inspector beside the pages (#510), as Keynote's Format › Style groups Fill and
/// Border: one line on the selection, then Stroke (Colour, Width, Line) and Fill (None, Solid,
/// Hatch). Colour and Width show the value the selected strokes share, or «Mixed»; each change
/// is one edit, drawn at once and sent in the background. Text boxes and pictures stay as they are.
struct StyleInspector: View {
    /// The column's widths in points: Keynote's Format inspector is about 260 points wide.
    static let minWidth: CGFloat = idealWidth * 0.9
    static let idealWidth: CGFloat = 260
    static let maxWidth: CGFloat = idealWidth * 1.5

    @Bindable var viewer: PageViewer
    let pages: PageImages
    let editor: EditSession?
    let place: NotePlace

    @State private var fillKind: FillKind = .solid
    @State private var fillTone: PenTone = .grey
    @State private var direction: HatchDirection = .forward
    @State private var density = StyleLists.defaultDensity
    /// The colour or width change waiting for the warning's answer, once per window's note.
    @State private var waiting: Restyle.Kind?
    @State private var warned = false

    var body: some View {
        let selected = selection
        let summary = StyleSummary(strokes: selected.strokes, skipped: selected.skipped)
        let enabled = editor?.canEdit == true && summary.canRestyle
        Form {
            Section(Copy.styleSelection) {
                Text(Copy.styleSummary(strokes: summary.strokes, skipped: summary.skipped))
                    .foregroundStyle(.secondary)
                if let why = editor.whyOff(at: place) {
                    Text(why).font(.callout).foregroundStyle(.secondary)
                } else if !summary.canRestyle {
                    Text(Copy.styleNothing).font(.callout).foregroundStyle(.secondary)
                }
            }
            Section(Copy.styleStroke) {
                colourPicker(summary.colour)
                widthPicker(summary.width)
                linePicker
            }
            .disabled(!enabled)
            Section(Copy.styleFill) {
                fillControls
                if enabled, !summary.canFill {
                    Text(Copy.styleNoClosed).font(.callout).foregroundStyle(.secondary)
                }
            }
            .disabled(!enabled || !summary.canFill)
        }
        .formStyle(.grouped)
        .alert(Copy.styleWarnTitle, isPresented: Binding(get: { waiting != nil }, set: { if !$0 { waiting = nil } })) {
            Button(waiting.map(Copy.styleWarnConfirm) ?? "") {
                warned = true
                if let kind = waiting { apply(kind) }
                waiting = nil
            }
            Button(Copy.cancel, role: .cancel) { waiting = nil }
        } message: {
            Text(Copy.styleWarnMessage)
        }
    }

    /// The selected strokes of the page in front, and how many text boxes and pictures it holds.
    private var selection: (strokes: [StyledStroke], skipped: Int) {
        guard let editor, let page = viewer.selection.page,
            let items = pages.selectable(page)?.filter({ viewer.selection.ids.contains($0.id) })
        else { return ([], 0) }
        return editor.styledStrokes(records: Set(items.map(\.record)), page: page)
    }

    private func colourPicker(_ shared: Shared<PenTone>) -> some View {
        Picker(
            Copy.styleColour,
            selection: Binding<PenTone?>(
                get: { if case .one(let tone) = shared { tone } else { nil } },
                set: { if let tone = $0 { ask(.colour(tone)) } })
        ) {
            Text(shared == .mixed ? Copy.styleMixed : Copy.styleNoValue).tag(PenTone?.none)
            ForEach(StyleLists.tones, id: \.self) { Text(Copy.tone($0)).tag(PenTone?.some($0)) }
        }
    }

    private func widthPicker(_ shared: Shared<Int>) -> some View {
        Picker(
            Copy.styleWidth,
            selection: Binding<Int?>(
                get: { if case .one(let width) = shared, StyleLists.widths.contains(width) { width } else { nil } },
                set: { if let width = $0 { ask(.width(width)) } })
        ) {
            if case .one(let width) = shared, !StyleLists.widths.contains(width) {
                Text(Copy.styleWidthValue(width, unitsPerPixel: StyleLists.unitsPerPixel)).tag(Int?.none)
            } else {
                Text(shared == .mixed ? Copy.styleMixed : Copy.styleNoValue).tag(Int?.none)
            }
            ForEach(StyleLists.widths, id: \.self) {
                Text(Copy.styleWidthValue($0, unitsPerPixel: StyleLists.unitsPerPixel)).tag(Int?.some($0))
            }
        }
    }

    /// The tablet keeps no pattern, so Line is an action that cuts the strokes into a pattern's
    /// pieces, not a value; Undo makes them one solid stroke again, as its help says.
    /// shortcut: a pattern is not read back; that waits for a stroke group the tablet keeps, if a
    /// device round finds one.
    private var linePicker: some View {
        LabeledContent(Copy.styleLine) {
            Menu(Copy.styleApplyLine) {
                // Solid is what a stroke already is.
                ForEach(StyleLists.patterns.filter { $0 != .solid }, id: \.self) { pattern in
                    Button(Copy.linePattern(pattern)) { apply(.line(pattern)) }
                }
            }
            .fixedSize()
        }
        .help(Copy.styleLineHelp)
    }

    @ViewBuilder private var fillControls: some View {
        Picker(Copy.styleFillKind, selection: $fillKind) {
            ForEach(FillKind.allCases, id: \.self) { Text(Copy.fillKind($0)).tag($0) }
        }
        Picker(Copy.styleFillColour, selection: $fillTone) {
            ForEach(StyleLists.tones, id: \.self) { Text(Copy.tone($0)).tag($0) }
        }
        if fillKind == .hatch {
            Picker(Copy.styleDirection, selection: $direction) {
                ForEach(HatchDirection.allCases, id: \.self) { Text(Copy.hatchDirection($0)).tag($0) }
            }
            Picker(Copy.styleDensity, selection: $density) {
                ForEach(StyleLists.densities, id: \.self) { Text(Copy.styleDensityValue($0)).tag($0) }
            }
            .help(Copy.styleDensityHelp)
        }
        Button(Copy.styleAddFill) {
            switch fillKind {
            case .solid: apply(.fill(.solid(fillTone)))
            case .hatch: apply(.fill(.hatch(direction, fillTone, density: density)))
            }
        }
    }

    /// A colour or a width is set in place on the tablet, which clears its undo history: the first
    /// such change of the note asks first (declared-dependency rule, #245).
    private func ask(_ kind: Restyle.Kind) {
        if warned { apply(kind) } else { waiting = kind }
    }

    private func apply(_ kind: Restyle.Kind) {
        guard let editor, let page = viewer.selection.page else { return }
        // False when nothing changes: every stroke already has the value, or no line fits the shape.
        editor.restyle(selection.strokes, page: page, kind)
    }
}

extension EnvironmentValues {
    /// The width the Style inspector's column opens at: `StyleInspector.idealWidth`, or the widest a
    /// drag reaches in a test that draws it there, as no public call sets the column's width (#656).
    @Entry var styleInspectorWidth = StyleInspector.idealWidth
}

extension View {
    /// The Style inspector beside the pages while `viewer.styleShown` (#510).
    func styleInspector(viewer: PageViewer, pages: PageImages, editor: EditSession?, place: NotePlace) -> some View {
        modifier(StyleInspectorColumn(viewer: viewer, pages: pages, editor: editor, place: place))
    }
}

/// The inspector's column, at the width `styleInspectorWidth` opens it at (#510, #656).
private struct StyleInspectorColumn: ViewModifier {
    let viewer: PageViewer
    let pages: PageImages
    let editor: EditSession?
    let place: NotePlace
    @Environment(\.styleInspectorWidth) private var width

    func body(content: Content) -> some View {
        content.inspector(isPresented: Binding(get: { viewer.styleShown }, set: { viewer.styleShown = $0 })) {
            StyleInspector(viewer: viewer, pages: pages, editor: editor, place: place)
                .inspectorColumnWidth(min: StyleInspector.minWidth, ideal: width, max: StyleInspector.maxWidth)
        }
    }
}

extension EditSession {
    /// Sets a colour, a width, a line pattern or a fill on the selected strokes of `page` (#510):
    /// drawn at once as the template where the old strokes were and the new ones over it, sent in
    /// the background; Undo puts the page back from the backup kept before the send. False when it
    /// changes nothing.
    @discardableResult
    func restyle(_ strokes: [StyledStroke], page: Int, _ kind: Restyle.Kind) -> Bool {
        guard canEdit, !pictureOnItsWay(page),
            let restyle = Restyle(
                page: page, strokes: strokes, kind: kind, lengths: StyleLists.lengths(of: kind),
                unitsPerPixel: Double(StyleLists.unitsPerPixel))
        else { return false }
        guard fitsOneRequest(.restyleElements(restyle)) else {
            refusal = Copy.tooLargeToSend
            return false
        }
        return insert(.restyleElements(restyle), image: ClipDrawing.image(of: restyle.drawn))
    }

    /// The selected strokes of `page` as the Style panel reads them, from the Mac's copy, and the
    /// count of text boxes and pictures it leaves as they are (#510).
    /// shortcut: the Mac's copy, not where a move on its way puts the strokes, as `clipping` reads
    /// them; follow `ElementChain` if a restyle right after a move is seen drawn at the old place.
    func styledStrokes(records: Set<Int>, page: Int) -> (strokes: [StyledStroke], skipped: Int) {
        let elements = ((try? base.elements(page: page)) ?? []).filter { records.contains($0.record) }
        let strokes: [StyledStroke] = elements.compactMap { element in
            guard case .stroke(let penColor, let thickness) = element.content else { return nil }
            let moved = MovedElement(
                record: element.record, box: EditRect(element.bounds), points: element.points, isArea: false)
            // A colour or a width on its way shows as the value the strokes will have.
            var colour = penColor
            var width = thickness
            for waiting in drawnEdits {
                guard case .restyleElements(let restyle) = waiting.edit, restyle.page == page,
                    restyle.elements.contains(where: { $0.record == element.record })
                else { continue }
                if case .colour(let tone) = restyle.kind { colour = tone.rawValue }
                if case .width(let value) = restyle.kind { width = value }
            }
            return StyledStroke(element: moved, penColor: colour, thickness: width)
        }
        return (strokes, elements.count - strokes.count)
    }
}

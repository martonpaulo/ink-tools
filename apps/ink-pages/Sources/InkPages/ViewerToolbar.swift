import InkPagesKit
import SwiftUI

/// The toolbar of a notebook window, in Preview's order (#460): the sidebar, the layout, the zoom,
/// the Markup tools and the find field last. View › Customize Toolbar changes it, and the window keeps the
/// owner's set. Share stands before the find field, as in Preview (#467); Get Info (#468) is in
/// Customize Toolbar only, so both fit the default width (#698); rotate (#341) joins them when it
/// exists, never as a placeholder.
struct ViewerToolbar: CustomizableToolbarContent {
    /// The toolbar's identifier, under which the window keeps a customized set.
    static let id = "notebook"
    /// A magnification as the zoom pop-up shows it: a whole percentage.
    static let percent = FloatingPointFormatStyle<Double>.Percent.percent.precision(.fractionLength(0))

    @Bindable var viewer: PageViewer
    @Binding var columns: NavigationSplitViewVisibility
    let editor: EditSession?
    let place: NotePlace
    let text: NoteText?
    let page: Int?
    /// What Share offers: nil while the window has no note file.
    let share: NoteShare?
    /// What Get Info shows (#468).
    let info: NoteInfo
    /// Gives the keyboard focus back to the pages when Escape ends a find.
    let findClosed: () -> Void

    var body: some CustomizableToolbarContent {
        ToolbarItem(id: "toggleSidebar", placement: .navigation) {
            Button(Copy.toggleSidebar, systemImage: "sidebar.left") {
                withAnimation { columns = columns == .detailOnly ? .all : .detailOnly }
            }
            .help(Copy.toggleSidebar)
        }
        ToolbarItem(id: "layout") {
            Picker(Copy.viewLayout, selection: $viewer.layout) {
                // Preview's symbols for the same two views.
                Label(Copy.continuousScroll, systemImage: "scroll").tag(PageViewer.Layout.scroll)
                    .help(Copy.continuousScroll)
                Label(Copy.contactSheet, systemImage: "square.grid.3x3.square").tag(PageViewer.Layout.grid)
                    .help(Copy.contactSheet)
            }
            .pickerStyle(.segmented)
            .labelStyle(.iconOnly)
        }
        ToolbarItem(id: "zoom") { zoom }
        ToolbarItem(id: "zoomLevel") { zoomLevel }
        // Preview keeps its selection tools, shapes and text in its Markup tools.
        ToolbarItem(id: "selection") {
            Picker(Copy.selectionTool, selection: $viewer.shownTool) {
                Label(Copy.rectangularSelection, systemImage: "rectangle.dashed").tag(
                    PageViewer.SelectionTool?.some(.rectangle)
                )
                .help(Copy.rectangularSelection)
                Label(Copy.lassoSelection, systemImage: "lasso").tag(PageViewer.SelectionTool?.some(.lasso))
                    .help(Copy.lassoSelection)
            }
            .pickerStyle(.segmented)
            .labelStyle(.iconOnly)
            .disabled(viewer.layout != .scroll)
        }
        ToolbarItem(id: "shape") {
            Menu {
                ForEach(ShapeKind.allCases, id: \.self) { kind in
                    Button(Copy.shapeName(kind), systemImage: kind.symbol) {
                        viewer.layout = .scroll
                        viewer.shapeTool = kind
                    }
                }
            } label: {
                Label(Copy.insertShapeTool, systemImage: "square.on.circle")
            }
            .disabled(!canEdit)
            .help(editor.whyOff(at: place) ?? Copy.insertShapeTool)
        }
        // Off by default, so the find field keeps its place in a window of the default width;
        // View › Customize Toolbar adds them, as the Insert menu holds them.
        .defaultCustomization(.hidden)
        // The Text tool (#509): on, a click on the page opens a text box there.
        ToolbarItem(id: "textBox") {
            Toggle(isOn: textTool) {
                Label(Copy.textTool, systemImage: "character.textbox")
            }
            .toggleStyle(.button)
            .disabled(!canEdit || page == nil)
            .help(editor.whyOff(at: place) ?? Copy.textTool)
        }
        .defaultCustomization(.hidden)
        // Get Info (#468), off by default too (#698): with it, the find field and Share no longer
        // fit a window of the default width. Tools › Show Inspector opens it from the window's top
        // right; this button, once added, opens it pointing at the button, as a Mac popover does.
        ToolbarItem(id: "info") {
            Button(Copy.getInfo, systemImage: "info.circle") { viewer.toggleInfoFromButton() }
                .help(Copy.getInfoHelp)
                .popover(isPresented: viewer.infoPopover(fromButton: true), arrowEdge: .bottom) {
                    NoteInfoView(info: info)
                }
        }
        .defaultCustomization(.hidden)
        ToolbarItem(id: "share") {
            Menu {
                ShareItems(share: share)
            } label: {
                Label(Copy.share, systemImage: "square.and.arrow.up")
            }
            // A button that opens its menu, as Preview's Share, with no menu arrow.
            .menuIndicator(.hidden)
            .disabled(share == nil)
            .help(share == nil ? Copy.shareNeedsFile : Copy.share)
        }
        if let text {
            ToolbarItem(id: "search") {
                FindField(text: text, inToolbar: true, closed: findClosed)
                    .frame(
                        minWidth: FindField.toolbarMinWidth, idealWidth: FindField.toolbarWidth,
                        maxWidth: FindField.toolbarWidth
                    )
                    .help(Copy.findInNote)
            }
        }
    }

    /// The Text tool's toggle: on, it sends its box through the window's editor.
    private var textTool: Binding<Bool> {
        Binding(
            get: { viewer.textTool },
            set: { on in
                viewer.editor = editor
                viewer.textTool = on && canEdit
            })
    }

    /// Whether the Markup tools can insert: a note from the tablet, as the Insert menu asks.
    private var canEdit: Bool { editor?.canEdit == true }

    /// Zoom Out and Zoom In, in one group so a narrow window keeps them together.
    private var zoom: some View {
        ControlGroup {
            Button(Copy.zoomOut, systemImage: "minus.magnifyingglass") {
                if let zoom = viewer.zoomedOut { viewer.zoom = zoom }
            }
            .disabled(viewer.zoomedOut == nil)
            .help(Copy.zoomOut)
            Button(Copy.zoomIn, systemImage: "plus.magnifyingglass") {
                if let zoom = viewer.zoomedIn { viewer.zoom = zoom }
            }
            .disabled(viewer.zoomedIn == nil)
            .help(Copy.zoomIn)
        } label: {
            Label(Copy.zoom, systemImage: "magnifyingglass")
        }
    }

    /// The shown magnification, and the three zooms that hold while the window is resized, with
    /// the View menu's names (#458); in the grid, which has no zoom, no number, and a pick shows the
    /// pages, as the View menu does. An item of its own: inside the zoom group a narrow window
    /// squeezed it to «3», and it stayed so at every width (#694).
    private var zoomLevel: some View {
        let scroll = viewer.layout == .scroll
        return Menu {
            Picker(Copy.zoom, selection: Binding(get: { viewer.zoom }, set: { viewer.show($0) })) {
                Text(Copy.actualSize).tag(PageZoom.magnification(1))
                Text(Copy.zoomToFit).tag(PageZoom.fitPage)
                Text(Copy.zoomToWidth).tag(PageZoom.fitWidth)
            }
            .pickerStyle(.inline)
            .labelsHidden()
        } label: {
            // The largest step's label, hidden, keeps the width the same at every zoom, so the
            // items after it never move.
            ZStack {
                Text(PageZoom.steps[PageZoom.steps.count - 1], format: Self.percent).hidden()
                if scroll { Text(viewer.magnification, format: Self.percent) }
            }
            .monospacedDigit()
        }
        .help(Copy.zoom)
        .accessibilityLabel(Copy.zoom)
        .accessibilityValue(scroll ? Text(viewer.magnification, format: Self.percent) : Text(verbatim: ""))
    }
}

import AppKit
import InkPagesKit
import NoteFormat
import SwiftUI

extension FocusedValues {
    /// The page of the notebook window in front, for the Go menu.
    @Entry var pageNavigator: Binding<PageNavigator>?
}

/// The page list beside every page of the note in one scroll, or beside a grid of every page,
/// as Preview shows a PDF (#262, #319).
struct NotebookView: View {
    /// The page list's width when the window opens, in points.
    static let sidebarWidth: CGFloat = 170

    @State var pages: PageImages
    @State private var navigator: PageNavigator
    @State private var columns: NavigationSplitViewVisibility
    @State private var viewer: PageViewer
    @State private var sidebar: SidebarMode
    /// The page list's rows laid out now, and the page it still scrolls to (#550).
    @State private var listRows: Set<Int> = []
    @State private var listTarget: (page: Int, scrolls: Int)?
    /// The room the Style inspector takes inside the window (#655).
    @State private var styleRoom = StyleRoom()
    @FocusState private var pageFocused: Bool
    @FocusState private var listFocused: Bool
    /// Whether an arrow or another page key held now moves through the page list, which then keeps
    /// the focus (#940).
    @State private var listKeyHeld = false
    @Environment(\.displayScale) private var displayScale
    @Environment(NoteText.self) private var text: NoteText?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// The watch of a note opened from the tablet, which keeps its pages fresh (#315).
    let live: LiveNote?
    /// The edits of a note opened from the tablet (#313, #314); nil for a note opened from a file.
    let editor: EditSession?
    /// The note's file, which Share offers (#467); nil for a note shown from data alone.
    let file: URL?

    init(
        pages: PageImages, page: Int = 0, columns: NavigationSplitViewVisibility = .automatic,
        viewer: PageViewer = PageViewer(), sidebar: SidebarMode = .pages, live: LiveNote? = nil,
        editor: EditSession? = nil, file: URL? = nil, picked: Set<Int> = []
    ) {
        self.live = live
        self.editor = editor
        self.file = file
        _pages = State(initialValue: pages)
        var navigator = PageNavigator(pageCount: pages.note.pages.count, index: page)
        navigator.pick(picked)
        _navigator = State(initialValue: navigator)
        _columns = State(initialValue: columns)
        _viewer = State(initialValue: viewer)
        _sidebar = State(initialValue: sidebar)
    }

    var body: some View {
        NavigationSplitView(columnVisibility: $styleRoom.split($columns, viewer: viewer)) {
            Group {
                switch sidebar {
                // Page moves and template changes turned off in this version say so under the pages (#294).
                case .pages: pageList.macWritesOffNote(editor)
                case .headings:
                    HeadingsList(note: pages.note, place: place, navigator: $navigator) { pageFocused = true }
                case .keywords:
                    KeywordsList(
                        note: pages.note, editor: editor, place: place, navigator: $navigator, viewer: viewer
                    ) {
                        pageFocused = true
                    }
                }
            }
            // Pages or Headings, as Preview's sidebar shows thumbnails or a Table of Contents (#331).
            .safeAreaInset(edge: .top) {
                Picker(Copy.sidebarShows, selection: $sidebar) {
                    ForEach(SidebarMode.allCases, id: \.self) { Text($0.title).tag($0) }
                }
                .pickerStyle(.segmented)
                // Small, as Xcode's and Finder's sidebar headers: at the regular size the three
                // modes (#346) widened the sidebar to its maximum and pushed the toolbar's find
                // field under the overflow button in a window of the default width.
                .controlSize(.small)
                .labelsHidden()
                .padding(.horizontal, 8)
            }
            .navigationSplitViewColumnWidth(min: 150, ideal: Self.sidebarWidth, max: 260)
            // The split view's own sidebar button is left out: AppKit keeps every window's toolbar
            // of one identifier in step, and that button, added by each window again, stopped the
            // app when a note opened after another closed. The toolbar holds its own (#460).
            .toolbar(removing: .sidebarToggle)
        } detail: {
            // The find bar stands above the pages, under the toolbar, as in Safari and TextEdit
            // (#322): a bar of the scroll's top edge, so the pages keep their margin below it.
            pageArea
                .safeAreaBar(edge: .top) {
                    VStack(spacing: 0) {
                        // The bar shows a result once there is a query, as Preview shows nothing
                        // before one, or the field while the toolbar's is out of the window.
                        if let text, text.findShown, text.replacing || !text.query.isEmpty || !text.fieldInToolbar {
                            FindBar(text: text, editor: editor) { pageFocused = true }
                        }
                        // Where the note lives stops an edit: gone from the tablet, or read-only (#896).
                        NotePlaceBar(place: place, pages: pages, live: live, editor: editor, viewer: viewer)
                        // A refused edit is taken back, and the bar says why until dismissed (#314).
                        if let editor, place != .gone { EditorRefusalBar(editor: editor, live: live) }
                        // Insert › Shape waits for its drag, and says how (#350).
                        if let kind = viewer.shapeTool {
                            RefusalBar(message: Copy.shapeHint(kind), systemImage: kind.symbol, button: Copy.cancel) {
                                viewer.shapeTool = nil
                            }
                        }
                        // The Text tool waits for a click on the page, and says how (#509).
                        TextToolBar(viewer: viewer)
                    }
                }
                // The refusal bar may close on its own (#316): the bar and the pages move together.
                .animation(reduceMotion ? nil : .default, value: editor?.refusal)
                .animation(reduceMotion ? nil : .default, value: viewer.readOnlyNotice)
        }
        // View › Show Style: the selection's stroke and fill, beside the pages (#510).
        .styleInspector(viewer: viewer, pages: pages, editor: editor, place: place)
        .styleRoom($styleRoom, viewer: viewer, columns: $columns)
        .toolbar(id: ViewerToolbar.id) {
            ViewerToolbar(
                viewer: viewer, columns: $styleRoom.asked($columns, viewer: viewer), editor: editor, place: place,
                text: text, page: navigator.index, share: share, info: NoteInfo(note: pages.note, modified: modified)
            ) { pageFocused = true }
        }
        // Get Info (#468) from Tools › Show Inspector, under the window's top right: the default
        // toolbar has no Get Info button (#698). The button, once added, opens it at itself.
        .popover(
            isPresented: viewer.infoPopover(fromButton: false), attachmentAnchor: .point(.topTrailing), arrowEdge: .top
        ) {
            NoteInfoView(info: NoteInfo(note: pages.note, modified: modified))
        }
        .navigationSubtitle(subtitle)
        // Edit › Select All and Escape, by the menu or by the keys when no menu holds them (#324).
        .onCommand(#selector(NSResponder.selectAll(_:))) { selectAll() }
        .onExitCommand {
            viewer.cancelPicture()
            // Ending the Text tool sends the open box: one that could not be sent is dropped instead (#896).
            if viewer.textNotSent { viewer.cancelText() }
            viewer.shapeTool = nil
            viewer.textTool = false
            viewer.selection.clear()
        }
        .onKeyPress(PageKeys.clear) {
            // A placed picture is dropped and nothing is sent (#511); a waiting shape is put away.
            if viewer.pictureDraft != nil || viewer.shapeTool != nil {
                viewer.cancelPicture()
                viewer.shapeTool = nil
                return .handled
            }
            if viewer.textTool || viewer.textNotSent {
                if viewer.textNotSent { viewer.cancelText() }
                viewer.textTool = false
                return .handled
            }
            guard !viewer.selection.isEmpty else { return .ignored }
            viewer.selection.clear()
            return .handled
        }
        .shapeReturn(viewer: viewer, editor: editor, page: navigator.index)
        .onKeyPress(characters: ["a"]) { press in
            guard press.modifiers == .command else { return .ignored }
            selectAll()
            return .handled
        }
        .focusedSceneValue(\.pageNavigator, $navigator)
        .focusedSceneValue(\.pageViewer, viewer)
        .focusedSceneValue(\.pageImages, pages)
        .focusedSceneValue(\.noteText, text)
        .focusedSceneValue(\.sidebarMode, $sidebar)
        .focusedSceneValue(\.editSession, editor)
        .focusedSceneValue(\.notePlace, place)
        .focusedSceneValue(\.noteShare, share)
        .environment(editor)
        // An edit draws at once: the Mac's copy with every edit on its way (#314).
        .onChange(of: editor?.revision) {
            if let editor { take(editor.shown) }
        }
        .modifier(
            ShowsUndonePage(editor: editor) { page in
                // The page may be one the Undo brought back, so the window has the newer note first.
                if let editor { take(editor.shown) }
                navigator.show(page)
            }
        )
        .modifier(SelectsDuplicate(editor: editor, viewer: viewer, pages: pages, page: navigator.index))
        // Insert Page, Delete Page and Revert to Backup ask in the window (#313, #329).
        .modifier(EditDialogs(editor: editor) { navigator.show($0) })
        // View › Pages and Headings show the sidebar too, when it is hidden.
        .onChange(of: sidebar) { $styleRoom.asked($columns, viewer: viewer).wrappedValue = .all }
        .modifier(ShowsMatch(viewer: viewer, navigator: $navigator))
        // One handler reads every page key, so no order between two decides who gets an arrow (#940).
        .onKeyPress(keys: PageKeys.all, phases: [.down, .repeat, .up], action: pageKey)
        // The pages take the keys back when a size handle goes away: the focus would go nowhere (#940).
        .onChange(of: viewer.crop == nil) { _, ended in if ended { focusPages() } }
        .onChange(of: viewer.pictureDraft == nil) { _, ended in if ended { focusPages() } }
        .onChange(of: viewer.keyRequests) { focusPages() }
        .onChange(of: navigator.index, initial: true) { _, index in
            if let index { viewer.page = pages.size(of: index) }
        }
        .onChange(of: displayScale, initial: true) { _, scale in viewer.scale = scale }
        .onAppear {
            pageFocused = true
            viewer.editor = editor
        }
        .onChange(of: pageFocused && !viewer.handleFocused, initial: true) { _, focused in
            viewer.pagesFocused = focused
        }
    }

    /// What Share offers: the note's file and the page in view, named as a copy of the page is.
    private var share: NoteShare? {
        NoteShare.offer(
            file: file, note: pages.note, page: navigator.index,
            name: text.map { $0.name.isEmpty ? Copy.untitledNote : $0.name } ?? Copy.untitledNote,
            editsOnTheirWay: editor?.pending.count ?? 0)
    }

    /// The note file's own date for Get Info (#468), which its bytes do not hold: the tablet's
    /// listing for a note opened from the tablet, else the Mac file's.
    private var modified: Date? {
        if let stamp = live?.watch.copied { return try? Date(stamp.modified, strategy: .iso8601) }
        guard let file, let values = try? file.resourceValues(forKeys: [.contentModificationDateKey]) else {
            return nil
        }
        return values.contentModificationDate
    }

    /// Where the note lives, which the subtitle, the bars and the empty lists say (#896).
    private var place: NotePlace { NotePlace(watch: live?.watch.state, hasEditor: editor != nil) }

    /// «On Tablet · Page 2 of 4», and how many elements are selected when any are.
    private var subtitle: String {
        let index = navigator.index
        return place.subtitle(
            page: index, count: navigator.pageCount,
            selected: index != nil && viewer.selection.page == index ? viewer.selection.ids.count : 0)
    }

    /// Gives the pages the keys, but never takes them from the typed text box.
    private func focusPages() {
        if viewer.textDraft == nil { pageFocused = true }
    }

    /// Reads every page key of the window, which gets a key before the view that holds the focus: a
    /// size handle, the typed text box, a find field and the page list keep their own keys (#940).
    private func pageKey(_ press: KeyPress) -> KeyPress.Result {
        let nudges = PageKeys.nudges[press.key] != nil
        let plain = press.modifiers.isDisjoint(with: [.command, .option, .control])
        // Only a key whose release always comes: an alert or Command may take another's.
        listKeyHeld = listFocused && plain && press.phase != .up && PageKeys.moves[press.key] != nil
        // The release ends the run wherever the focus went during it.
        if press.phase == .up { return nudges ? nudge(press) : .ignored }
        // The pages count as focused while the text box on them is typed. The grid turns its pages
        // with the focus on the page list too, where it goes when the grid opens.
        guard plain, viewer.textDraft == nil, !viewer.handleFocused,
            pageFocused || (listFocused && viewer.layout == .grid)
        else {
            return .ignored
        }
        if PageKeys.deletes.contains(press.key) { return deleteKey(press) }
        if nudges, nudge(press) == .handled { return .handled }
        return turn(press)
    }

    /// Delete removes the selection. `onDeleteCommand` hears no key once its window has a toolbar or
    /// a list whose rows can be dragged (measured on macOS 27.2), so the key is read here (#883).
    private func deleteKey(_ press: KeyPress) -> KeyPress.Result {
        // A held key deletes, or says why not, once.
        if press.phase == .repeat { return .handled }
        guard viewer.layout == .scroll, viewer.crop == nil else { return .ignored }
        return deleteSelection() ? .handled : .ignored
    }

    /// A page key that nudges nothing: the scroll, a cell of the grid, or a page.
    private func turn(_ press: KeyPress) -> KeyPress.Result {
        if let target = viewer.scroll(for: press.key) {
            viewer.scrollTarget = target
            return .handled
        }
        if viewer.layout == .grid, let index = navigator.index {
            // In the grid, the arrows move by a cell and by a row, and Return opens the page.
            switch press.key {
            case PageKeys.openPage:
                viewer.layout = .scroll
                return .handled
            case .upArrow, .downArrow:
                let step = press.key == .upArrow ? -viewer.gridColumns : viewer.gridColumns
                navigator.show(min(max(index + step, 0), navigator.pageCount - 1))
                return .handled
            default: break
            }
        }
        guard let move = PageKeys.moves[press.key] else { return .ignored }
        navigator.go(move)
        return .handled
    }

    /// The selection's PNG, PDF and recognised text (#323), with its elements when the note can be
    /// edited (#327); nil with no selection.
    private func selectionProvider() -> NSItemProvider? {
        guard let (page, items) = viewer.selected(in: pages, on: navigator.index), let text else { return nil }
        return text.selectionProvider(of: pages.note, page: page, selected: items, editor: editor)
    }

    /// Edit › Cut, with a selection on a note that can be edited only.
    private var cutAction: (() -> [NSItemProvider])? {
        guard viewer.selected(in: pages, on: navigator.index) != nil else { return nil }
        if place.refusal != nil {
            // Cut takes nothing out of a read-only note: it copies, and the bar says why (#896).
            return {
                viewer.readOnlyNotice = true
                return selectionProvider().map { [$0] } ?? []
            }
        }
        return editor?.canEdit == true ? { cutSelection() } : nil
    }

    /// Edit › Cut: the selection's copy, then its delete; only the copy, with the reason, when the
    /// selection cannot be copied as elements, so a cut never loses ink it could not paste back.
    private func cutSelection() -> [NSItemProvider] {
        guard let (page, items) = viewer.selected(in: pages, on: navigator.index),
            let provider = selectionProvider()
        else { return [] }
        let clipping = editor?.clipping(records: Set(items.map(\.record)), page: page)
        if let reason = editor?.cutRefusal(of: clipping, page: page) {
            // Cut never deletes ink it could not paste back; it says why instead.
            editor?.refusal = reason
            return [provider]
        }
        deleteSelection()
        return [provider]
    }

    /// Deletes the selection on the page in front, when the note can be edited, or says why not;
    /// false when there was nothing to do. A selection on another page, which no one sees, stays.
    @discardableResult private func deleteSelection() -> Bool {
        guard let (page, items) = viewer.selected(in: pages, on: navigator.index), !items.isEmpty else { return false }
        viewer.refuseChange(at: place)
        guard let editor, editor.canEdit else { return place.refusal != nil }
        if editor.deleteElements(page: page, elements: items.map(MovedElement.init)) { viewer.selection.clear() }
        return true
    }

    /// Nudges the selection on the page in front by one step, Shift for ten; the release ends the
    /// run. Ignored with no selection there, or on a note opened from a file.
    private func nudge(_ press: KeyPress) -> KeyPress.Result {
        // A release ends the run, even when the selection went away during it.
        if press.phase == .up { editor?.endNudges() }
        // On a read-only note the key still scrolls or turns the page, and the bar says why nothing moved.
        if press.phase == .down, viewer.layout == .scroll, viewer.selection.page == navigator.index {
            viewer.refuseChange(at: place)
        }
        guard let editor, editor.canEdit, viewer.layout == .scroll, viewer.crop == nil,
            let page = viewer.selection.page, page == navigator.index, let direction = PageKeys.nudges[press.key],
            let items = pages.selectable(page)?.filter({ viewer.selection.ids.contains($0.id) }), !items.isEmpty
        else { return .ignored }
        if press.phase == .up { return .handled }
        let step = ElementMove.nudge(
            magnification: viewer.magnification, scale: displayScale, shift: press.modifiers.contains(.shift))
        // From where the changes on their way put the selection (#326).
        editor.nudge(
            editor.chain(items, page: page).elements, page: page, dx: direction.dx * step, dy: direction.dy * step)
        return .handled
    }

    /// Draws a newer note: the tablet's copy, or the Mac's copy with the edits on their way.
    private func take(_ newer: NoteFile) {
        text?.forgetHeadings()
        let older = pages.note
        let changed = pages.update(newer)
        if changed == nil { viewer.follow(from: older, to: pages) }
        // Find and Copy as Text read the newer copy too.
        if let text { Task { await text.refresh(note: newer, changed: changed) } }
        // A selection names elements by their place on the page, which a change moves; a move of
        // this window's keeps each element's place, so its selection stays (#325).
        if let page = viewer.selection.page, changed?.contains(page) ?? true, editor?.movedPage != page {
            viewer.selection.clear()
        }
        if newer.pages.count != navigator.pageCount {
            navigator = PageNavigator(pageCount: newer.pages.count, index: navigator.index ?? 0)
        } else if changed == nil {
            // The pages may stand in a new order, so the list's selection no longer names them.
            navigator.pick([])
        }
    }

    /// The page list's move, only while the note can be edited and the Mac may write it (#294); on a
    /// read-only note the page stays and the bar says why (#896).
    private var pageDrag: ((IndexSet, Int) -> Void)? {
        if place.refusal != nil { return { _, _ in viewer.readOnlyNotice = true } }
        guard editor?.canWriteOnMac == true else { return nil }
        return { dragPages($0, $1) }
    }

    /// Moves a page by a drag in the page list, and the current page goes with it.
    private func dragPages(_ source: IndexSet, _ destination: Int) {
        // One page moves at a time; a drag of several selected pages moves none.
        guard let editor, source.count == 1, let from = source.first,
            let edit = NoteEdit.pageDrag(from, before: destination),
            case .movePage(_, let to) = edit, editor.movePage(from: from, to: to)
        else { return }
        navigator.pick([])
        navigator.show(to)
    }

    /// Selects every element of the current page, once its elements are read.
    private func selectAll() {
        guard viewer.layout == .scroll, let index = navigator.index else { return }
        Task {
            await pages.loadElements(index)
            guard let items = pages.selectable(index) else { return }
            viewer.selection.selectAll(Set(items.map(\.id)), page: index)
        }
    }

    /// The pages, as one scroll or a grid. A stack, not a `Group`, which hands its modifiers to each
    /// case: one view then holds the focus in both, and a change of layout cannot drop it (#940).
    private var pageArea: some View {
        ZStack {
            switch viewer.layout {
            case .scroll:
                PageScroll(pages: pages, navigator: $navigator, viewer: viewer)
            case .grid:
                PageGrid(pages: pages, navigator: $navigator, viewer: viewer)
            }
        }
        // A note from the tablet stays live while its window is open: the task ends with the
        // window, so no watch runs with no window (#315).
        .safeAreaInset(edge: .bottom, spacing: 0) {
            // While the tablet is away the notice counts the edits, and the line says only the sync (#520).
            if let live {
                SyncStatusLine(
                    live: live, sending: editor?.sending ?? 0, reverting: editor?.restoring == true,
                    looking: editor?.imageFinding)
            }
        }
        // The window's own write ended: the watch reads the note back now (#530).
        .onChange(of: editor?.sending == 0) { _, idle in
            if idle { live?.lookSoon() }
        }
        // The watch reaches the tablet again: the edits held for it are sent (#520).
        .onChange(of: live?.watch.state) { _, state in
            editor?.noteGone = state == .gone
            if case .synced = state { editor?.tabletBack() }
        }
        .task(id: live?.tabletPath) {
            guard let live, live.watches else { return }
            await live.run { newer in
                // With edits, the newer copy is their base, and the editor draws them over it.
                if let editor { editor.baseChanged(newer) } else { take(newer) }
            }
        }
        // The pages hold the keyboard focus, so the page keys work with the sidebar shown or
        // hidden, and Page Up and Page Down never scroll the list instead.
        .focusable()
        .focusEffectDisabled()
        .focused($pageFocused)
        // Delete and Edit › Delete remove the selection on a note from the tablet, as Preview
        // deletes a selected annotation; Undo takes it back (#327).
        .onDeleteCommand { deleteSelection() }
        // Edit › Paste on a note from the tablet: a picture to place, or text as a text box (#264).
        .onPasteCommand(
            of: [.image, .plainText, .rtf],
            validator: { types in
                (editor?.canEdit == true || place.refusal != nil) && navigator.index != nil ? types : nil
            }
        ) { _ in
            if place.refusal != nil { viewer.readOnlyNotice = true }
            // Elements land under the pointer when it is over a page, else on the current page (#327).
            guard let editor, let page = viewer.pointer?.page ?? navigator.index else { return }
            InsertActions.paste(.general, editor: editor, viewer: viewer, page: page, pointer: viewer.pointer?.point)
        }
        // Edit › Cut on a note from the tablet: the selection's copy, then its delete (#327).
        .onCutCommand(perform: cutAction)
        // Edit › Copy takes the current page out as PNG, PDF and its text (#323), and a selection
        // on a note from the tablet also as elements this app pastes again (#327).
        .onCopyCommand {
            if let provider = selectionProvider() { return [provider] }
            guard let page = navigator.index, let provider = text?.provider(of: pages.note, page: page) else {
                return []
            }
            return [provider]
        }
    }

    /// Every page's thumbnail; the current one stays in view, as in Preview, however the page changed.
    private var pageList: some View {
        ScrollViewReader { list in
            List(selection: selection) {
                ForEach(pages.pageSizes, id: \.index) { page in
                    let index = page.index
                    ThumbnailRow(page: page, count: navigator.pageCount, pages: pages)
                        .id(index)
                        .task(id: DrawKey(scale: displayScale, generation: pages.generation)) {
                            await pages.loadThumbnail(index, scale: displayScale)
                        }
                        // A thumbnail dragged to Finder or another app gives its page (#323).
                        .itemProvider { text?.provider(of: pages.note, page: index) }
                        .contextMenu { PageMenu(editor: editor, row: index, pages: menuPages(index)) }
                        // One page moves at a time, so a row of a selection of several stays.
                        .moveDisabled(navigator.picked.count > 1 && navigator.picked.contains(index))
                        .onAppear { listRows.insert(index) }
                        .onDisappear { listRows.remove(index) }
                }
                // A thumbnail dragged within the list moves its page, on a note from the tablet (#330).
                .onMove(perform: pageDrag)
            }
            // Delete in the page list asks to delete the selected pages (#329).
            .onDeleteCommand {
                if place.refusal != nil { viewer.readOnlyNotice = true }
                // Every page selected: a note keeps one, so the key only beeps, as a refused key does.
                if let editor, !editor.askRemoval(of: navigator.selectedPages) { NSSound.beep() }
            }
            // The list puts a row it has not laid out at an estimated height, shorter than a
            // thumbnail's, so one scroll to a far page stops short, as a note opened at page 33
            // showed rows 1 to 4 (#550). Each scroll lays out the rows it reaches, so the list
            // scrolls again as they appear, until the page's own row is laid out. A far page
            // comes to the middle, so the rows still estimated below it cannot push it out.
            .onChange(of: navigator.index, initial: true) { _, index in
                guard let index else { return }
                if listRows.contains(index) {
                    list.scrollTo(index)
                    listTarget = nil
                } else {
                    list.scrollTo(index, anchor: .center)
                    listTarget = (index, 1)
                }
            }
            .onChange(of: listRows) { _, rows in
                guard let (page, scrolls) = listTarget else { return }
                list.scrollTo(page, anchor: .center)
                listTarget = rows.contains(page) || scrolls >= Self.listScrolls ? nil : (page, scrolls + 1)
            }
        }
        .focused($listFocused)
        .accessibilityLabel(Copy.pages)
    }

    /// The most scrolls the page list makes toward one page, so a row that never lays out cannot
    /// keep the list scrolling; the 54-page test note reached pages 33 and 54 with its second
    /// scroll (#550).
    private static let listScrolls = 10

    /// The pages a row's context menu acts on: the selection when the row is in it, else that row,
    /// as Finder's context menu does.
    private func menuPages(_ row: Int) -> [Int] {
        let selected = navigator.selectedPages
        return selected.contains(row) ? selected : [row]
    }

    /// A click in the page list shows that page and gives the focus back to the page, while a key that
    /// moves through the list leaves it there (#940); Command-click and Shift-click select several
    /// pages, as Preview's sidebar does, for Delete Page… (#329).
    private var selection: Binding<Set<Int>> {
        Binding(
            get: { Set(navigator.selectedPages) },
            set: {
                navigator.pick($0)
                if $0.count == 1, !listKeyHeld { pageFocused = true }
            })
    }
}

extension FocusedValues {
    /// How the notebook window in front shows its pages, for the View menu.
    @Entry var pageViewer: PageViewer?
    /// The drawn pages and their elements of the notebook window in front, for Edit › Copy as Text
    /// of a selection (#323).
    @Entry var pageImages: PageImages?
}

/// Every page, one below the other, each drawn as it scrolls into view (#319). The scroll follows
/// the current page, and the current page follows the scroll. Internal, not private, so the scroll
/// tests read its scroll bar width (#457).
struct PageScroll: View {
    let pages: PageImages
    @Binding var navigator: PageNavigator
    let viewer: PageViewer
    @State private var scroller: PageScroller
    /// The page the scroll last reported, so a page the scroll set is not scrolled to again.
    @State private var inView: Int?
    /// The share of a page that counts it as on screen: any part of it.
    static let visibleShare = 0.001
    /// The magnification a pinch started at, and where in the window.
    @State private var pinchBase: Double?
    @State private var pinchAnchor: CGPoint?
    /// The width a vertical scroll bar takes beside the pages, by the Mac's scroll bar setting (#457).
    @State private var scrollerWidth = Self.verticalScrollerWidth()
    @Environment(\.displayScale) private var displayScale

    init(pages: PageImages, navigator: Binding<PageNavigator>, viewer: PageViewer) {
        self.pages = pages
        _navigator = navigator
        self.viewer = viewer
        let page = navigator.wrappedValue.index ?? 0
        _scroller = State(initialValue: PageScroller(opensAt: page))
        _inView = State(initialValue: page)
    }

    /// Posted when the Mac's scroll bar setting changes.
    static let scrollerStyleChanged = NSScroller.preferredScrollerStyleDidChangeNotification

    /// The width a vertical scroll bar of `style` takes beside the pages: a bar shown always takes
    /// its width, one shown only while scrolling floats over them and takes none (#457).
    static func verticalScrollerWidth(_ style: NSScroller.Style = NSScroller.preferredScrollerStyle) -> CGFloat {
        style == .legacy ? NSScroller.scrollerWidth(for: .regular, scrollerStyle: .legacy) : 0
    }

    var body: some View {
        GeometryReader { proxy in
            // The pages fit the width the scroll shows beside its vertical scroll bar: a page as wide
            // as the window would scroll sideways by the bar's width (#457). The frame the pages are laid
            // out in holds the bar's strip, which `PageScrollHost` keeps clear, so its width comes from
            // the Mac's setting.
            // Pages that fit the window's height at its whole width show no vertical bar.
            let whole = CGSize(
                width: max(proxy.size.width - 2 * PageView.margin, 0),
                height: max(proxy.size.height - 2 * PageView.margin, 0))
            let fits = stack(viewer.zoom, whole).top(of: pages.pageSizes.count) <= proxy.size.height
            let width = max(proxy.size.width - (fits ? 0 : scrollerWidth), 0)
            let viewport = CGSize(
                width: max(width - 2 * PageView.margin, 0),
                height: max(proxy.size.height - 2 * PageView.margin, 0))
            let laid = stack(viewer.zoom, viewport)
            PageScrollView(
                content: pageColumn(viewport: viewport),
                documentSize: CGSize(
                    width: max(widest(viewer.zoom, viewport) + 2 * PageView.margin, width),
                    height: laid.top(of: pages.pageSizes.count)),
                stack: laid, fits: [.fitPage, .fitWidth].contains(viewer.zoom), insets: proxy.safeAreaInsets,
                anchor: pinchAnchor, scroller: scroller
            ) { report in
                viewer.offset = report.offset
                viewer.visible = report.visible
                viewer.content = report.content
                if viewer.pagesInView != report.pagesInView { viewer.pagesInView = report.pagesInView }
                guard let page = report.middlePage, page != inView else { return }
                inView = page
                navigator.show(page)
            }
            .ignoresSafeArea()
            // The pages in view and their neighbours draw, and no other page stays drawn. Before the
            // scroll reports its pages, the current page draws.
            .task(id: VisibleKey(pages: viewer.pagesInView, generation: pages.generation)) {
                let visible = viewer.pagesInView
                await pages.show(visible.isEmpty ? Set([navigator.index ?? 0]) : visible)
            }
            .onChange(of: navigator.index) { _, page in
                guard let page, page != inView else { return }
                inView = page
                scroller.scroll(to: .page(page))
                viewer.turned(to: page)
            }
            // The viewer outlives the scroll (the grid replaces it), so the next scroll starts
            // from the current page, not from the pages this one last showed.
            .onDisappear { viewer.pagesInView = [] }
            .onChange(of: viewport, initial: true) { _, viewport in viewer.viewport = viewport }
            .onReceive(NotificationCenter.default.publisher(for: Self.scrollerStyleChanged)) { _ in
                scrollerWidth = Self.verticalScrollerWidth()
            }
            .onChange(of: viewer.scrollTarget) { _, target in
                guard let target else { return }
                scroller.scroll(to: .point(target))
                viewer.scrollTarget = nil
            }
            .gesture(
                MagnifyGesture()
                    .onChanged { value in
                        let base = pinchBase ?? viewer.magnification
                        pinchBase = base
                        pinchAnchor = value.startLocation
                        viewer.zoom = .pinched(from: base, by: value.magnification)
                    }
                    .onEnded { _ in
                        pinchBase = nil
                        pinchAnchor = nil
                    })
        }
        .background(.background.secondary)
    }

    /// Every page, one below the other, in the document the scroll shows.
    private func pageColumn(viewport: CGSize) -> some View {
        // Each page carries half the margin above and below it, so a page scrolled to the top
        // keeps a margin above it, and two pages keep a whole margin between them.
        // An eager stack, so every page sits where `PageStack` puts it: a lazy one laid the
        // pages it had not drawn out at an estimate, and a zoom kept its place pages away
        // while the title still named the page (#534). Only the pages in view draw.
        // shortcut: measured on a 54-page note only; a lazy stack with known row heights is
        // the upgrade if a long note opens slowly.
        VStack(spacing: 0) {
            ForEach(pages.pageSizes, id: \.index) { page in
                PageView(
                    page: page, count: navigator.pageCount, pages: pages,
                    size: viewer.zoom.size(of: page.pixels, in: viewport, scale: displayScale),
                    viewer: viewer
                )
                .padding(.vertical, PageView.margin / 2)
            }
        }
        .padding(.horizontal, PageView.margin)
        .padding(.vertical, PageView.margin / 2)
    }

    /// The pages' heights at `zoom`, for the place a zoom keeps.
    private func stack(_ zoom: PageZoom, _ viewport: CGSize) -> PageStack {
        PageStack(
            heights: pages.pageSizes.map { zoom.size(of: $0.pixels, in: viewport, scale: displayScale).height },
            margin: PageView.margin)
    }

    /// The widest page at `zoom`, in points.
    private func widest(_ zoom: PageZoom, _ viewport: CGSize) -> CGFloat {
        pages.pageSizes.map { zoom.size(of: $0.pixels, in: viewport, scale: displayScale).width }.max() ?? 0
    }
}

/// Every page as a grid of thumbnails, as Preview's Contact Sheet; a click shows that page in the
/// scroll (#319).
private struct PageGrid: View {
    /// The space between the cells and around the grid, in points.
    static let spacing: CGFloat = 24

    let pages: PageImages
    @Binding var navigator: PageNavigator
    let viewer: PageViewer
    @Environment(\.displayScale) private var displayScale
    @Environment(NoteText.self) private var text: NoteText?

    var body: some View {
        ScrollViewReader { grid in
            ScrollView {
                LazyVGrid(
                    columns: [
                        GridItem(.adaptive(minimum: PageImages.ThumbnailSize.grid.box.width), spacing: Self.spacing)
                    ],
                    spacing: Self.spacing
                ) {
                    ForEach(pages.pageSizes, id: \.index) { page in
                        let index = page.index
                        // A click opens the page (#319); the keys move the selection and Return opens it.
                        GridCell(
                            page: page, count: navigator.pageCount, pages: pages, isCurrent: index == navigator.index
                        ) {
                            navigator.show(index)
                            viewer.layout = .scroll
                        }
                        .id(index)
                        .task(id: DrawKey(scale: displayScale, generation: pages.generation)) {
                            await pages.loadThumbnail(index, .grid, scale: displayScale)
                        }
                    }
                }
                .padding(Self.spacing)
            }
            .onGeometryChange(for: CGFloat.self) {
                $0.size.width
            } action: { width in
                viewer.gridColumns = PageViewer.gridColumns(
                    width: width, cell: PageImages.ThumbnailSize.gridBox.width, spacing: Self.spacing)
            }
            .onAppear {
                if let index = navigator.index { grid.scrollTo(index) }
            }
            // The selected page stays in view as the keys move it.
            .onChange(of: navigator.index) { _, index in
                if let index { grid.scrollTo(index) }
            }
            // A step to a match on the selected page brings that page back into view (#900).
            .onChange(of: text?.shownMatch.asked) {
                if let page = text?.shownMatch.match?.page { grid.scrollTo(page) }
            }
        }
        .background(.background.secondary)
    }
}

private struct GridCell: View {
    /// The space between the selection and the page, its corner radius and the space above the
    /// page number, in points.
    static let inset: CGFloat = 6

    /// The page's place and size, from the list that holds the cell (#329).
    let page: PageImages.PageSize
    let count: Int
    let pages: PageImages
    let isCurrent: Bool
    let open: () -> Void
    @Environment(NoteText.self) private var text: NoteText?

    var body: some View {
        let index = page.index
        let results = text?.results(on: index) ?? 0
        let box = PageImages.ThumbnailSize.grid.box
        let fitted = PageFit.fitted(page: page.pixels, in: box)
        Button(action: open) {
            VStack(spacing: Self.inset) {
                Thumbnail(state: pages.thumbnail(index, .grid), size: fitted)
                    .pendingEdits(index, pixelSize: page.pixels, size: fitted, drawn: pages.thumbnail(index, .grid))
                    .overlay {
                        FindMarks(page: index, pixels: page.pixels, size: fitted, outset: FindMarks.gridOutset)
                    }
                    .padding(Self.inset)
                    .background {
                        // The current page carries the selection, as in Preview's Contact Sheet.
                        if isCurrent {
                            RoundedRectangle(cornerRadius: Self.inset).fill(.tint)
                        }
                    }
                    .frame(height: box.height + 2 * Self.inset, alignment: .bottom)
                HStack(spacing: Self.inset) {
                    Text("\(index + 1)")
                    // In words too: a mark is faint at this size, and a typed keyword has none (#900).
                    if results > 0 { Text(Copy.findResults(results)).foregroundStyle(.secondary) }
                }
                .font(.callout)
                .monospacedDigit()
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(ThumbnailRow.label(index, count, pages.thumbnail(index, .grid)))
        .accessibilityValue(results == 0 ? "" : Copy.findResults(results))
        .accessibilityAddTraits(isCurrent ? [.isButton, .isSelected] : .isButton)
    }
}

/// One page in the page list: its thumbnail and number. The page's size comes from the list, never
/// from the note: a row of a page that a delete removed is still drawn once after the note lost
/// that page (#329).
struct ThumbnailRow: View {
    let page: PageImages.PageSize
    let count: Int
    let pages: PageImages
    @Environment(\.backgroundProminence) private var prominence

    var body: some View {
        let index = page.index
        // The row is as tall as its page's thumbnail, so a landscape page leaves no blank band (#291).
        let box = PageImages.ThumbnailSize.sidebar.box
        let fitted = PageFit.fitted(page: page.pixels, in: box)
        VStack(spacing: 4) {
            Thumbnail(state: pages.thumbnail(index), size: fitted)
                .pendingEdits(index, pixelSize: page.pixels, size: fitted, drawn: pages.thumbnail(index))
                .frame(width: box.width, height: fitted.height)
            Text("\(index + 1)")
                .font(.caption)
                .monospacedDigit()
                .foregroundStyle(Tokens.sidebarText(on: prominence))
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 4)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Self.label(index, count, pages.thumbnail(index)))
        .tag(index)
    }

    /// «Page N of M», and that it cannot be drawn when its thumbnail failed.
    static func label(_ index: Int, _ count: Int, _ state: PageImages.State) -> String {
        if case .failed = state {
            return "\(Copy.pageOf(index + 1, count)), \(Copy.cannotBeDrawn)"
        }
        return Copy.pageOf(index + 1, count)
    }
}

/// A page's thumbnail, or its placeholder while it draws or when it cannot be drawn.
private struct Thumbnail: View {
    let state: PageImages.State
    let size: CGSize

    var body: some View {
        switch state {
        case .ready(let image):
            PaperImage(image: image)
                .frame(width: size.width, height: size.height)
        case .loading:
            PaperPlaceholder(size: size)
        case .failed:
            PaperPlaceholder(size: size)
                .overlay { Image(systemName: "exclamationmark.triangle").foregroundStyle(.red) }
        }
    }
}

/// One page of the scroll at its zoomed size, drawn from a raster of exactly that many pixels.
/// Internal, not private, so the scroll tests read its margin (#457).
struct PageView: View {
    /// The space around the pages and between them, in points.
    static let margin: CGFloat = 24

    /// The page's place and size in pixels, from the list that holds the page (#329).
    let page: PageImages.PageSize
    let count: Int
    let pages: PageImages
    /// The page's drawn size, in points.
    let size: CGSize
    let viewer: PageViewer
    @Environment(\.displayScale) private var displayScale
    @State private var fitted: Fitted?

    /// The page resampled from one draw of it, for one size on screen.
    struct Fitted {
        let key: Key
        let image: CGImage
    }

    struct Key: Equatable {
        let index: Int
        /// The draw of the page it was resampled from: a newer copy at the same size is resampled
        /// again, and the older copy never stays on screen (#508).
        let draw: Int?
        let width: Int
        let height: Int
    }

    var body: some View {
        Group {
            switch pages.page(page.index) {
            case .ready(let full):
                page(full)
            case .loading:
                PaperPlaceholder(size: size)
                    .overlay { StateView(.loading(Copy.loadingPage)) }
            case .failed(let reason):
                StateView(.pageFailed(reason))
                    .frame(width: size.width, height: size.height)
            }
        }
        .frame(width: size.width, height: size.height)
        // On every page, drawn or not: a page out of view draws only once the reveal brings it.
        .overlay(alignment: .topLeading) { KeywordReveal(page: page, size: size, viewer: viewer) }
    }

    /// The page drawn from a raster resampled to its drawn pixels; at Actual Size or larger the
    /// page's own raster shows, never one resampled up.
    private func page(_ full: CGImage) -> some View {
        let drawn = PageFit.pixels(for: size, scale: displayScale)
        let resample = drawn.width < full.width
        let key = Key(index: page.index, draw: pages.pageDraws[page.index], width: drawn.width, height: drawn.height)
        let shown = resample ? fitted.flatMap { $0.key == key ? $0.image : nil } : nil
        return PaperImage(image: shown ?? full, label: Copy.pageOf(page.index + 1, count))
            .frame(width: size.width, height: size.height)
            .overlay {
                SelectionLayer(index: page.index, pages: pages, viewer: viewer, pixelSize: page.pixels, size: size)
            }
            .overlay(alignment: .top) {
                // A page can lack its template and its elements at once: each marker shows (#459).
                VStack(spacing: 0) {
                    if let style = pages.missingTemplates[page.index] {
                        PageMarker(text: Copy.templateNotShown(style))
                    }
                    if case .failure(let failure) = pages.elements[page.index] {
                        PageMarker(text: Copy.elementsNotSelectable(failure.reason), report: failure.diagnostic)
                    }
                }
            }
            .overlay { FindMarks(page: page.index, pixels: page.pixels, size: size) }
            .task(id: key) {
                guard resample, let image = await PageImages.counted({ await PageImages.fit(full, to: drawn) }) else {
                    return
                }
                fitted = Fitted(key: key, image: image)
            }
    }
}

/// The sign on a page that shows but lacks a part: a template that could not be drawn, while the
/// ink shows (#308), or elements that cannot be read, so nothing on it selects (#324).
private struct PageMarker: View {
    /// The space inside the capsule, in points.
    static let inset = EdgeInsets(top: 6, leading: 10, bottom: 6, trailing: 10)
    /// The space between the capsule and the page's top edge, in points.
    static let margin: CGFloat = 8

    /// The space between the sentence and the Copy Report button under it, in points.
    static let spacing: CGFloat = 4
    /// The corners' radius: a capsule for one line, a rounded box for more, in points.
    static let cornerRadius: CGFloat = 14

    let text: String
    /// The diagnostic its Copy Report button puts on the pasteboard; nil shows no button (#459).
    var report: String?

    var body: some View {
        VStack(alignment: .leading, spacing: Self.spacing) {
            Label(text, systemImage: "exclamationmark.triangle.fill")
                .symbolRenderingMode(.multicolor)
            if let report {
                Button(Copy.copyReport) {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(report, forType: .string)
                    AccessibilityNotification.Announcement(Copy.reportCopied).post()
                }
                .buttonStyle(.link)
                .help(Copy.copyReportHelp)
            }
        }
        .font(.callout)
        .padding(Self.inset)
        .background(.regularMaterial, in: .rect(cornerRadius: Self.cornerRadius, style: .continuous))
        .padding(Self.margin)
    }
}

/// A page as paper: white in light and dark mode, like a page in Preview, with a hairline edge.
private struct PaperImage: View {
    let image: CGImage
    var label: String?

    var body: some View {
        let image =
            if let label {
                Image(image, scale: 1, label: Text(label))
            } else {
                Image(decorative: image, scale: 1)
            }
        image
            .resizable()
            .interpolation(.high)
            .scaledToFit()
            .overlay { Rectangle().strokeBorder(.separator, lineWidth: 1) }
            .shadow(color: .black.opacity(0.12), radius: 2, y: 1)
    }
}

private struct PaperPlaceholder: View {
    let size: CGSize

    var body: some View {
        Rectangle()
            .fill(.quaternary)
            .frame(width: size.width, height: size.height)
    }
}

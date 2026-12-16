import AppKit
import InkPagesKit
import NoteFormat
import SwiftUI

/// The text of one open note: its word index (#321), Find in Note (#322) and the text Copy as
/// Text takes out (#323). The notebook window owns it and hands it down in the environment.
@Observable
final class NoteText {
    let indexer: NoteIndexer
    /// The note file's name without its extension.
    var name = ""
    /// Whether a find runs: the bar under the toolbar shows its result.
    var findShown = false
    /// How many of the toolbar's find fields are in the window: a narrow window moves the field
    /// under the overflow button, and the bar then holds one (#460). The toolbar may keep more than
    /// one copy of an item's view, so each copy counts itself in and out.
    var toolbarFields = 0
    var fieldInToolbar: Bool { toolbarFields > 0 }
    /// The find field's text; each change finds again.
    var query = "" {
        didSet {
            asked += 1
            find()
        }
    }
    private(set) var search = NoteSearch()
    /// Find and Replace is shown (#344): the find looks in the typed text boxes alone.
    private(set) var replacing = false
    /// The Replace field's text.
    var replacement = ""
    /// The text boxes Find and Replace looks in, and each match's box and occurrence in it.
    @ObservationIgnored private var boxes: [TextDraft] = []
    @ObservationIgnored private var found: [(box: TextDraft, occurrence: Int)] = []
    /// What the find looks in (#359); each change finds again.
    var scope = FindScope.allText {
        didSet {
            asked += 1
            find()
        }
    }
    /// The scope's places: nil before the note is known, a failure when they cannot be read; the
    /// bar says which (#359).
    private(set) var places: Result<FindPlaces, any Error>?
    /// The note the scopes' places are read from: the one whose words are read, then each newer copy.
    @ObservationIgnored private var note: NoteFile?
    /// The note's keywords and starred pages, each read the first time its scope needs them; the
    /// Headings are `headingsRead`.
    @ObservationIgnored private var keywordsRead: Result<[FindPlaces.Keyword], any Error>?
    @ObservationIgnored private var starsRead: Result<Set<Int>, any Error>?
    /// Asks the find field to take the keyboard focus, as Edit › Find does.
    var focusRequest = 0
    /// The note's Headings and their pictures, read once (#331).
    @ObservationIgnored private var headingsRead: Result<[Heading], NoteFormatError>?
    /// Keyed by page and place, which no two Headings share.
    @ObservationIgnored private var pictures: [String: CGImage?] = [:]

    init(indexer: NoteIndexer) {
        self.indexer = indexer
    }

    /// The note's words once every page is read; nil while the indexer runs.
    var index: NoteIndex? {
        if case .ready(let index) = indexer.state { index } else { nil }
    }

    func find() {
        guard !replacing else {
            findInBoxes(current: query == search.query ? search.current ?? 0 : 0)
            return
        }
        let words = index?.words ?? []
        places = scope == .allText ? .success(FindPlaces()) : read(scope)
        if case .success(let places) = places {
            search.find(query, in: words, scope: scope, places: places)
        } else {
            search.find(query, in: [], scope: scope, places: FindPlaces())
        }
    }

    /// Reads the note's words for Find, and keeps the note for the scopes' places.
    func run(note: NoteFile) async {
        self.note = note
        forgetHeadings()
        await indexer.run(note: note)
    }

    /// The places of `scope` in the note, each kind read once per copy. A kind that cannot be read
    /// fails its scope, never an empty list of places. Nil before the note is known.
    private func read(_ scope: FindScope) -> Result<FindPlaces, any Error>? {
        guard let note else { return nil }
        switch scope {
        case .allText:
            return .success(FindPlaces())
        case .keywords:
            let read =
                keywordsRead
                ?? Result {
                    try KeywordsList.read(note).get().map { keyword in
                        FindPlaces.Keyword(page: keyword.page, text: keyword.text, box: keyword.box.map(Self.rect))
                    }
                }
            keywordsRead = read
            return read.map { FindPlaces(keywords: $0) }
        case .headings:
            return headings(of: note).mapError { $0 as any Error }.map { headings in
                FindPlaces(headings: headings.map { FindPlaces.Heading(page: $0.page, box: Self.rect($0.box)) })
            }
        case .stars:
            let read = starsRead ?? Result { try note.starredPages() }
            starsRead = read
            return read.map { FindPlaces(starredPages: $0) }
        }
    }

    static func rect(_ box: PageRect) -> CGRect {
        CGRect(x: box.x, y: box.y, width: box.width, height: box.height)
    }

    /// Edit › Find: shows the bar and puts the focus in the find field.
    func showFind() {
        if replacing {
            replacing = false
            find()
        }
        findShown = true
        focusRequest += 1
    }

    /// Edit › Find and Replace (#344): the bar with its Replace row, over `boxes`.
    func showReplace(_ boxes: [TextDraft]) {
        replacing = true
        findShown = true
        focusRequest += 1
        refresh(boxes: boxes)
    }

    /// The text boxes changed: an edit, an Undo or a newer copy of the note.
    func refresh(boxes: [TextDraft]) {
        self.boxes = boxes
        if replacing { find() }
    }

    private func findInBoxes(current: Int) {
        found = boxes.flatMap { box in
            TextReplacement.ranges(of: query, in: box.text).indices.map { (box: box, occurrence: $0) }
        }
        let matches = found.map { match in
            let edited = match.box.editing?.box
            let frame = edited.map {
                CGRect(x: $0.left, y: $0.top, width: $0.right - $0.left, height: $0.bottom - $0.top)
            }
            return FindMatch(page: match.box.page, box: frame ?? .null)
        }
        search.show(query, matches, current: current < matches.count ? current : 0)
    }

    /// Whether Replace and Replace All have something to act on, as in TextEdit.
    var hasMatch: Bool { search.current != nil }

    /// Replace: the current match, then the next one.
    func replace(in editor: EditSession) {
        guard replacing, let current = search.current, found.indices.contains(current) else { return }
        let match = found[current]
        let text = TextReplacement.replacing(query, with: replacement, in: match.box.text, occurrence: match.occurrence)
        // A box that would be left empty stays as it is, and the find moves past it.
        let sent = editor.replaceText(of: match.box, with: text)
        boxes = editor.textBoxes()
        // A replacement that holds the query is not found again: the find moves past it.
        let past = sent ? TextReplacement.ranges(of: query, in: replacement).count : 1
        asked += 1
        findInBoxes(current: current + past)
    }

    /// Replace All: one edit for each box that holds the query, which Undo takes back one by one.
    func replaceAll(in editor: EditSession) {
        guard replacing else { return }
        // shortcut: one Undo step per box; group them if Replace All over many boxes is undone often.
        for box in boxes where !TextReplacement.ranges(of: query, in: box.text).isEmpty {
            editor.replaceText(of: box, with: TextReplacement.replacing(query, with: replacement, in: box.text))
        }
        boxes = editor.textBoxes()
        findInBoxes(current: 0)
    }

    func closeFind() {
        findShown = false
        replacing = false
        query = ""
    }

    /// The current match, the times the person asked for a match and the times a newer copy kept one.
    /// The window follows this one value, so a step to the only match shows it again after a scroll
    /// away from it (#900).
    struct ShownMatch: Equatable {
        let match: FindMatch?
        let asked: Int
        let kept: Int
    }
    private var asked = 0
    private var kept = 0
    var shownMatch: ShownMatch { ShownMatch(match: search.currentMatch, asked: asked, kept: kept) }

    func next() {
        search.next()
        asked += 1
    }

    func previous() {
        search.previous()
        asked += 1
    }

    /// The Contact Sheet opened `page`: its first match shows, or the current one when it is there.
    /// A page with no match changes nothing.
    func showMatch(on page: Int) {
        if search.show(page: page) { asked += 1 }
    }

    /// How many results page `page` holds, which its Contact Sheet cell says in words.
    func results(on page: Int) -> Int {
        findShown ? search.matches.count { $0.page == page } : 0
    }

    /// How many of the pages the find looks in could not be read, once the reading ended (#900): a
    /// word of one of them is missing from the result.
    var unreadPages: Int {
        guard !replacing, let index, let note, case .success(let places) = places else { return 0 }
        let unread = index.unread(of: note.pages.count)
        switch scope {
        case .allText: return unread.count
        // The keywords' text is read from the note, not from the handwriting (#359).
        case .keywords: return 0
        case .headings: return unread.intersection(places.headings.map(\.page)).count
        case .stars: return unread.intersection(places.starredPages).count
        }
    }

    /// What the bar says beside the field: the result, and how many pages are missing from it.
    var status: String {
        let result = result
        return result.isEmpty || unreadPages == 0 ? result : Copy.findUnread(result, unreadPages)
    }

    /// The status for a bar too narrow for it, so the missing pages are never what is cut; the
    /// scope is left to the filled filter symbol.
    var shortStatus: String {
        guard unreadPages > 0 else { return status }
        let result = search.current.map { Copy.matchOf($0 + 1, search.matches.count) } ?? Copy.noResults
        return Copy.findUnreadShort(result, unreadPages)
    }

    /// The count, «No results», or how far the reading is.
    private var result: String {
        let query = query.trimmingCharacters(in: .whitespaces)
        if query.isEmpty { return "" }
        if replacing {
            return search.current.map { Copy.matchOfIn($0 + 1, search.matches.count, Copy.textBoxes) }
                ?? Copy.noResultsIn(Copy.textBoxes)
        }
        switch places {
        case .failure: return Copy.findScopeFailed(scope)
        case .success(let places) where !places.holds(scope): return Copy.findScopeEmpty(scope)
        default: break
        }
        // The keywords' text is read from the note, not from the handwriting (#359).
        if scope != .keywords {
            switch indexer.state {
            case .idle: return Copy.readingHandwritingStart
            case .indexing(let done, let count): return Copy.readingHandwriting(done, count)
            case .ready: break
            }
        }
        guard scope != .allText else {
            return search.current.map { Copy.matchOf($0 + 1, search.matches.count) } ?? Copy.noResults
        }
        let place = Copy.findScope(scope)
        guard let current = search.current else { return Copy.noResultsIn(place) }
        return Copy.matchOfIn(current + 1, search.matches.count, place)
    }

    /// The status's tooltip and spoken label: a scope that cannot be read also says the way out,
    /// missing pages say what is not found, and the whole sentence is there when a narrow bar cuts the status (#359).
    var statusHelp: String {
        if case .failure = places, !status.isEmpty { return Copy.findScopeWayOut(status) }
        let result = result
        return result.isEmpty || unreadPages == 0 ? result : Copy.findUnreadHelp(result, unreadPages)
    }

    /// A newer copy of the note arrived (#315): its Headings are read again when next shown, its
    /// changed pages' words are read again, and the find runs again once they are and keeps its
    /// nearest match.
    func refresh(note: NoteFile, changed: Set<Int>?) async {
        self.note = note
        forgetHeadings()
        await indexer.refresh(note: note, changed: changed)
        find()
        if search.current != nil { kept += 1 }
    }

    /// Drops the Headings read from an older copy, before the window shows the newer one.
    func forgetHeadings() {
        headingsRead = nil
        keywordsRead = nil
        starsRead = nil
        pictures = [:]
    }

    /// The note's Headings, read from its footer the first time they are asked for.
    func headings(of note: NoteFile) -> Result<[Heading], NoteFormatError> {
        if let headingsRead { return headingsRead }
        let read = HeadingsList.read(note)
        headingsRead = read
        return read
    }

    /// A Heading's handwriting, drawn the first time a row asks for it.
    func picture(of heading: Heading, in note: NoteFile, draw: (NoteFile, Heading) -> CGImage?) -> CGImage? {
        let key = "\(heading.page) \(heading.box.x) \(heading.box.y)"
        if let picture = pictures[key] { return picture }
        let picture = draw(note, heading)
        pictures[key] = picture
        return picture
    }

    /// The text of the words of `pages` (every page when nil), in reading order; nil while the
    /// indexer runs.
    func text(pages: Set<Int>?) -> String? {
        index.map { ReadingOrder.text($0.textWords(pages: pages)) }
    }
}

extension NoteText {
    /// The words whose middle lies inside `frame` (page pixels) on page `index`, in reading
    /// order; nil while the indexer runs (#323).
    func text(page: Int, in frame: CGRect) -> String? {
        index.map { found in
            ReadingOrder.text(
                found.textWords(pages: [page]).filter { frame.contains(CGPoint(x: $0.box.midX, y: $0.box.midY)) })
        }
    }

    /// The selected elements `items` of page `index` of `note` for a copy or a drag: their ink on
    /// transparent, and their words once they are read (#323).
    func provider(of note: NoteFile, page index: Int, selected items: [Selectable]) -> NSItemProvider {
        let frame = items.map(\.bounds).reduce(CGRect.null) { $0.union($1) }
        return PageExport.selectionProvider(
            note: note, page: index, items: items,
            name: PageExport.selectionName(note: name.isEmpty ? Copy.untitledNote : name, page: index),
            text: text(page: index, in: frame) ?? "")
    }

    /// Page `index` of `note` for a copy or a drag: PNG, PDF and its words once they are read.
    func provider(of note: NoteFile, page index: Int) -> NSItemProvider {
        PageExport.itemProvider(
            note: note, page: index, name: PageExport.name(note: name.isEmpty ? Copy.untitledNote : name, page: index),
            text: text(pages: [index]) ?? "")
    }
}

extension FocusedValues {
    /// The text of the notebook window in front, for Edit › Find and Copy as Text.
    @Entry var noteText: NoteText?
}

/// The find field in the toolbar, the platform's search field where Preview keeps its own (#322,
/// #460): typing finds, Return or Enter go to the next match and with Shift to the previous one
/// each time, as in Safari, Escape ends the find, and Edit › Find puts the focus in it.
struct FindField: View {
    /// The field's width in the toolbar, in points, and the least it narrows to before the toolbar
    /// moves it under its overflow button. The toolbar draws it at this width whatever the window's,
    /// so it is the width that fits beside Share in a window of the default width (#467).
    static let toolbarWidth: CGFloat = 150
    static let toolbarMinWidth: CGFloat = 110

    let text: NoteText
    /// Whether this is the toolbar's field, which tells `text` when it is in the window.
    var inToolbar = false
    /// Gives the keyboard focus back to the pages when Escape ends the find.
    let closed: () -> Void

    var body: some View {
        // The query and the focus request are read here, so a change of either updates the field.
        FindSearchFieldView(
            text: text, query: text.query, focusRequest: text.focusRequest, inToolbar: inToolbar, closed: closed)
    }
}

/// The AppKit search field of `FindField`.
private struct FindSearchFieldView: NSViewRepresentable {
    let text: NoteText
    let query: String
    let focusRequest: Int
    let inToolbar: Bool
    let closed: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeNSView(context: Context) -> FindSearchField {
        let field = FindSearchField()
        if inToolbar {
            field.placed = { [weak text] inWindow in
                // Not during a view update: the bar shows or hides its own field on this.
                Task { @MainActor in text?.toolbarFields += inWindow ? 1 : -1 }
            }
        }
        field.placeholderString = Copy.findInNote
        field.setAccessibilityLabel(Copy.findInNote)
        field.delegate = context.coordinator
        (field.cell as? FindFieldCell)?.editor.step = { [weak coordinator = context.coordinator] backward in
            coordinator?.step(backward: backward)
        }
        // A field made while a find runs takes the focus, as Edit › Find asked before it existed.
        context.coordinator.focusSeen = text.findShown ? focusRequest - 1 : focusRequest
        return field
    }

    func updateNSView(_ field: FindSearchField, context: Context) {
        context.coordinator.parent = self
        // SwiftUI's control size does not reach an AppKit field: the bar's small field matches its
        // small buttons only when it is told. The toolbar's keeps AppKit's size, as the toolbar's
        // large controls would push it under the overflow button.
        let size = Self.appKitSize(context.environment.controlSize)
        if !inToolbar, field.controlSize != size {
            field.controlSize = size
            field.font = .systemFont(ofSize: NSFont.systemFontSize(for: size))
        }
        // A text an input method still composes stays the field's until it is confirmed.
        let composing = (field.currentEditor() as? NSTextView)?.hasMarkedText() == true
        if field.stringValue != query, !composing { field.stringValue = query }
        if focusRequest != context.coordinator.focusSeen {
            context.coordinator.focusSeen = focusRequest
            field.mayFocus = true
            Task { @MainActor in field.window?.makeFirstResponder(field) }
        }
    }

    /// The AppKit control size of a SwiftUI one.
    static func appKitSize(_ size: ControlSize) -> NSControl.ControlSize {
        switch size {
        case .mini: .mini
        case .small: .small
        case .large: .large
        case .extraLarge: .extraLarge
        default: .regular
        }
    }

    final class Coordinator: NSObject, NSSearchFieldDelegate {
        var parent: FindSearchFieldView
        /// The last Edit › Find the field took the focus for.
        var focusSeen = 0

        init(_ parent: FindSearchFieldView) { self.parent = parent }

        func controlTextDidChange(_ notification: Notification) {
            guard let field = notification.object as? NSSearchField else { return }
            // The field's clear button ends the find, as Preview's does.
            if field.stringValue.isEmpty {
                parent.text.closeFind()
            } else {
                parent.text.findShown = true
                parent.text.query = field.stringValue
            }
        }

        func step(backward: Bool) {
            if backward { parent.text.previous() } else { parent.text.next() }
        }

        func control(_ control: NSControl, textView: NSTextView, doCommandBy selector: Selector) -> Bool {
            guard selector == #selector(NSResponder.cancelOperation(_:)) else { return false }
            parent.text.closeFind()
            parent.closed()
            return true
        }
    }
}

/// The find field: a search field drawn by `FindFieldCell`.
final class FindSearchField: NSSearchField {
    /// Told when the field moves into a window (true) or out of one (false).
    var placed: (Bool) -> Void = { _ in }
    private var inWindow = false

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        guard (window != nil) != inWindow else { return }
        inWindow = window != nil
        placed(inWindow)
    }

    /// Whether the field takes the focus: once clicked or asked by Edit › Find, never when the
    /// window opens, where the pages keep it, as Preview's search field waits.
    var mayFocus = false

    override var acceptsFirstResponder: Bool { mayFocus && super.acceptsFirstResponder }

    override func mouseDown(with event: NSEvent) {
        mayFocus = true
        super.mouseDown(with: event)
    }

    override class var cellClass: AnyClass? {
        get { FindFieldCell.self }
        set {}
    }
}

/// The find field's cell, whose editor takes Return and Enter, with or without Shift, before the
/// field ends its editing: `onSubmit` fired only on the first Return after a change.
final class FindFieldCell: NSSearchFieldCell {
    let editor = FindFieldEditor()

    override func fieldEditor(for controlView: NSView) -> NSTextView? { editor }
}

/// The text view that edits the find field.
final class FindFieldEditor: NSTextView {
    /// Return and the keypad's Enter, by key code.
    static let stepKeys: Set<UInt16> = [36, 76]
    /// Goes to the next match, or the previous one when the argument is true.
    var step: (Bool) -> Void = { _ in }

    convenience init() {
        self.init(frame: .zero)
        isFieldEditor = true
    }

    override func keyDown(with event: NSEvent) {
        // A Return that confirms an input method's text stays the input method's.
        guard Self.stepKeys.contains(event.keyCode), !hasMarkedText() else {
            super.keyDown(with: event)
            return
        }
        step(event.modifierFlags.contains(.shift))
    }
}

/// The result of a find, under the toolbar while it runs: the previous and next buttons, the count
/// and Done (#322, #460), and the find field itself while the toolbar's is under its overflow button. The status follows the buttons and takes its own width, so a longer
/// status never moves them.
struct FindBar: View {
    /// The space around the bar's controls, in points, as Safari's find bar.
    static let inset = EdgeInsets(top: 6, leading: 12, bottom: 6, trailing: 12)

    @Bindable var text: NoteText
    /// The note's edits, for the Replace row; nil for a note that cannot be edited.
    var editor: EditSession?
    /// Gives the keyboard focus back to the pages when the bar closes.
    let closed: () -> Void

    /// Between the find and the replace rows.
    private static let rowSpacing: CGFloat = 6

    var body: some View {
        VStack(alignment: .leading, spacing: Self.rowSpacing) {
            findRow
            if text.replacing, let editor { replaceRow(editor) }
        }
        .controlSize(.small)
        .padding(Self.inset)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
        .onExitCommand(perform: close)
        .onChange(of: text.indexer.state) { text.find() }
        .onChange(of: editor?.revision) { refreshBoxes() }
        .onChange(of: editor?.pending) { refreshBoxes() }
        // VoiceOver hears the count as it changes, not each page of the reading.
        .onChange(of: text.status) { _, status in
            if !status.isEmpty, text.replacing || text.index != nil {
                AccessibilityNotification.Announcement(status).post()
            }
        }
    }

    private func refreshBoxes() {
        if text.replacing, let editor { text.refresh(boxes: editor.textBoxes()) }
    }

    private func replaceRow(_ editor: EditSession) -> some View {
        HStack(spacing: 8) {
            TextField(Copy.replaceWith, text: $text.replacement)
                .textFieldStyle(.roundedBorder)
                .frame(width: FindField.toolbarWidth)
                .onSubmit { text.replace(in: editor) }
            Group {
                Button(Copy.replaceMatch) { text.replace(in: editor) }
                Button(Copy.replaceAll) { text.replaceAll(in: editor) }
            }
            .disabled(!text.hasMatch)
        }
        .disabled(!editor.canReplaceText)
    }

    private var findRow: some View {
        HStack(spacing: 8) {
            if !text.fieldInToolbar {
                // As wide as the toolbar's field, narrowing first so the status keeps its words.
                FindField(text: text, closed: closed).frame(
                    minWidth: FindField.toolbarMinWidth, idealWidth: FindField.toolbarWidth,
                    maxWidth: FindField.toolbarWidth)
            }
            ControlGroup {
                Button(Copy.previousMatch, systemImage: "chevron.left") { text.previous() }
                    .help(Copy.previousMatch)
                Button(Copy.nextMatch, systemImage: "chevron.right") { text.next() }
                    .help(Copy.nextMatch)
            }
            .fixedSize()
            .disabled(text.search.matches.isEmpty)
            ViewThatFits(in: .horizontal) {
                statusText(text.status)
                statusText(text.shortStatus)
            }
            .layoutPriority(1)
            Spacer(minLength: 0)
            // What the find looks in, behind the filter symbol Mail's message list uses, filled
            // while it narrows; the status names the scope, so the bar fits a narrow window (#359).
            // A borderless menu draws its glyph as a template, so a tint would not show.
            // Find and Replace looks in the text boxes alone, so it has no other scope to pick.
            if !text.replacing { scopeMenu }
            Button(Copy.done, action: close)
        }
    }

    private func statusText(_ status: String) -> some View {
        Text(status)
            .foregroundStyle(.secondary)
            .monospacedDigit()
            .lineLimit(1)
            .help(text.statusHelp)
            .accessibilityLabel(text.statusHelp)
    }

    private var scopeMenu: some View {
        Menu {
            Picker(Copy.findScope, selection: $text.scope) {
                ForEach(FindScope.allCases, id: \.self) { Text(Copy.findScope($0)).tag($0) }
            }
            .pickerStyle(.inline)
        } label: {
            Label(
                Copy.findScope,
                systemImage: text.scope == .allText
                    ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill")
        }
        .labelStyle(.iconOnly)
        .menuStyle(.borderlessButton)
        .menuIndicator(.hidden)
        .fixedSize()
        .help(Copy.lookIn(text.scope))
        .accessibilityValue(Copy.findScope(text.scope))
    }

    private func close() {
        text.closeFind()
        closed()
    }
}

/// The matches on one page, each a box over its words, the current one stronger, as Preview and
/// Safari mark what they found (#322).
struct FindMarks: View {
    /// The page's index and size in pixels, and its drawn size in points.
    let page: Int
    let pixels: CGSize
    let size: CGSize
    /// How far the marks reach past their words' boxes, in points.
    var outset = Self.outset
    @Environment(NoteText.self) private var text: NoteText?

    /// How far a mark reaches on a page: a recognized word's box can end inside its last letter.
    static let outset: CGFloat = 3
    /// On a Contact Sheet page, so small that more would cover the next word.
    static let gridOutset: CGFloat = 1

    /// The mark of a match whose words' box is `box` in page pixels, on a page drawn at `scale`
    /// points a pixel.
    static func mark(_ box: CGRect, scale: CGFloat, outset: CGFloat = Self.outset) -> CGRect {
        let reach = CGRect(
            x: box.minX * scale, y: box.minY * scale, width: box.width * scale, height: box.height * scale
        ).insetBy(dx: -outset, dy: -outset)
        // Whole points, outward: a box a reading moved by a fraction of a pixel draws the same
        // antialiased edge (the renders moved a mark by a pixel between runs, #472).
        let low = CGPoint(x: reach.minX.rounded(.down), y: reach.minY.rounded(.down))
        let high = CGPoint(x: reach.maxX.rounded(.up), y: reach.maxY.rounded(.up))
        return CGRect(x: low.x, y: low.y, width: high.x - low.x, height: high.y - low.y)
    }

    var body: some View {
        if let text, text.findShown {
            let scale = pixels.width > 0 ? size.width / pixels.width : 0
            let current = text.search.currentMatch
            ZStack(alignment: .topLeading) {
                ForEach(Array(text.search.matches.enumerated()), id: \.offset) { _, match in
                    // A typed keyword has no ink to mark: its page shows, with no box (#359).
                    if match.page == page, !match.box.isNull {
                        let box = Self.mark(match.box, scale: scale, outset: outset)
                        let isCurrent = match == current
                        RoundedRectangle(cornerRadius: 2)
                            .fill(Color(nsColor: .findHighlightColor).opacity(isCurrent ? 0.55 : 0.3))
                            .overlay {
                                if isCurrent {
                                    // The page is paper in light and dark mode, so the outline stays dark.
                                    RoundedRectangle(cornerRadius: 2).strokeBorder(
                                        .black.opacity(0.6), lineWidth: 1.5)
                                }
                            }
                            .frame(width: box.width, height: box.height)
                            .offset(x: box.minX, y: box.minY)
                    }
                }
            }
            .frame(width: size.width, height: size.height, alignment: .topLeading)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }
}

/// Keeps the notebook window on the find's current match (#900), as Find Next and Previous move
/// through the note, and opens a page of the Contact Sheet at its match.
struct ShowsMatch: ViewModifier {
    let viewer: PageViewer
    @Binding var navigator: PageNavigator
    @Environment(NoteText.self) private var text: NoteText?
    /// The `asked` a match was last shown for: the words may come after the question.
    @State private var answered = 0

    func body(content: Content) -> some View {
        content
            .onChange(of: text?.shownMatch) { old, shown in
                guard let shown, let match = shown.match else { return }
                // A newer copy of the note scrolls to the match it kept, as on a page read again, but
                // moves no one from another page or from an edit in progress, as in Preview.
                let waits = shown.asked != answered || match.page == navigator.index
                guard shown.asked != old?.asked || waits && !viewer.holdsEdit else { return }
                answered = shown.asked
                show(match)
            }
            // By Return, a click or the View menu. A box being typed or placed as the page opens keeps
            // the place it opened at.
            .onChange(of: viewer.layout) { _, layout in
                guard layout == .scroll, viewer.textDraft == nil, viewer.pictureDraft == nil,
                    let index = navigator.index
                else { return }
                text?.showMatch(on: index)
            }
    }

    /// Goes to the match's page, and scrolls to its ink where the page is larger than the window; a
    /// typed keyword has no ink, so its page alone shows (#359).
    private func show(_ match: FindMatch) {
        if !match.box.isNull {
            viewer.reveal(match.box, on: match.page, turning: match.page != navigator.index)
        }
        navigator.show(match.page)
    }
}

/// Edit › Find, Find Next and Find Previous, with the Mac's keys, for the notebook window in
/// front (#322).
struct FindCommands: View {
    @FocusedValue(\.noteText) private var text
    @FocusedValue(\.editSession) private var editor

    var body: some View {
        Menu(Copy.findMenu) {
            Button(Copy.findItem) { text?.showFind() }
                .keyboardShortcut(MenuKey.find)
            Button(Copy.findAndReplaceItem) {
                if let editor { text?.showReplace(editor.textBoxes()) }
            }
            .keyboardShortcut(MenuKey.findAndReplace)
            .disabled(editor == nil)
            Button(Copy.findNext) { text?.next() }
                .keyboardShortcut(MenuKey.findNext)
                .disabled(text?.search.matches.isEmpty != false)
            Button(Copy.findPrevious) { text?.previous() }
                .keyboardShortcut(MenuKey.findPrevious)
                .disabled(text?.search.matches.isEmpty != false)
        }
        .disabled(text == nil)
    }
}

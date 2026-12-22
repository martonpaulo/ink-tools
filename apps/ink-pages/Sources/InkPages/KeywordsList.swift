import InkPagesKit
import NoteFormat
import SwiftUI

/// The note's keywords by page, as the Finder lists a file's tags (#346): choosing one goes to its
/// page, Delete or the row's menu removes it, and the field below adds one to the page in view.
/// An edit shows at once and goes to the tablet in the background.
struct KeywordsList: View {
    /// The space between the add field and its caption, in points.
    static let fieldSpacing: CGFloat = 4

    let note: NoteFile
    /// The edits of a note opened from the tablet; nil lists the keywords read-only.
    let editor: EditSession?
    /// Where the note lives: what an empty list offers.
    let place: NotePlace
    @Binding var navigator: PageNavigator
    /// Shows a chosen keyword's lassoed box on a zoomed page.
    let viewer: PageViewer
    /// Gives the keyboard focus back to the pages after an add. Choosing a keyword keeps the focus
    /// on the list, so Delete removes that keyword, never the page's selection.
    let chosen: () -> Void
    @State private var selected: KeywordPlace?
    @State private var draft = ""
    @State private var refusal: KeywordRefusal?

    var body: some View {
        VStack(spacing: 0) {
            list
            if let editor { addField(editor) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        // The sidebar's text tokens, so a dark render draws it light (#420).
        .foregroundStyle(Tokens.sidebarText, Tokens.sidebarSecondaryText)
        .accessibilityLabel(Copy.keywords)
    }

    @ViewBuilder private var list: some View {
        switch Self.read(note) {
        case .failure(let error):
            StateView(.keywordsFailed(error.description))
        case .success(let read):
            let shown = editor?.keywords(read) ?? read.map { ShownKeyword(keyword: $0, onItsWay: false) }
            if shown.isEmpty {
                StateView(.noKeywords(at: place))
            } else {
                rows(KeywordPlace.places(of: shown))
            }
        }
    }

    private func rows(_ places: [KeywordPlace]) -> some View {
        List(selection: selection) {
            ForEach(Dictionary(grouping: places, by: \.page).keys.sorted(), id: \.self) { page in
                Section(Copy.keywordsPage(page + 1)) {
                    ForEach(places.filter { $0.page == page }) { place in
                        KeywordRow(place: place, count: navigator.pageCount)
                            .tag(place)
                            .contextMenu {
                                if let editor {
                                    Button(Copy.removeKeyword, role: .destructive) { remove(place, editor) }
                                        .disabled(!editor.canEdit)
                                }
                            }
                    }
                }
            }
        }
        .onDeleteCommand {
            guard let selected else { return }
            if place.refusal != nil { viewer.readOnlyNotice = true }
            if let editor { remove(selected, editor) }
        }
    }

    private var selection: Binding<KeywordPlace?> {
        Binding(
            get: { selected },
            set: { place in
                selected = place
                guard let place else { return }
                // A lassoed keyword shows its box too, as a zoomed page may not (#346).
                if let box = place.box {
                    let rect = CGRect(x: box.x, y: box.y, width: box.width, height: box.height)
                    viewer.reveal(rect, on: place.page, turning: place.page != navigator.index)
                }
                navigator.show(place.page)
            })
    }

    private func addField(_ editor: EditSession) -> some View {
        let page = navigator.index
        let prompt: String = page.map { Copy.addKeywordPrompt($0 + 1) } ?? Copy.addKeyword
        let help: String = page.map { Copy.addKeywordHelp($0 + 1) } ?? Copy.addKeyword
        return VStack(alignment: .leading, spacing: Self.fieldSpacing) {
            TextField(prompt, text: $draft)
                .textFieldStyle(.roundedBorder)
                .onSubmit { add(editor, to: page) }
                .onChange(of: draft) { refusal = nil }
                .help(help)
                .disabled(page == nil || !editor.canEdit)
            if let refused = refusal {
                Label(Copy.refusal(refused) as String, systemImage: "exclamationmark.triangle")
                    .font(.caption)
                    .fixedSize(horizontal: false, vertical: true)
            } else if !editor.canEdit {
                Text(editor.noteGone ? Copy.notOnTablet : Copy.keywordsWaitForRestore)
                    .font(.caption)
                    .foregroundStyle(Tokens.sidebarText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(8)
    }

    private func add(_ editor: EditSession, to page: Int?) {
        guard let page else { return }
        if let refused = KeywordText.refusal(draft) {
            refusal = refused
            AccessibilityNotification.Announcement(Copy.refusal(refused)).post()
            return
        }
        if editor.insertKeyword(page: page, text: KeywordText.cleaned(draft)) {
            draft = ""
            chosen()
        }
    }

    private func remove(_ place: KeywordPlace, _ editor: EditSession) {
        if editor.removeKeyword(page: place.page, index: place.index, text: place.text) { selected = nil }
    }

    static func read(_ note: NoteFile) -> Result<[Keyword], NoteFormatError> {
        do {
            return .success(try note.keywords())
        } catch let error as NoteFormatError {
            return .failure(error)
        } catch {
            return .failure(.badKeyword(String(describing: error)))
        }
    }
}

/// One keyword's row: its text in the label colour of the row's state, and a mark while it is on
/// its way to the tablet.
private struct KeywordRow: View {
    let place: KeywordPlace
    let count: Int
    /// The space between a keyword and its mark, in points, as a Heading's row has.
    static let spacing: CGFloat = 6

    @Environment(\.backgroundProminence) private var prominence

    var body: some View {
        HStack(spacing: Self.spacing) {
            Text(place.text)
                .lineLimit(1)
                .help(place.text)
                .foregroundStyle(
                    place.onItsWay
                        ? Tokens.sidebarSecondaryText(on: prominence) : Tokens.sidebarText(on: prominence))
            Spacer(minLength: 0)
            if place.onItsWay {
                Image(systemName: "arrow.up.circle")
                    .foregroundStyle(Tokens.sidebarSecondaryText(on: prominence))
                    .help(Copy.keywordOnItsWay)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            place.onItsWay
                ? Copy.keywordOnItsWayLabel(place.text, place.page + 1, count)
                : Copy.keywordLabel(place.text, place.page + 1, count))
    }
}

/// A keyword as the list shows it: read from the note, or an add still on its way to the tablet.
nonisolated struct ShownKeyword: Equatable {
    let keyword: Keyword
    let onItsWay: Bool
}

/// A keyword by its page and its index among the page's keywords, from 0, in the order the list
/// shows them.
nonisolated struct KeywordPlace: Hashable, Identifiable {
    let page: Int
    let index: Int
    let text: String
    let onItsWay: Bool
    /// The lassoed ink's box in page pixels; nil for a keyword typed with no place.
    let box: PageRect?

    var id: Self { self }

    static func places(of keywords: [ShownKeyword]) -> [KeywordPlace] {
        var counts: [Int: Int] = [:]
        return keywords.map { shown in
            let page = shown.keyword.page
            let index = counts[page, default: 0]
            counts[page] = index + 1
            return KeywordPlace(
                page: page, index: index, text: shown.keyword.text, onItsWay: shown.onItsWay, box: shown.keyword.box)
        }
    }
}

extension EditSession {
    /// Adds a typed keyword to `page`: listed at once, sent in the background; Undo takes the page
    /// back from the backup kept before the send (#346).
    @discardableResult
    func insertKeyword(page: Int, text: String) -> Bool {
        record(.insertKeyword(page: page, text: text))
    }

    /// Removes `page`'s keyword `index`, from 0 in the list's order: gone from the list at once, sent
    /// in the background; Undo puts it back, its lassoed place too, from the backup (#346).
    @discardableResult
    func removeKeyword(page: Int, index: Int, text: String) -> Bool {
        record(.removeKeyword(page: page, index: index, text: text))
    }

    /// `read`, the keywords of the shown note, with every keyword edit on its way.
    func keywords(_ read: [Keyword]) -> [ShownKeyword] {
        Self.keywords(read, pending: drawnEdits.map(\.edit))
    }

    /// `read` with `edits` applied in order: an added keyword goes last on its page, as a typed
    /// keyword with no box, marked on its way; a removal takes out the page's keyword at its index.
    nonisolated static func keywords(_ read: [Keyword], pending edits: [NoteEdit]) -> [ShownKeyword] {
        edits.reduce(read.map { ShownKeyword(keyword: $0, onItsWay: false) }) { list, edit in
            var changed = list
            switch edit {
            case .insertKeyword(let page, let text):
                let place = changed.lastIndex { $0.keyword.page <= page }.map { $0 + 1 } ?? 0
                changed.insert(
                    ShownKeyword(keyword: Keyword(page: page, text: text, box: nil), onItsWay: true), at: place)
            case .removeKeyword(let page, let index, _):
                let onPage = changed.indices.filter { changed[$0].keyword.page == page }
                if onPage.indices.contains(index) { changed.remove(at: onPage[index]) }
            default:
                break
            }
            return changed
        }
    }
}

/// The scroll's least move that shows a chosen keyword's box (#346) or the find's current match (#900)
/// on its page; on another page, from that page's top, where choosing it turned the scroll. A box in
/// view does not move.
struct KeywordReveal: View {
    /// The page's index and size in pixels, and its drawn size in points.
    let page: PageImages.PageSize
    let size: CGSize
    let viewer: PageViewer

    var body: some View {
        if let reveal = viewer.reveal, reveal.page == page.index, page.pixels.width > 0 {
            let box = Self.points(reveal.box, scale: size.width / page.pixels.width)
            RevealInScroll.over(
                box, key: reveal.serial, first: CGRect(origin: .zero, size: box.size),
                isDue: { viewer.takeReveal(reveal) }, reveal: { viewer.scrollTarget = $0 })
        }
    }

    /// A box in page pixels, in the points of a page drawn at `scale` points a pixel.
    static func points(_ box: CGRect, scale: CGFloat) -> CGRect {
        CGRect(x: box.minX * scale, y: box.minY * scale, width: box.width * scale, height: box.height * scale)
    }
}

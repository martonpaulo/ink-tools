import InkPagesKit
import NoteFormat
import SwiftUI

/// How one notebook window shows its pages (#319): one scroll of every page, or a grid of every
/// page, and the zoom of the scroll. The View menu and the toolbar change it; the window sets the
/// space the pages fit in and the current page's size, which the zoom steps start from.
@Observable
final class PageViewer {
    enum Layout: Hashable {
        /// Every page, one below the other, as Preview's Continuous Scroll.
        case scroll
        /// Every page as a grid of thumbnails, as Preview's Contact Sheet.
        case grid
    }

    /// How a drag selects on a page, as Preview's Rectangular and Lasso Selection (#324).
    enum SelectionTool: Hashable {
        case rectangle, lasso
    }

    var layout: Layout {
        didSet {
            if layout != .scroll {
                // The grid shows whole pages; a new scroll must not show an old box again.
                reveal = nil
                waitingReveal = nil
                shapeTool = nil
                endText()
                commitPicture()
            }
        }
    }
    var zoom: PageZoom
    /// Picking a selection tool puts away a shape that waits for its drag (#350).
    var tool: SelectionTool = .rectangle {
        didSet {
            shapeTool = nil
            endText()
            commitPicture()
        }
    }
    /// The selection tool the toolbar and the Tools menu show as on: none while a shape waits or
    /// the Text tool is on.
    var shownTool: SelectionTool? {
        get { shapeTool == nil && !textTool ? tool : nil }
        set { if let newValue { tool = newValue } }
    }
    /// The shape Insert › Shape waits to draw by a drag on the page, until it is drawn or Escape
    /// (#350); only in Continuous Scroll, where a page takes a drag.
    var shapeTool: ShapeKind? {
        didSet {
            if shapeTool != nil {
                selection.clear()
                endText()
                commitPicture()
            }
        }
    }
    /// The Style inspector beside the pages (#510): View › Show Style.
    var styleShown = false
    /// Get Info's popover (#468): the toolbar's Get Info button or Tools › Show Inspector.
    var infoShown = false {
        didSet { if !infoShown { infoFromButton = false } }
    }
    /// Whether the toolbar's Get Info button opened the popover, which then points at it; else it
    /// hangs from the window's top right, as the button is out of the default toolbar (#698).
    private(set) var infoFromButton = false

    /// The toolbar's Get Info button: opens the popover at the button, or closes it.
    func toggleInfoFromButton() {
        infoFromButton = !infoShown
        infoShown.toggle()
    }

    /// Whether Get Info shows at one place: at the button, or from the window's top right; closing
    /// either closes Get Info.
    func infoPopover(fromButton: Bool) -> Binding<Bool> {
        Binding(
            get: { self.infoShown && self.infoFromButton == fromButton },
            set: { shown in if !shown { self.infoShown = false } })
    }
    /// The Text tool (#509): while it is on, a click on a page opens a text box there and a drag
    /// sets its width; it stays on for the next box until another tool is picked. Turning it off
    /// commits the box being typed.
    var textTool = false {
        didSet {
            guard textTool != oldValue else { return }
            if textTool {
                layout = .scroll
                shapeTool = nil
                selection.clear()
                commitPicture()
            } else {
                commitText()
            }
        }
    }
    /// The text box being typed on a page, by the Text tool or a double-click on a text box (#509).
    var textDraft: TextDraft? {
        // Typing more asks for another try; Escape drops only a box shown as not sent.
        didSet { if textDraft != oldValue { textNotSent = false } }
    }
    /// The open text box could not be sent as it is, so Escape drops it, also once the bar that
    /// said so was dismissed (#896).
    private(set) var textNotSent = false
    /// An edit was tried on a read-only note: the bar says why until dismissed (#896).
    var readOnlyNotice: Bool {
        get { readOnlyAttempts > 0 }
        set { readOnlyAttempts = newValue ? readOnlyAttempts + 1 : 0 }
    }
    /// The edits tried since the bar was last dismissed, so VoiceOver hears the reason each time.
    private(set) var readOnlyAttempts = 0
    /// The picture placed on a page and sized in place before it is sent (#511): Insert › Picture…,
    /// Insert › Screenshot, a drop and a paste open it; Return, Insert, a click outside it or another
    /// tool sends it at the box shown, Escape drops it.
    var pictureDraft: (draft: PictureDraft, picture: PictureImport)?
    /// The edits of the window's note, which a typed text box is sent through; nil for a note
    /// opened from a file. The window sets it when it opens.
    @ObservationIgnored weak var editor: EditSession?
    /// The elements selected on one page: read-only, the base the edits build on (#324). A new
    /// selection ends crop mode and drops its unapplied box (#355).
    var selection = PageSelection() {
        didSet { if selection != oldValue { crop = nil } }
    }
    /// The image in crop mode, with the part its handles keep (#355); nil outside it.
    var crop: PictureCrop?
    /// Whether the person has a text box, a picture or a selection open on a page, which the scroll
    /// leaves only when asked (#900).
    var holdsEdit: Bool { textDraft != nil || pictureDraft != nil || !selection.isEmpty }
    /// The pointer over a page, in that page's pixels, where Paste puts elements (#327); nil when
    /// it is over none. Read only by a paste, so its moves redraw nothing.
    @ObservationIgnored var pointer: (page: Int, point: CGPoint)?
    /// The space a page is fitted in, in points, without the margin around it.
    var viewport: CGSize = .zero
    /// The current page's size in pixels.
    var page: CGSize = .zero
    var scale: CGFloat = 1
    /// A content offset the page keys ask the scroll to move to, when a page is larger than the
    /// window; the scroll takes it and sets it back to `nil`.
    var scrollTarget: CGPoint?
    /// The box the scroll shows, in page pixels: a chosen keyword's lasso (#346) or the find's current
    /// match (#900). `serial` counts the choices, so choosing the same one again shows it again.
    struct Reveal: Equatable {
        let page: Int
        let box: CGRect
        let serial: Int
    }
    var reveal: Reveal?
    /// The serial of the last reveal the scroll made: SwiftUI makes a page's view again once the page is
    /// drawn, and that view must not take back a reader who scrolled on (#951).
    @ObservationIgnored private var revealed = 0
    /// A reveal on another page, waiting for the scroll to turn there first.
    @ObservationIgnored private var waitingReveal: Reveal?
    /// The scroll's content offset, visible size and content size, as the scroll reports them.
    var offset: CGPoint = .zero
    var visible: CGSize = .zero
    var content: CGSize = .zero
    /// The pages on screen, as the scroll reports them, from 0.
    var pagesInView: Set<Int> = []
    /// How many pages one row of the grid holds, for the Up and Down arrows there.
    var gridColumns = 1
    /// Whether the pages hold the keyboard focus, which the page keys, Select All and Escape need;
    /// the window gives it to them when it opens. The window sets it from its own focus state, which
    /// no other view can read, so a test waits on it before a key (#495).
    var pagesFocused = false
    /// Whether a size handle of a crop or of a placed picture has the keys (`HandleKeys`).
    var handleFocused = false
    /// Counts the presses on a page that ask for the focus, which only the window can move (#940).
    private(set) var keyRequests = 0

    /// A press on a page gives it the keys, from a find field or the page list; a size handle and
    /// the typed text box keep theirs.
    func takeKeys() {
        if !pagesFocused, textDraft == nil, crop == nil, pictureDraft == nil { keyRequests += 1 }
    }

    /// How far an arrow key scrolls, in points, as a line of text in a Mac document.
    static let line: CGFloat = 40

    /// A note opens at Zoom to Width, its page as wide as the window (#458).
    init(layout: Layout = .scroll, zoom: PageZoom = .fitWidth) {
        self.layout = layout
        self.zoom = zoom
    }

    /// The magnification the current page shows at, 1 being Actual Size.
    var magnification: Double { zoom.magnification(of: page, in: viewport, scale: scale) }

    /// The zoom Zoom In gives, or `nil` when the grid shows or the zoom is at its largest.
    var zoomedIn: PageZoom? {
        layout == .scroll ? zoom.zoomedIn(page: page, viewport: viewport, scale: scale) : nil
    }

    /// The zoom Zoom Out gives, or `nil` when the grid shows or the zoom is at its smallest.
    var zoomedOut: PageZoom? {
        layout == .scroll ? zoom.zoomedOut(page: page, viewport: viewport, scale: scale) : nil
    }

    /// The content offset a page key scrolls to instead of turning the page, when the current
    /// page is taller or wider than the window, as Preview scrolls a zoomed page; `nil` when the
    /// key turns the page. Home and End always turn it.
    func scroll(for key: KeyEquivalent) -> CGPoint? {
        guard layout == .scroll else { return nil }
        let size = zoom.size(of: page, in: viewport, scale: scale)
        let tall = size.height > viewport.height
        let wide = size.width > viewport.width
        let screen = max(visible.height - Self.line, Self.line)
        var target = offset
        switch key {
        case .upArrow where tall: target.y -= Self.line
        case .downArrow where tall: target.y += Self.line
        case .pageUp where tall: target.y -= screen
        case .pageDown where tall: target.y += screen
        case .leftArrow where wide: target.x -= Self.line
        case .rightArrow where wide: target.x += Self.line
        default: return nil
        }
        target.x = min(max(target.x, 0), max(content.width - visible.width, 0))
        target.y = min(max(target.y, 0), max(content.height - visible.height, 0))
        return target
    }

    /// The columns an adaptive grid lays out in `width`: as many cells `cell` wide as fit with
    /// `spacing` between them and around them, at least one.
    static func gridColumns(width: CGFloat, cell: CGFloat, spacing: CGFloat) -> Int {
        max(Int((width - spacing) / (cell + spacing)), 1)
    }

    /// A change of the selection was asked for: on a note that takes no edit, the bar says why (#896).
    func refuseChange(at place: NotePlace) {
        if place.refusal != nil, !selection.isEmpty { readOnlyNotice = true }
    }

    /// The selected elements of page `current` when any are selected there and its elements are
    /// read (#323); a selection on another page is not the one in view, so it is not copied.
    func selected(in pages: PageImages, on current: Int?) -> (page: Int, items: [Selectable])? {
        guard let page = selection.page, page == current, !selection.isEmpty, let all = pages.selectable(page)
        else { return nil }
        return (page, all.filter { selection.ids.contains($0.id) })
    }

    /// Sends the text box being typed and closes it (#509); an empty or unchanged box closes and
    /// sends nothing. A box the note cannot take stays open with its text, and the refusal says so.
    func commitText() {
        guard let draft = textDraft else { return }
        guard !draft.isEmpty, draft.isChanged else {
            textDraft = nil
            return
        }
        // Markdown typed in a new box becomes its styled boxes and Headings (#404).
        if sent(or: Copy.textBoxNotSent, { $0.commitMarkdown(draft) ?? $0.commit(draft) }) {
            textDraft = nil
        } else {
            textNotSent = true
        }
    }

    /// Runs `send`; when the note does not take it, the bar keeps the reason `send` gave, else
    /// says `general` (#896).
    private func sent(or general: String, _ send: (EditSession) -> Bool) -> Bool {
        guard let editor else { return false }
        let before = editor.refusal
        editor.refusal = nil
        if send(editor) {
            editor.refusal = editor.refusal ?? before
            return true
        }
        editor.refusal = editor.refusal ?? general
        return false
    }

    /// Closes the text box being typed and sends nothing.
    func cancelText() {
        textDraft = nil
    }

    /// Escape in the text box being typed: an empty box is cancelled, a box with text is sent, and
    /// one that could not be sent is dropped.
    func escapeText() {
        if textDraft?.isEmpty == true || textNotSent {
            cancelText()
        } else {
            commitText()
        }
    }

    /// Insert › Text Box and the toolbar's Text tool (#509): the tool on, and a new box in the middle
    /// of `page`, the page in view, ready for typing.
    func startText(page: Int, editor: EditSession) {
        guard editor.canEdit else { return }
        self.editor = editor
        textTool = true
        commitText()
        let size = editor.pageSize(page)
        let pageSize = CGSize(width: size.width, height: size.height)
        let width = (pageSize.width * TextBoxPlacement.widthShare).rounded()
        textDraft = TextDraft.at(
            CGPoint(x: (pageSize.width - width) / 2, y: pageSize.height / 2), page: page, pageSize: pageSize,
            fontSize: TextBoxSizes.defaultSize)
    }

    /// Ends the Text tool and commits its box, for another tool.
    private func endText() {
        textTool = false
        commitText()
    }

    /// A click on `point` of `page`, or a drag from it to `dragTo`, in page pixels, while the Text
    /// tool is on or a text box is open (#509). A click outside the open box commits it and does
    /// nothing else; with the tool on and no box open, it opens one there. Returns whether the
    /// click was the Text tool's, so the page's selection leaves it alone.
    @discardableResult
    func textClick(page: Int, at point: CGPoint, dragTo: CGPoint? = nil, pageSize: CGSize) -> Bool {
        if textDraft != nil {
            commitText()
            return true
        }
        guard textTool, editor?.canEdit == true else { return false }
        textDraft = TextDraft.at(
            point, page: page, pageSize: pageSize, dragTo: dragTo, fontSize: TextBoxSizes.defaultSize)
        return true
    }

    /// Places `picture` on `page` around `centre`, in page pixels, or in the page's middle (#511),
    /// at the default width, ready to size in place. A picture already placed is sent first, on its
    /// own page, and a text box being typed too.
    func placePicture(_ picture: PictureImport, page: Int, centre: CGPoint?, editor: EditSession) {
        guard editor.canEdit else { return }
        self.editor = editor
        commitPicture()
        textTool = false
        commitText()
        shapeTool = nil
        layout = .scroll
        selection.clear()
        let size = editor.pageSize(page)
        let pageSize = CGSize(width: size.width, height: size.height)
        pictureDraft = (
            PictureDraft.at(
                centre ?? CGPoint(x: pageSize.width / 2, y: pageSize.height / 2), page: page,
                pixels: CGSize(width: picture.image.width, height: picture.image.height), pageSize: pageSize),
            picture
        )
    }

    /// Sends the placed picture at the box shown and closes it (#511): one insert, drawn at once and
    /// sent in the background, one undo step. A picture the note cannot take stays placed, and the
    /// refusal says so.
    func commitPicture() {
        guard let (draft, picture) = pictureDraft else { return }
        if sent(
            or: Copy.pictureNotSent,
            { $0.insertPicture(page: draft.page, file: picture.file, rect: draft.box, image: picture.image) })
        {
            pictureDraft = nil
        }
    }

    /// Drops the placed picture and sends nothing.
    func cancelPicture() {
        pictureDraft = nil
    }

    /// Pages were added, removed or moved from `older` to `pages`' note: the open text box and the
    /// placed picture go with their page, or to the nearest one when it is gone, so nothing typed is
    /// lost (#895). A crop ends, and the pointer names no page until it moves again.
    func follow(from older: NoteFile, to pages: PageImages) {
        crop = nil
        pointer = nil
        let last = pages.note.pages.count - 1
        guard last >= 0 else {
            (textDraft, pictureDraft) = (nil, nil)
            return
        }
        if let draft = textDraft {
            let nearest = min(draft.page, last)
            let kept = NoteDiff.place(of: draft.page, in: older, after: pages.note).map(draft.following)
            textDraft = kept ?? draft.rescued(to: nearest, pageSize: pages.size(of: nearest))
        }
        if let (draft, picture) = pictureDraft {
            let page = NoteDiff.place(of: draft.page, in: older, after: pages.note) ?? min(draft.page, last)
            pictureDraft = (draft.following(to: page, pageSize: pages.size(of: page)), picture)
        }
    }

    /// Shows `box`, in page pixels, on `page` at the scroll's least move (#346). With `turning`, the
    /// page is not the one in view, so the box waits until the scroll has turned there (`turned`), and
    /// the move starts from that page's top. The grid shows whole pages, so there it does nothing.
    func reveal(_ box: CGRect, on page: Int, turning: Bool) {
        guard layout == .scroll else { return }
        let last = max(revealed, reveal?.serial ?? 0, waitingReveal?.serial ?? 0)
        let next = Reveal(page: page, box: box, serial: last + 1)
        if turning { waitingReveal = next } else { reveal = next }
    }

    /// True once for each reveal, for the view that shows it.
    func takeReveal(_ reveal: Reveal) -> Bool {
        guard reveal.serial > revealed else { return false }
        revealed = reveal.serial
        return true
    }

    /// The scroll turned to `page`: a box waiting for that page shows now, and any other is dropped.
    func turned(to page: Int) {
        if let waiting = waitingReveal, waiting.page == page { reveal = waiting }
        waitingReveal = nil
    }

    /// Sets `zoom` from the View menu, which shows the pages if the grid is in front.
    func show(_ zoom: PageZoom) {
        layout = .scroll
        self.zoom = zoom
    }
}

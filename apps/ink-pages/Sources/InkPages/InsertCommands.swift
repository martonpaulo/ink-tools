import AppKit
import InkPagesKit
import SwiftUI

/// The Insert menu, as Pages holds one: a picture from a file or the screen, a text box typed in
/// place (#264, #509), the date and time (#354) and a shape drawn by a drag on the page (#350).
struct InsertCommands: View {
    @WhyOff private var whyOff
    @FocusedValue(\.pageViewer) private var viewer: PageViewer?
    @FocusedValue(\.editSession) private var editor
    @FocusedValue(\.pageNavigator) private var navigator

    var body: some View {
        let page = navigator?.wrappedValue.index
        let ready = editor?.canEdit == true && page != nil
        Group {
            Button(Copy.insertPictureEllipsis) {
                guard let editor, let viewer, let page else { return }
                InsertActions.choosePicture(editor: editor, viewer: viewer, page: page)
            }
            .keyboardShortcut(MenuKey.insertPicture)
            Button(Copy.insertScreenshot) {
                guard let editor, let viewer, let page else { return }
                InsertActions.screenshot(editor: editor, viewer: viewer, page: page)
            }
            Divider()
            Button(Copy.insertTextBox) {
                guard let editor, let page else { return }
                viewer?.startText(page: page, editor: editor)
            }
            .keyboardShortcut(MenuKey.insertTextBox)
            // As a pasted text: a text box in the page's middle, drawn at once and sent (#354).
            Button(Copy.insertDateAndTime) {
                guard let editor, let page else { return }
                // A refused insert beeps, as a refused key does.
                if !editor.pasteText(DateText.text(.now), page: page) { NSSound.beep() }
            }
            Menu(Copy.insertShape) {
                ForEach(ShapeKind.allCases, id: \.self) { kind in
                    Button(Copy.shapeName(kind), systemImage: kind.symbol) {
                        viewer?.layout = .scroll
                        viewer?.shapeTool = kind
                    }
                }
            }
        }
        .disabled(!ready)
        .help(whyOff ?? "")
    }
}

/// Edit › Edit Text Box: the one selected text box, made on the tablet or on the Mac, opened in
/// place with its text and font size (#264, #509); a double-click on a text box opens it too.
struct EditTextBoxCommand: View {
    @FocusedValue(\.pageViewer) private var viewer: PageViewer?
    @FocusedValue(\.editSession) private var editor
    @FocusedValue(\.pageImages) private var pages

    var body: some View {
        // The selection's own page: a text box opens wherever it is selected.
        let selected = pages.flatMap { pages in viewer.flatMap { $0.selected(in: pages, on: $0.selection.page) } }
        let textBox = selected.flatMap { editor?.textDraft($0.items, page: $0.page) }
        Button(Copy.editTextBox) { viewer?.textDraft = textBox }
            .disabled(textBox == nil)
            .help(textBox == nil ? Copy.editTextBoxHelp : "")
    }
}

extension ShapeKind {
    /// The shape's symbol in Insert › Shape and its hint bar.
    var symbol: String {
        switch self {
        case .line: "line.diagonal"
        case .arrow: "arrow.up.right"
        case .rectangle: "rectangle"
        case .roundedRectangle: "app"
        case .ellipse: "oval"
        case .triangle: "triangle"
        case .diamond: "diamond"
        }
    }
}

extension View {
    /// Return puts the shape Insert › Shape waits with in the middle of `page`, with no drag (#350).
    func shapeReturn(viewer: PageViewer, editor: EditSession?, page index: Int?) -> some View {
        onKeyPress(ModeKeys.placeShape) {
            guard let kind = viewer.shapeTool, let editor, editor.canEdit, let index else { return .ignored }
            let size = editor.pageSize(index)
            let page = CGSize(width: size.width, height: size.height)
            editor.insertShape(
                page: index,
                shape: ShapeDrawing.shape(kind, centredOn: CGPoint(x: page.width / 2, y: page.height / 2), page: page))
            viewer.shapeTool = nil
            return .handled
        }
    }
}

/// The steps that bring a picture or a text into an insert (#264).
enum InsertActions {
    /// The system's screenshot tool: `-i` lets the person pick the part of the screen.
    static let screenshotTool = URL(filePath: "/usr/sbin/screencapture")

    /// File chooser: a PNG, a JPEG or a PDF's first page.
    static func choosePicture(editor: EditSession, viewer: PageViewer, page: Int) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = PictureImport.types
        panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        request(editor: editor, viewer: viewer, page: page, centre: nil) { try PictureImport.image(at: url) }
    }

    /// Replace Image…: a PNG, a JPEG or a PDF's first page, in Manta greys as an insert is, put in
    /// the place of the one selected image `item` of `page`, filling its frame (#358).
    static func chooseReplacement(for item: Selectable, editor: EditSession, page: Int) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = PictureImport.types
        panel.allowsMultipleSelection = false
        panel.message = Copy.replaceImagePanel
        panel.prompt = Copy.replace
        guard panel.runModal() == .OK, let url = panel.url else { return }
        let image: PictureEdit
        do {
            image = try PictureImport.greys(of: try PictureImport.image(at: url), photo: true)
        } catch {
            editor.refusal = Copy.imageFailed(error)
            return
        }
        Task { await editor.edit([item], page: page, .replace(image)) }
    }

    /// The system's interactive screenshot of a part of the screen, as Insert › Screenshot.
    static func screenshot(editor: EditSession, viewer: PageViewer, page: Int) {
        let file = FileManager.default.temporaryDirectory.appending(path: "screenshot-\(UUID().uuidString).png")
        let process = Process()
        process.executableURL = screenshotTool
        process.arguments = ["-i", file.path(percentEncoded: false)]
        process.terminationHandler = { _ in
            Task { @MainActor in
                defer { try? FileManager.default.removeItem(at: file) }
                // Escape in the screenshot leaves no file: nothing to insert.
                guard FileManager.default.fileExists(atPath: file.path(percentEncoded: false)) else { return }
                request(editor: editor, viewer: viewer, page: page, centre: nil) { try PictureImport.image(at: file) }
            }
        }
        do {
            try process.run()
        } catch {
            editor.refusal = Copy.cannotInsert(error.localizedDescription)
        }
    }

    /// Paste: elements cut or copied in this app land again as elements, centred on `pointer`
    /// when there is one (#327); else an image is placed on the page there, or in its middle, to
    /// size in place (#511), and text becomes a text box with its plain text and line breaks.
    /// Returns whether the pasteboard held any.
    @discardableResult
    static func paste(
        _ pasteboard: NSPasteboard, editor: EditSession, viewer: PageViewer, page: Int, pointer: CGPoint? = nil
    ) -> Bool {
        if let clipping = ElementPasteboard.clipping(on: pasteboard) {
            do {
                return try editor.paste(clipping, page: page, at: pointer)
            } catch let refusal as PasteRefusal {
                editor.refusal = Copy.refusal(refusal)
                return false
            } catch {
                editor.refusal = Copy.cannotInsert(error.localizedDescription)
                return false
            }
        }
        if let image = PictureImport.image(on: pasteboard) {
            request(editor: editor, viewer: viewer, page: page, centre: pointer) { image }
            return true
        }
        guard let text = TextPreview.plain(from: pasteboard), !text.isEmpty else { return false }
        return editor.pasteText(text, page: page)
    }

    /// Converts the picture `read` gives and places it on `page` around `centre`, in page pixels,
    /// or in the page's middle, to size in place before it is sent (#511).
    static func request(
        editor: EditSession, viewer: PageViewer, page: Int, centre: CGPoint?, read: () throws -> CGImage
    ) {
        do {
            let picture = try PictureImport.make(try read(), folder: try editor.pictureFolder())
            viewer.placePicture(picture, page: page, centre: centre, editor: editor)
        } catch {
            // The one other failure is the app's own folder, which the image is written to.
            editor.refusal = Copy.imageFailed(error as? PictureImport.Failure ?? .notWritten)
        }
    }
}

extension EditSession {
    /// A pasted text becomes a text box in the middle of `page`, at once (#264); Markdown in it
    /// becomes the boxes and Headings `MarkdownBlocks` makes, stacked around the middle (#404).
    func pasteText(_ text: String, page: Int) -> Bool {
        let size = pageSize(page)
        let blocks = MarkdownBlocks.parse(
            text, bodySize: MarkdownBlocks.pastedBodySize, sizes: TextBoxSizes.sizes)
        if MarkdownBlocks.formats(blocks, of: text) {
            let width = (Double(size.width) * TextBoxPlacement.widthShare).rounded()
            return insertMarkdown(blocks, page: page, width: width) { height in
                CGPoint(x: (Double(size.width) - width) / 2, y: Double(size.height - height) / 2)
            }
        }
        let lines = TextPreview.lines(
            text, width: Int((Double(size.width) * TextBoxPlacement.widthShare).rounded()),
            fontSize: TextBoxSizes.defaultSize)
        let box = TextBoxPlacement.box(
            lines: lines, fontSize: TextBoxSizes.defaultSize,
            centredOn: CGPoint(x: size.width / 2, y: size.height / 2),
            page: CGSize(width: size.width, height: size.height))
        return insertText(page: page, text: text, rect: box, fontSize: TextBoxSizes.defaultSize)
    }

    /// A new box typed with Markdown in it becomes the boxes and Headings it makes, from the box's
    /// top left (#404); nil for a box that edits one on the page or stays one plain box, which
    /// `commit` sends as before.
    func commitMarkdown(_ draft: TextDraft) -> Bool? {
        guard draft.editing == nil, canEdit else { return nil }
        let blocks = MarkdownBlocks.parse(draft.text, bodySize: draft.fontSize, sizes: TextBoxSizes.sizes)
        guard MarkdownBlocks.formats(blocks, of: draft.text) else { return nil }
        return insertMarkdown(blocks, page: draft.page, width: draft.width) { _ in draft.origin }
    }

    /// Inserts `blocks` on `page` as one edit, one text element each, `width` wide and stacked from
    /// the top left `topLeft` gives for the stack's height, the smallest font size apart; drawn at once with
    /// each box's style, as the tablet draws it (#404). A Heading's box also gets its Heading.
    func insertMarkdown(_ blocks: [MarkdownBlock], page: Int, width: Double, topLeft: (Int) -> CGPoint) -> Bool {
        guard let gap = blocks.map(\.fontSize).min() else { return false }
        let size = pageSize(page)
        let bounds = CGSize(width: size.width, height: size.height)
        let heights = blocks.map { block in
            TextBoxPlacement.height(
                lines: TextPreview.lines(block.text, width: Int(width), fontSize: block.fontSize, style: block.style),
                fontSize: block.fontSize, page: bounds)
        }
        let total = heights.reduce(0, +) + gap * (heights.count - 1)
        // Boxes past the page's bottom would be drawn over each other: the whole text is refused.
        guard total <= size.height else {
            refusal = Copy.textLongerThanPage
            return false
        }
        let rects = TextBoxPlacement.stack(
            heights: heights, topLeft: topLeft(total), width: width, gap: gap, page: bounds)
        let elements = zip(blocks, rects).map { block, rect in
            HelperElement.text(
                block.text, rect: rect, fontSize: block.fontSize, style: block.style, heading: block.heading)
        }
        let edit = NoteEdit.pasteElements(page: page, elements: elements)
        guard fitsOneRequest(edit) else {
            refusal = Copy.tooLargeToSend
            return false
        }
        return insert(edit, image: ClipDrawing.image(of: elements))
    }
}

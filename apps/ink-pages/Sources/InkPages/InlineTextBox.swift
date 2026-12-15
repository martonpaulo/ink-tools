import AppKit
import InkPagesKit
import NoteFormat
import SwiftUI

/// The font sizes a typed text box offers and the one a new box starts at, from the registry
/// (`notefile.text-box-font-sizes`, #509), never a literal list in the app.
enum TextBoxSizes {
    static let sizes = Registry.NotefileTextBoxFontSizes.sizes
    static let defaultSize = Registry.NotefileTextBoxFontSizes.defaultSize

    /// The listed size nearest `size`, for a box whose size the list does not hold.
    static func nearest(_ size: Int) -> Int {
        sizes.min { abs($0 - size) < abs($1 - size) } ?? defaultSize
    }
}

/// The text box being typed on a page (#509), drawn where it lands in the page's scale: the text in
/// Helvetica at the tablet's inset, as `TextPreview` draws it, a hairline frame, and a small format
/// bar above it with the size. Return types a new line; Command-Return and a click outside send it;
/// Escape cancels an empty box and sends one with text.
struct InlineTextBox: View {
    /// The gap between the format bar and the box, and the bar's height, in points.
    static let barGap: CGFloat = 6
    static let barHeight: CGFloat = 28

    /// The size control's choices: the registry's sizes, each with its title.
    static let sizeChoices = TextBoxSizes.sizes.map { (size: $0, title: Copy.fontSizeValue($0)) }

    @Bindable var viewer: PageViewer
    /// Page pixels per point.
    let pixels: CGFloat
    /// The page's size in pixels.
    let pageSize: CGSize
    @FocusState private var focused: Bool

    var body: some View {
        if let draft = viewer.textDraft {
            let lines = TextPreview.lines(draft.text, width: Int(draft.width), fontSize: draft.fontSize)
            let box = draft.box(pageSize: pageSize, lines: lines)
            let frame = CGRect(
                x: CGFloat(box.left) / pixels, y: CGFloat(box.top) / pixels,
                width: CGFloat(box.right - box.left) / pixels, height: CGFloat(box.bottom - box.top) / pixels)
            ZStack(alignment: .topLeading) {
                editor(draft)
                    .frame(width: frame.width, height: frame.height, alignment: .topLeading)
                    .overlay(Rectangle().strokeBorder(Color.accentColor, lineWidth: 1))
                    .offset(x: frame.minX, y: frame.minY)
                bar(draft)
                    .offset(x: frame.minX, y: Self.barTop(above: frame))
            }
            .onAppear { focused = true }
        }
    }

    /// Above the box, or below it when the page has no room above, so it never covers the text.
    static func barTop(above box: CGRect) -> CGFloat {
        let above = box.minY - barGap - barHeight
        return above >= 0 ? above : box.maxY + barGap
    }

    /// The gap a text view leaves between lines of `font` to match `TextPreview`'s line pitch:
    /// CoreText sets Helvetica's lines at its default line height, the text view at its glyphs'
    /// height alone.
    static func lineGap(_ font: NSFont) -> CGFloat {
        max(NSLayoutManager().defaultLineHeight(for: font) - (font.ascender - font.descender), 0)
    }

    private func editor(_ draft: TextDraft) -> some View {
        let points = CGFloat(draft.fontSize) / pixels
        let font = NSFont(name: NoteWriter.textFont, size: points) ?? .systemFont(ofSize: points)
        // The text view keeps its line fragment's padding on each side: the inset less that, so the
        // text sits where the tablet sets it.
        let padding = NSTextContainer().lineFragmentPadding
        return TextEditor(text: text)
            .font(Font(font))
            .lineSpacing(Self.lineGap(font))
            .foregroundStyle(.black)
            .scrollContentBackground(.hidden)
            .scrollDisabled(true)
            .textEditorStyle(.plain)
            .padding(.leading, max(NoteWriter.textInset.left / pixels - padding, 0))
            .padding(.top, NoteWriter.textInset.top / pixels)
            // Paper white over the page: an opened box hides its own text on the page while it is
            // typed, a new one the lines of the template under it.
            .background(.white)
            .focused($focused)
            .background(
                TextBoxSpelling(noteLanguage: viewer.editor?.base.header["FILE_RECOGN_LANGUAGE"], focused: focused)
            )
            .accessibilityLabel(Copy.textBoxDraft)
            .onKeyPress(ModeKeys.endText) {
                viewer.escapeText()
                return .handled
            }
            .onKeyPress(ModeKeys.sendText.key, phases: .down) { press in
                guard press.modifiers.contains(ModeKeys.sendText.modifiers) else { return .ignored }
                viewer.commitText()
                return .handled
            }
    }

    private func bar(_ draft: TextDraft) -> some View {
        HStack(spacing: 8) {
            Picker(Copy.textBoxSize, selection: size) {
                ForEach(Self.sizeChoices, id: \.size) { choice in Text(choice.title).tag(choice.size) }
            }
            .labelsHidden()
            .fixedSize()
            .accessibilityLabel(Copy.textBoxSize)
            .accessibilityValue(Copy.fontSizeValue(draft.fontSize))
            .help(Copy.textBoxSize)
            Button(Copy.done) { viewer.commitText() }
                .disabled(draft.isEmpty || !draft.isChanged)
                .help(
                    draft.isEmpty
                        ? (draft.editing == nil ? Copy.newTextBoxNeedsText : Copy.textBoxNeedsText)
                        : Copy.textBoxDoneHelp)
        }
        .controlSize(.small)
        .padding(.horizontal, 8)
        .frame(height: Self.barHeight)
        .fixedSize()
        .background(.bar, in: .rect(cornerRadius: 8))
        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(.separator))
    }

    private var text: Binding<String> {
        Binding(get: { viewer.textDraft?.text ?? "" }, set: { viewer.textDraft?.text = $0 })
    }

    private var size: Binding<Int> {
        Binding(
            get: { TextBoxSizes.nearest(viewer.textDraft?.fontSize ?? TextBoxSizes.defaultSize) },
            set: { viewer.textDraft?.fontSize = $0 })
    }
}

/// The bar over the pages while the Text tool waits for a click on the page, saying how, with End
/// Text Tool (#509).
struct TextToolBar: View {
    let viewer: PageViewer

    var body: some View {
        if viewer.textTool {
            RefusalBar(message: Copy.textToolHint, systemImage: "character.textbox", button: Copy.endTextTool) {
                viewer.textTool = false
            }
        }
    }
}

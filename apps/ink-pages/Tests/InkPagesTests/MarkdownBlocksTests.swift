import CoreGraphics
import Foundation
import InkPagesKit
import Testing

@testable import InkPages
@testable import NoteFormat

/// Markdown typed or pasted into a text box, as the text boxes the tablet keeps (#404): one test per
/// row of `MarkdownBlocks`' mapping, the inputs that must stay plain text, the stack on the page,
/// what travels to the helper, and a preview that draws only the style the mapping kept.
@MainActor
@Suite final class MarkdownBlocksTests {
    static let body = MarkdownBlocks.pastedBodySize

    static func blocks(_ text: String) -> [MarkdownBlock] {
        MarkdownBlocks.parse(text, bodySize: body, sizes: TextBoxSizes.sizes)
    }

    // MARK: The mapping

    @Test(arguments: [("# One", 1, 68), ("## Two", 2, 52), ("### Three", 3, 48), ("#### Four", 4, 44)])
    func aHeadingIsItsOwnBoldBoxAtItsSizeAndAHeading(line: String, level: Int, size: Int) {
        let title = String(line.split(separator: " ")[1])
        #expect(
            Self.blocks(line) == [MarkdownBlock(text: title, style: .init(bold: true), fontSize: size, heading: level)])
    }

    @Test func levelsFiveAndSixAreBoldBodyTextWithNoHeading() {
        #expect(
            Self.blocks("##### Five") == [MarkdownBlock(text: "Five", style: .init(bold: true), fontSize: Self.body)])
        #expect(
            Self.blocks("###### Six #") == [MarkdownBlock(text: "Six", style: .init(bold: true), fontSize: Self.body)])
    }

    @Test(arguments: [
        ("**All bold**", TextBoxStyle(bold: true)), ("*All italic*", TextBoxStyle(italic: true)),
        ("***Both***", TextBoxStyle(bold: true, italic: true)), ("_Also italic_", TextBoxStyle(italic: true)),
    ])
    func aParagraphWhollyEmphasisedTakesTheBoxStyle(line: String, style: TextBoxStyle) {
        let shown = line.trimmingCharacters(in: CharacterSet(charactersIn: "*_"))
        #expect(Self.blocks(line) == [MarkdownBlock(text: shown, style: style, fontSize: Self.body)])
    }

    /// A box has one style: emphasis on part of it and code fall back to plain text on both sides,
    /// their marks taken out; a link keeps its address.
    @Test func partEmphasisCodeAndLinksArePlainTextWithoutTheirMarks() {
        #expect(
            Self.blocks("Some **bold** and `code` with a [link](https://example.com)")
                == [MarkdownBlock(text: "Some bold and code with a link (https://example.com)", fontSize: Self.body)])
    }

    @Test func listItemsGetABulletOrTheirNumberAndTheirNesting() {
        #expect(
            Self.blocks("- one\n  - nested\n* two **bold**\n1. first\n2) second")
                == [MarkdownBlock(text: "• one\n  • nested\n• two bold\n1. first\n2. second", fontSize: Self.body)])
    }

    @Test func aQuoteIsItalicWithoutItsMark() {
        #expect(
            Self.blocks("> said once\n> said twice") == [
                MarkdownBlock(text: "said once\nsaid twice", style: .init(italic: true), fontSize: Self.body)
            ])
    }

    @Test func fencedCodeIsPlainWithItsLinesKept() {
        #expect(
            Self.blocks("```swift\nlet a = 1\n  **b**\n```") == [
                MarkdownBlock(text: "let a = 1\n  **b**", fontSize: Self.body)
            ])
    }

    @Test func aRuleIsDroppedAndBlocksOfOneStyleJoinWithABlankLine() {
        #expect(
            Self.blocks("# Title\nFirst **x** line\n\n---\n\n- item\n\n**Bold**\n\n**Bold too**") == [
                MarkdownBlock(text: "Title", style: .init(bold: true), fontSize: 68, heading: 1),
                MarkdownBlock(text: "First x line\n\n• item", fontSize: Self.body),
                MarkdownBlock(text: "Bold\n\nBold too", style: .init(bold: true), fontSize: Self.body),
            ])
    }

    // MARK: What stays plain text

    /// A text with no Markdown keeps its one box, every line break and blank line as typed.
    @Test(arguments: [
        "Plan\nBuy paper", "One\n\n\nTwo  spaced", "#tag and a * star", "3 * 4 = 12", "a_b_c", "5*3*2 = 30",
    ])
    func plainTextStaysOneBoxAsTyped(text: String) {
        let blocks = Self.blocks(text)
        #expect(blocks == [MarkdownBlock(text: text, fontSize: Self.body)])
        #expect(!MarkdownBlocks.formats(blocks, of: text))
    }

    @Test func blankTextMakesNoBox() {
        #expect(Self.blocks(" \n\n ").isEmpty)
    }

    @Test func formatsIsTrueForAnyStyleHeadingChangedTextOrSecondBox() {
        #expect(MarkdownBlocks.formats(Self.blocks("**a**"), of: "**a**"))
        #expect(MarkdownBlocks.formats(Self.blocks("- a"), of: "- a"))
        #expect(MarkdownBlocks.formats(Self.blocks("# a"), of: "# a"))
        #expect(MarkdownBlocks.formats(Self.blocks("# a\nb"), of: "# a\nb"))
    }

    // MARK: The stack on the page

    static let page = CGSize(width: 1920, height: 2560)

    @Test func boxesStackDownFromTheTopLeftAGapApart() {
        let rects = TextBoxPlacement.stack(
            heights: [96, 60], topLeft: CGPoint(x: 100, y: 200), width: 1000, gap: 40, page: Self.page)
        #expect(
            rects == [
                EditRect(left: 100, top: 200, right: 1100, bottom: 296),
                EditRect(left: 100, top: 336, right: 1100, bottom: 396),
            ])
    }

    @Test func aStackPastTheBottomMovesUpWhole() {
        let rects = TextBoxPlacement.stack(
            heights: [100, 100], topLeft: CGPoint(x: 1500, y: 2500), width: 1000, gap: 20, page: Self.page)
        #expect(rects.last?.bottom == 2560 && rects.first?.top == 2340)
        #expect(rects.allSatisfy { $0.left == 920 && $0.right == 1920 })
    }

    /// A Heading is never smaller than the text under it, whatever the body's size.
    @Test(arguments: [36, 40, 44])
    func headingSizesStayAboveTheBody(body: Int) {
        let sizes = MarkdownBlocks.headingFontSizes(body: body, sizes: TextBoxSizes.sizes)
        #expect(sizes.count == 4 && sizes[3] > body && zip(sizes, sizes.dropFirst()).allSatisfy { $0 > $1 })
        #expect(sizes.allSatisfy(TextBoxSizes.sizes.contains))
    }

    @Test func atTheDefaultBodyHeadingsTakeTheirOwnSizes() {
        #expect(
            MarkdownBlocks.headingFontSizes(body: Self.body, sizes: TextBoxSizes.sizes) == MarkdownBlocks.headingSizes)
    }

    // MARK: What travels to the helper

    @Test func aStyledHeadingBoxTravelsFlatAsDeviceLinkReadsIt() throws {
        let rect = EditRect(left: 1, top: 2, right: 3, bottom: 4)
        let element = HelperElement.text(
            "T", rect: rect, fontSize: 64, style: .init(bold: true, italic: true), heading: 2)
        let json = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(element)) as? [String: Any])
        #expect(json["bold"] as? Bool == true && json["italic"] as? Bool == true && json["heading"] as? Int == 2)
        let plain = HelperElement.text("T", rect: rect, fontSize: 40)
        let plainJSON = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(plain)) as? [String: Any])
        #expect(plainJSON.keys.sorted() == ["fontSize", "kind", "rect", "text"])
    }

    // MARK: The preview

    static func pixels(_ image: CGImage?) -> Data? {
        image?.dataProvider?.data as Data?
    }

    /// The preview draws the box's style: bold and italic differ from plain.
    @Test func thePreviewDrawsTheStyleTheBoxKeeps() {
        let plain = Self.pixels(TextPreview.image("Heading", width: 600, height: 100, fontSize: 64))
        for style in [TextBoxStyle(bold: true), TextBoxStyle(italic: true)] {
            #expect(
                Self.pixels(TextPreview.image("Heading", width: 600, height: 100, fontSize: 64, style: style)) != plain)
        }
    }

    /// The preview of a paragraph with emphasis on part of it is the plain text's, pixel for
    /// pixel: it fails when the Mac shows a style the mapping dropped.
    @Test func aDroppedStyleIsNotDrawn() throws {
        let block = try #require(Self.blocks("Some **bold** words\n\n- and *a* list").first)
        let drawn = Self.pixels(
            ClipDrawing.image(of: [
                .text(
                    block.text, rect: EditRect(left: 0, top: 0, right: 800, bottom: 300), fontSize: block.fontSize,
                    style: block.style)
            ]))
        let plain = Self.pixels(
            TextPreview.image("Some bold words\n\n• and a list", width: 800, height: 300, fontSize: 40))
        #expect(drawn == plain)
    }

    // MARK: The editor

    @Test func pastedMarkdownIsOneInsertOfItsBoxesWithTheHeading() async throws {
        let (folder, copy, original) = try WritePathTests.fixtureCopy("markdown-blocks-tests")
        defer { try? FileManager.default.removeItem(at: folder) }
        let tablet = WritePathTests.FakeTablet(bytes: original)
        tablet.onEdit = EditSessionTests.applying { $0 }
        let editor = EditSession(
            tabletPath: WritePathTests.note, copy: copy, base: try NoteFile(data: original), tablet: tablet,
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
        #expect(editor.pasteText("# Plan\nBuy **paper**", page: 0))
        // Drawn at once, before the tablet answers.
        #expect(!editor.pending.isEmpty)
        for _ in 0..<200 where !editor.pending.isEmpty {
            // timing-independent: a poll on the condition with a deadline; the assertion below fails a hang.
            try? await Task.sleep(for: .milliseconds(10))
        }
        let sent = try #require(tablet.sent.first { $0["op"] as? String == "insertElements" })
        let elements = try #require(sent["elements"] as? [[String: Any]])
        #expect(elements.map { $0["text"] as? String } == ["Plan", "Buy paper"])
        #expect(elements[0]["heading"] as? Int == 1 && elements[0]["bold"] as? Bool == true)
        #expect(elements[1]["heading"] == nil && elements[1]["bold"] == nil)
        let first = try #require(elements[0]["rect"] as? [String: Int])
        let second = try #require(elements[1]["rect"] as? [String: Int])
        #expect((first["bottom"] ?? 0) < (second["top"] ?? 0))
        let page = editor.pageSize(0)
        #expect(((first["left"] ?? 0) + (first["right"] ?? 0)) / 2 == page.width / 2)
    }

    /// Boxes taller than the page would be drawn over each other: the paste is refused, said, and
    /// nothing is sent.
    @Test func markdownTallerThanThePageIsRefused() throws {
        let (folder, copy, original) = try WritePathTests.fixtureCopy("markdown-tall-tests")
        defer { try? FileManager.default.removeItem(at: folder) }
        let tablet = WritePathTests.FakeTablet(bytes: original)
        let editor = EditSession(
            tabletPath: WritePathTests.note, copy: copy, base: try NoteFile(data: original), tablet: tablet,
            backups: NoteBackups(folder: folder.appending(path: "Backups")))
        let long = (1...40).map { "# Heading \($0)" }.joined(separator: "\n")
        #expect(!editor.pasteText(long, page: 0))
        #expect(editor.refusal == Copy.refusal(PasteRefusal.largerThanThePage) && editor.pending.isEmpty)
    }

    /// A Heading's box is drawn on its band, in the band's ink, as the tablet titles it.
    @Test func aHeadingBoxIsDrawnOnItsBand() throws {
        let rect = EditRect(left: 0, top: 0, right: 600, bottom: 100)
        let titled = try #require(
            ClipDrawing.image(of: [.text("Plan", rect: rect, fontSize: 64, style: .init(bold: true), heading: 1)]))
        let untitled = Self.pixels(
            ClipDrawing.image(of: [.text("Plan", rect: rect, fontSize: 64, style: .init(bold: true))]))
        #expect(Self.pixels(titled) != untitled)
        // Level 1 is a black band: its corner, clear of the text, is black and opaque.
        let corner = try #require(Self.pixels(titled)).prefix(4)
        #expect(Array(corner) == [0, 0, 0, 255])
    }
}

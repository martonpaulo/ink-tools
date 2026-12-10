import CoreGraphics
import Testing

@testable import NoteEditorKit

/// A note as Markdown (#364): Headings by level, text boxes, handwriting in reading order.
struct NoteMarkdownTests {
    static func word(_ text: String, page: Int = 0, x: CGFloat, y: CGFloat) -> IndexedWord {
        NoteSearchTests.word(text, page: page, x: x, y: y)
    }

    @Test func aPageReadsTopToBottomWithHeadingLevelsAndTextBoxes() {
        let page = NoteMarkdown.Page(
            headings: [
                .init(level: 1, box: CGRect(x: 90, y: 90, width: 500, height: 70), text: "Harvest plan"),
                .init(level: 2, box: CGRect(x: 90, y: 500, width: 500, height: 70), text: "Seeds"),
            ],
            textBoxes: [.init(box: CGRect(x: 90, y: 700, width: 600, height: 100), text: "Typed note\nsecond line")],
            words: [
                // Under the first Heading: said by the Heading, left out of the handwriting.
                Self.word("Harvest", x: 100, y: 100), Self.word("plan", x: 250, y: 100),
                Self.word("Café", x: 100, y: 300), Self.word("depois", x: 250, y: 305),
                Self.word("segunda", x: 100, y: 360),
                Self.word("Seeds", x: 100, y: 510),
                // Inside the text box: the OCR's copy of the typed text, left out.
                Self.word("Typed", x: 100, y: 720),
            ])
        #expect(
            NoteMarkdown.text([page], untitled: "Heading")
                == "# Harvest plan\n\nCafé depois\nsegunda\n\n## Seeds\n\nTyped note\nsecond line\n")
    }

    @Test func emptyPagesAddNothingAndAHeadingWithNoWordsKeepsItsLevel() {
        let empty = NoteMarkdown.Page(headings: [], textBoxes: [], words: [])
        let unread = NoteMarkdown.Page(
            headings: [.init(level: 3, box: CGRect(x: 0, y: 0, width: 10, height: 10), text: nil)], textBoxes: [],
            words: [Self.word("cafe", page: 2, x: 100, y: 200)])
        #expect(NoteMarkdown.text([empty, unread, empty], untitled: "Heading") == "### Heading\n\ncafe\n")
        // Two pages that say something are apart by a thematic break.
        #expect(NoteMarkdown.text([unread, empty, unread], untitled: "Heading").contains("cafe\n\n---\n\n### Heading"))
        #expect(NoteMarkdown.text([empty], untitled: "Heading") == "\n")
        // Markdown has six levels; a deeper style keeps the sixth.
        let deep = NoteMarkdown.Page(
            headings: [.init(level: 9, box: .zero, text: "Deep")], textBoxes: [], words: [])
        #expect(NoteMarkdown.text([deep], untitled: "Heading") == "###### Deep\n")
    }

    /// A Heading over a typed text box says the box's words once (#703); one over handwriting keeps
    /// its read words.
    @Test func aHeadingOverATextBoxSaysTheBoxsWordsOnce() {
        let page = NoteMarkdown.Page(
            headings: [
                .init(level: 1, box: CGRect(x: 90, y: 90, width: 500, height: 80), text: nil),
                .init(level: 2, box: CGRect(x: 90, y: 400, width: 500, height: 70), text: "Seeds"),
            ],
            textBoxes: [
                .init(box: CGRect(x: 100, y: 100, width: 300, height: 60), text: "Plan"),
                .init(box: CGRect(x: 90, y: 700, width: 300, height: 60), text: "Below"),
            ],
            words: [Self.word("Seeds", x: 100, y: 410)])
        #expect(NoteMarkdown.text([page], untitled: "Heading") == "# Plan\n\n## Seeds\n\nBelow\n")
    }

    /// A handwriting line that reads like Markdown stays text (#364).
    @Test func aHandwritingLineNeverBecomesMarkdownSyntax() {
        #expect(NoteMarkdown.escaped("- seeds") == "\\- seeds")
        #expect(NoteMarkdown.escaped("1. sow") == "\\1. sow")
        #expect(NoteMarkdown.escaped("# not a heading") == "\\# not a heading")
        #expect(NoteMarkdown.escaped("> quoted") == "\\> quoted")
        #expect(NoteMarkdown.escaped("---") == "\\---")
        #expect(NoteMarkdown.escaped("seeds - and more") == "seeds - and more")
        #expect(NoteMarkdown.escaped("2026 harvest") == "2026 harvest")
        let page = NoteMarkdown.Page(
            headings: [], textBoxes: [.init(box: CGRect(x: 0, y: 900, width: 10, height: 10), text: "- typed list")],
            words: [Self.word("-", x: 100, y: 100), Self.word("seeds", x: 150, y: 100)])
        #expect(NoteMarkdown.text([page], untitled: "Heading") == "\\- seeds\n\n- typed list\n")
    }
}

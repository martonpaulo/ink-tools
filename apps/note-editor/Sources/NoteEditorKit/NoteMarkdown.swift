// A note as Markdown (#364): its Headings, text boxes and handwriting, page by page, as getting the
// owner's own content out of the note.
import CoreGraphics
import Foundation

/// A note's text as Markdown: each page from top to bottom, a Heading as `#` repeated by its level,
/// a text box as its text, and the handwriting's lines in reading order, lines next to each other
/// one paragraph, pages apart by a thematic break. A word whose middle lies in a Heading or a text
/// box is left out of the handwriting, as that block already says it, and a Heading over a text box
/// takes that box's text.
public enum NoteMarkdown {
    /// What one page says.
    public struct Page: Sendable, Equatable {
        /// A Heading: its level from 1, its box in page pixels, and its words; nil when none was read.
        public struct Heading: Sendable, Equatable {
            public let level: Int
            public let box: CGRect
            public let text: String?

            public init(level: Int, box: CGRect, text: String?) {
                self.level = level
                self.box = box
                self.text = text
            }
        }

        /// A text box: its box in page pixels and its text.
        public struct TextBox: Sendable, Equatable {
            public let box: CGRect
            public let text: String

            public init(box: CGRect, text: String) {
                self.box = box
                self.text = text
            }
        }

        public let headings: [Heading]
        public let textBoxes: [TextBox]
        /// The page's recognised words.
        public let words: [IndexedWord]

        public init(headings: [Heading], textBoxes: [TextBox], words: [IndexedWord]) {
            self.headings = headings
            self.textBoxes = textBoxes
            self.words = words
        }
    }

    /// The Markdown of `pages`: each page's blocks apart by a blank line, pages too; an empty page
    /// adds nothing. `untitled` names a Heading whose words were not read.
    public static func text(_ pages: [Page], untitled: String) -> String {
        pages.map { blocks($0, untitled: untitled) }.filter { !$0.isEmpty }
            .map { $0.joined(separator: "\n\n") }
            .joined(separator: "\n\n" + pageBreak + "\n\n") + "\n"
    }

    /// The line between two pages that say something: Markdown's thematic break.
    static let pageBreak = "---"

    /// A handwriting line as text, never as Markdown syntax: a line that would open a Heading, a
    /// list, a quote or a thematic break gets a backslash before it. Text boxes keep their
    /// Markdown, which #404 gives them on purpose.
    static func escaped(_ line: String) -> String {
        let opener = #/^(#{1,6}\s|[-*+]\s|>|\d+[.)]\s|---|___|\*\*\*)/#
        return line.prefixMatch(of: opener) == nil ? line : "\\" + line
    }

    /// One page's blocks, top to bottom.
    static func blocks(_ page: Page, untitled: String) -> [String] {
        let covered = page.headings.map(\.box) + page.textBoxes.map(\.box)
        let words = page.words.filter { word in
            let middle = CGPoint(x: word.box.midX, y: word.box.midY)
            return !covered.contains { $0.contains(middle) }
        }
        // A Heading over a typed text box, such as a pasted `# Plan` (#404), says that box's words
        // once: the box is the Heading's text and is not its own block (#703).
        let typed = page.textBoxes.filter { !$0.text.isEmpty }
        func inside(_ heading: Page.Heading) -> [Page.TextBox] {
            typed.filter { heading.box.contains(CGPoint(x: $0.box.midX, y: $0.box.midY)) }
                .sorted { $0.box.minY < $1.box.minY }
        }
        var placed: [(top: CGFloat, text: String, line: Bool)] = []
        var titled: [Page.TextBox] = []
        for heading in page.headings {
            let marks = String(repeating: "#", count: min(max(heading.level, 1), maxLevel))
            let boxes = inside(heading)
            titled += boxes
            let words =
                boxes.isEmpty
                ? heading.text ?? untitled
                : boxes.map { $0.text.split(whereSeparator: \.isNewline).joined(separator: " ") }
                    .joined(separator: " ")
            placed.append((heading.box.minY, "\(marks) \(words)", false))
        }
        for box in typed where !titled.contains(box) {
            placed.append((box.box.minY, box.text, false))
        }
        for line in ReadingOrder.lines(words) {
            let top = line.map(\.box.minY).min() ?? 0
            placed.append((top, escaped(line.map(\.text).joined(separator: " ")), true))
        }
        // A stable sort keeps a Heading before a line at the same height; lines of handwriting
        // next to each other are one paragraph.
        var blocks: [(text: String, line: Bool)] = []
        for block in placed.enumerated().sorted(by: { ($0.element.top, $0.offset) < ($1.element.top, $1.offset) })
            .map(\.element)
        {
            if block.line, let last = blocks.last, last.line {
                blocks[blocks.count - 1].text += "\n" + block.text
            } else {
                blocks.append((block.text, block.line))
            }
        }
        return blocks.map(\.text)
    }

    /// Markdown's deepest heading level.
    static let maxLevel = 6
}

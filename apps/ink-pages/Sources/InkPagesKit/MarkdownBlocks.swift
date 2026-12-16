// Markdown typed or pasted into a text box, as the text boxes the tablet keeps (#404): our own
// model of the blocks, each one text box with one style for the whole box, the only text style the
// tablet stores (`docs/supernote.md` › Note file format). A style the tablet cannot keep falls back
// to plain text on both sides, so the Mac never shows a style the tablet loses.
// Foundation's Markdown parser is on Apple's systems only, so this file is too (#905).
#if canImport(CoreGraphics)
    import Foundation

    /// One text box a Markdown text becomes: its text with the Markdown marks taken out, its style,
    /// its font size in page pixels, and the Heading level it gets, 1 to 4, or nil.
    public struct MarkdownBlock: Sendable, Equatable {
        public let text: String
        public let style: TextBoxStyle
        public let fontSize: Int
        public let heading: Int?

        public init(text: String, style: TextBoxStyle = .plain, fontSize: Int, heading: Int? = nil) {
            self.text = text
            self.style = style
            self.fontSize = fontSize
            self.heading = heading
        }
    }

    /// Splits a Markdown text into the text boxes it becomes (#404). Blocks are read line by line, so
    /// a line break the person typed stays one; inline emphasis is read with Foundation's own Markdown
    /// parser. The mapping, one row per construct:
    ///
    /// - `#` to `####`: its own box, bold, at `headingSizes` or larger than the body, and a Heading of
    ///   that level;
    /// - `#####`, `######`: its own box, bold, at the body size (the tablet has four Heading levels);
    /// - a paragraph wholly in `**`, `*` or `***`: bold, italic or both; emphasis on part of it and
    ///   inline code: plain, the marks taken out; a link: its text and its address in brackets; a `*`
    ///   between two letters or digits (`5*3*2`) stays as typed;
    /// - a list item: `• ` or its number before the text, two spaces per nesting level;
    /// - a `>` quote: italic, the `>` taken out;
    /// - fenced code: plain, its lines kept (no monospace: a font per box is unverified);
    /// - a `---` rule: dropped.
    ///
    /// Neighbouring blocks of one style join into one box, a blank line between them. A text with no
    /// Markdown construct is one plain box holding the text unchanged.
    public enum MarkdownBlocks {
        /// The body size of a pasted Markdown text with marks: under the tablet's default of 72 every
        /// Heading level would take the one size above it.
        public static let pastedBodySize = 40
        /// The font size of a Heading of level 1 to 4 under that body, each one of the text box sizes
        /// (`notefile.text-box-font-sizes`).
        public static let headingSizes = [68, 52, 48, 44]
        /// The Heading levels the tablet has.
        public static let headingLevels = 1...4
        /// The heading levels Markdown has: `#` to `######`.
        static let markdownHeadingLevels = 6

        /// The blocks of `text` with its body at `bodySize`; `sizes` are the text box sizes a Heading
        /// may take, in order.
        public static func parse(_ text: String, bodySize: Int, sizes: [Int]) -> [MarkdownBlock] {
            let parts = Self.parts(of: text)
            let headings = headingFontSizes(body: bodySize, sizes: sizes)
            // Plain text stays exactly as it was typed: blank lines, spaces and all.
            if parts.allSatisfy({ $0.kind == .paragraph && $0.style.isPlain && $0.text == $0.raw }) {
                return text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    ? [] : [MarkdownBlock(text: text, fontSize: bodySize)]
            }
            var blocks: [MarkdownBlock] = []
            // Whether the last box may take the next part: never a Heading's box.
            var joinable = false
            for part in parts {
                if let level = part.heading {
                    let kept = headingLevels.contains(level)
                    blocks.append(
                        MarkdownBlock(
                            text: part.text, style: TextBoxStyle(bold: true),
                            fontSize: kept ? headings[level - 1] : bodySize, heading: kept ? level : nil))
                    joinable = false
                } else if joinable, let last = blocks.last, last.style == part.style {
                    blocks[blocks.count - 1] = MarkdownBlock(
                        text: last.text + "\n\n" + part.text, style: last.style, fontSize: bodySize)
                } else {
                    blocks.append(MarkdownBlock(text: part.text, style: part.style, fontSize: bodySize))
                    joinable = true
                }
            }
            return blocks
        }

        /// Each Heading level's size: its own in `headingSizes`, or the next of `sizes` above the level
        /// under it, the body for level 4, so a Heading is never smaller than the text under it.
        public static func headingFontSizes(body: Int, sizes: [Int]) -> [Int] {
            var under = body
            return headingSizes.reversed().map { own in
                under = max(own, sizes.first { $0 > under } ?? under)
                return under
            }.reversed()
        }

        /// Whether `blocks` differ from one plain box holding `text` as typed: only then is the text
        /// sent as Markdown's boxes; a plain text keeps its one box.
        public static func formats(_ blocks: [MarkdownBlock], of text: String) -> Bool {
            guard let only = blocks.first, blocks.count == 1 else { return blocks.count > 1 }
            return !only.style.isPlain || only.heading != nil || only.text != text
        }

        /// One block read from the lines, before blocks of one style are joined.
        struct Part: Equatable {
            enum Kind { case paragraph, heading, list, quote, code }
            let kind: Kind
            /// The text the box shows.
            let text: String
            /// The lines as typed, to tell a plain text from Markdown.
            let raw: String
            var style: TextBoxStyle = .plain
            var heading: Int?
        }

        static func parts(of text: String) -> [Part] {
            let lines = text.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n")
            var parts: [Part] = []
            var paragraph: [String] = []
            var list: [String] = []
            var quote: [String] = []
            func flush() {
                if !paragraph.isEmpty {
                    let raw = paragraph.joined(separator: "\n")
                    let (shown, style) = inline(raw)
                    parts.append(Part(kind: .paragraph, text: shown, raw: raw, style: style))
                    paragraph = []
                }
                if !list.isEmpty {
                    let raw = list.joined(separator: "\n")
                    parts.append(Part(kind: .list, text: raw, raw: raw))
                    list = []
                }
                if !quote.isEmpty {
                    let raw = quote.joined(separator: "\n")
                    let (shown, style) = inline(raw)
                    parts.append(
                        Part(kind: .quote, text: shown, raw: raw, style: TextBoxStyle(bold: style.bold, italic: true)))
                    quote = []
                }
            }
            var index = 0
            while index < lines.count {
                let line = lines[index]
                let trimmed = line.trimmingCharacters(in: .whitespaces)
                index += 1
                if let fence = fence(trimmed) {
                    flush()
                    var code: [String] = []
                    while index < lines.count, !lines[index].trimmingCharacters(in: .whitespaces).hasPrefix(fence) {
                        code.append(lines[index])
                        index += 1
                    }
                    index += 1
                    let raw = code.joined(separator: "\n")
                    if !raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        parts.append(Part(kind: .code, text: raw, raw: raw))
                    }
                } else if trimmed.isEmpty {
                    flush()
                } else if let (level, title) = heading(line) {
                    flush()
                    let shown = inline(title).text
                    if !shown.isEmpty { parts.append(Part(kind: .heading, text: shown, raw: line, heading: level)) }
                } else if isRule(line) {
                    flush()
                } else if let item = listItem(line) {
                    if !paragraph.isEmpty || !quote.isEmpty { flush() }
                    list.append(item)
                } else if let quoted = quoteLine(line) {
                    if !paragraph.isEmpty || !list.isEmpty { flush() }
                    quote.append(quoted)
                } else if !list.isEmpty {
                    // A line under a list item continues it.
                    list[list.count - 1] += "\n" + inline(trimmed).text
                } else {
                    if !quote.isEmpty { flush() }
                    paragraph.append(line)
                }
            }
            flush()
            return parts
        }

        /// The fence a line opens, three backticks or tildes, or nil.
        static func fence(_ trimmed: String) -> String? {
            ["```", "~~~"].first { trimmed.hasPrefix($0) }
        }

        /// The level and text of an ATX heading line: `#` to `######`, a space, the text, an optional
        /// closing run of `#`.
        static func heading(_ line: String) -> (Int, String)? {
            guard let match = line.wholeMatch(of: /^ *(#+)(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/),
                match.1.count <= markdownHeadingLevels
            else { return nil }
            return (match.1.count, String(match.2 ?? ""))
        }

        /// A thematic break: three or more of one of `-`, `*` or `_`, alone with spaces.
        static func isRule(_ line: String) -> Bool {
            line.wholeMatch(of: /^ *(?:-[ \t]*-[ \t]*-[- \t]*|\*[ \t]*\*[ \t]*\*[* \t]*|_[ \t]*_[ \t]*_[_ \t]*)$/)
                != nil
        }

        /// A list item as the box shows it: `• ` or its number, two spaces per nesting level of two
        /// spaces typed, then the text with its inline marks taken out.
        static func listItem(_ line: String) -> String? {
            if let match = line.wholeMatch(of: /^(?<indent>[ \t]*)[-*+][ \t]+(?<text>.+)$/) {
                return indent(match.indent) + "• " + inline(String(match.text)).text
            }
            if let match = line.wholeMatch(of: /^(?<indent>[ \t]*)(?<number>\d+)[.)][ \t]+(?<text>.+)$/) {
                return indent(match.indent) + "\(match.number). " + inline(String(match.text)).text
            }
            return nil
        }

        private static func indent(_ typed: Substring) -> String {
            let columns = typed.reduce(0) { $0 + ($1 == "\t" ? 4 : 1) }
            return String(repeating: "  ", count: columns / 2)
        }

        /// A quote line's text, the `>` and one space after it taken out.
        static func quoteLine(_ line: String) -> String? {
            guard let match = line.wholeMatch(of: /^ *>[ ]?(.*)$/) else { return nil }
            return String(match.1)
        }

        /// The text with its inline marks taken out, and the style when one emphasis covers all of it;
        /// emphasis on part of it is dropped, as a box has one style.
        static func inline(_ raw: String) -> (text: String, style: TextBoxStyle) {
            guard
                let parsed = try? AttributedString(
                    markdown: keepingInnerStars(raw), options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)
                )
            else { return (raw, .plain) }
            // A link keeps its address after its text, so nothing typed is lost.
            var text = ""
            var link: (url: URL, text: String)?
            func close() {
                if let link, link.text != link.url.absoluteString { text += " (\(link.url.absoluteString))" }
            }
            for run in parsed.runs {
                let piece = String(parsed[run.range].characters)
                if run.link != link?.url {
                    close()
                    link = run.link.map { ($0, "") }
                }
                link?.text += piece
                text += piece
            }
            close()
            var bold = true
            var italic = true
            var any = false
            for run in parsed.runs where !String(parsed[run.range].characters).allSatisfy(\.isWhitespace) {
                any = true
                let intent = run.inlinePresentationIntent ?? []
                bold = bold && intent.contains(.stronglyEmphasized)
                italic = italic && intent.contains(.emphasized)
            }
            return (text, any ? TextBoxStyle(bold: bold, italic: italic) : .plain)
        }

        /// `raw` with each `*` between two letters or digits escaped, so `5*3*2` is no emphasis.
        static func keepingInnerStars(_ raw: String) -> String {
            let characters = Array(raw)
            var kept = ""
            for (index, character) in characters.enumerated() {
                let inner =
                    character == "*" && index > 0 && index + 1 < characters.count
                    && [characters[index - 1], characters[index + 1]].allSatisfy { $0.isLetter || $0.isNumber }
                kept += inner ? "\\*" : String(character)
            }
            return kept
        }
    }
#endif

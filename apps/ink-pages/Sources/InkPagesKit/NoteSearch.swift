// Find in Note (#322) and the reading order Copy as Text uses (#323), over the note's word index.
import CoreGraphics
import Foundation

/// The words of a page in reading order: lines from top to bottom, each from left to right.
public enum ReadingOrder {
    /// The share of a word's height that must overlap a line's band for the word to join it.
    static let sameLine = 0.5

    /// `words` of one page grouped into lines, each line's words left to right.
    public static func lines(_ words: [IndexedWord]) -> [[IndexedWord]] {
        var lines: [(band: ClosedRange<CGFloat>, words: [IndexedWord])] = []
        for word in words.sorted(by: { $0.box.midY < $1.box.midY }) {
            let band = word.box.minY...word.box.maxY
            if let index = lines.firstIndex(where: { overlap(band, $0.band) >= sameLine * word.box.height }) {
                lines[index].words.append(word)
                let line = lines[index].band
                lines[index].band = min(line.lowerBound, band.lowerBound)...max(line.upperBound, band.upperBound)
            } else {
                lines.append((band, [word]))
            }
        }
        return lines.sorted { $0.band.lowerBound < $1.band.lowerBound }
            .map { $0.words.sorted { $0.box.minX < $1.box.minX } }
    }

    /// Every word of `words`, page by page, each page in reading order.
    public static func sorted(_ words: [IndexedWord]) -> [IndexedWord] {
        Dictionary(grouping: words, by: \.page).sorted { $0.key < $1.key }.flatMap { lines($0.value).joined() }
    }

    /// The text of `words`: a page's lines one per line, words split by a space, pages by a blank line.
    public static func text(_ words: [IndexedWord]) -> String {
        Dictionary(grouping: words, by: \.page).sorted { $0.key < $1.key }
            .map { page in lines(page.value).map { $0.map(\.text).joined(separator: " ") }.joined(separator: "\n") }
            .joined(separator: "\n\n")
    }

    static func overlap(_ a: ClosedRange<CGFloat>, _ b: ClosedRange<CGFloat>) -> CGFloat {
        max(0, min(a.upperBound, b.upperBound) - max(a.lowerBound, b.lowerBound))
    }
}

/// One place a query was found: its page and the box around the matching words, `.null` for a
/// typed keyword, which has no ink to mark (#359).
public struct FindMatch: Sendable, Equatable {
    public let page: Int
    public let box: CGRect

    public init(page: Int, box: CGRect) {
        self.page = page
        self.box = box
    }
}

/// What Find in Note looks in (#359): all the handwriting, the keywords' text, the words inside a
/// Heading, or the words of a page that holds a five-star mark, the tablet's Stars.
public enum FindScope: String, CaseIterable, Sendable {
    case allText, keywords, headings, stars
}

/// The places of a note a scope narrows Find to, read from the note (#359).
public struct FindPlaces: Sendable, Equatable {
    /// One keyword: its page, its text, and the box of the ink it was made from, nil for a keyword
    /// whose text was typed.
    public struct Keyword: Sendable, Equatable {
        public let page: Int
        public let text: String
        public let box: CGRect?

        public init(page: Int, text: String, box: CGRect?) {
            self.page = page
            self.text = text
            self.box = box
        }
    }

    /// A Heading's page and box, in page pixels.
    public struct Heading: Sendable, Equatable {
        public let page: Int
        public let box: CGRect

        public init(page: Int, box: CGRect) {
            self.page = page
            self.box = box
        }
    }

    public let keywords: [Keyword]
    public let headings: [Heading]
    /// The pages, from 0, that hold a five-star mark.
    public let starredPages: Set<Int>

    public init(keywords: [Keyword] = [], headings: [Heading] = [], starredPages: Set<Int> = []) {
        self.keywords = keywords
        self.headings = headings
        self.starredPages = starredPages
    }

    /// Whether the note holds any place of `scope`; All Text always has the whole note.
    public func holds(_ scope: FindScope) -> Bool {
        switch scope {
        case .allText: true
        case .keywords: !keywords.isEmpty
        case .headings: !headings.isEmpty
        case .stars: !starredPages.isEmpty
        }
    }
}

/// The matches of a query in the open note, and which one is current.
public struct NoteSearch: Sendable, Equatable {
    public private(set) var query = ""
    public private(set) var matches: [FindMatch] = []
    /// The current match, from 0; nil with no match.
    public private(set) var current: Int?

    public init() {}

    /// Finds `query` in `words`, with case and diacritics folded, in page and reading order. A
    /// query of several words matches those words in a row on one line. The first match becomes
    /// current.
    public mutating func find(_ query: String, in words: [IndexedWord]) {
        self.query = query
        matches = Self.matches(query, in: words)
        current = matches.isEmpty ? nil : 0
    }

    /// Finds `query` as `find(_:in:)` does, narrowed to `scope` (#359): a keyword matches by its own
    /// text and is marked by its box, or by none when it was typed; a Heading's or a starred
    /// page's matches are the words found inside the Heading's box or on that page. An empty query
    /// matches nothing, as in All Text, so ending a find never moves the view.
    public mutating func find(_ query: String, in words: [IndexedWord], scope: FindScope, places: FindPlaces) {
        self.query = query
        let wanted = IndexedWord.fold(query).trimmingCharacters(in: .whitespaces)
        let found = Self.matches(query, in: words)
        switch scope {
        case .allText:
            matches = found
        case .keywords:
            matches =
                wanted.isEmpty
                ? []
                : places.keywords.filter { IndexedWord.fold($0.text).contains(wanted) }
                    .map { FindMatch(page: $0.page, box: $0.box ?? .null) }
        case .headings:
            matches = found.filter { match in
                let middle = CGPoint(x: match.box.midX, y: match.box.midY)
                return places.headings.contains { $0.page == match.page && $0.box.contains(middle) }
            }
        case .stars:
            matches = found.filter { places.starredPages.contains($0.page) }
        }
        current = matches.isEmpty ? nil : 0
    }

    /// Shows matches found elsewhere, the text boxes' of Find and Replace (#344), with the one at
    /// `current` current, kept inside the list.
    public mutating func show(_ query: String, _ matches: [FindMatch], current: Int) {
        self.query = query
        self.matches = matches
        self.current = matches.isEmpty ? nil : min(max(current, 0), matches.count - 1)
    }

    public mutating func next() {
        guard let current, !matches.isEmpty else { return }
        self.current = (current + 1) % matches.count
    }

    public mutating func previous() {
        guard let current, !matches.isEmpty else { return }
        self.current = (current - 1 + matches.count) % matches.count
    }

    public var currentMatch: FindMatch? { current.map { matches[$0] } }

    static func matches(_ query: String, in words: [IndexedWord]) -> [FindMatch] {
        let wanted = IndexedWord.fold(query).split(whereSeparator: \.isWhitespace).map(String.init)
        guard !wanted.isEmpty else { return [] }
        var found: [FindMatch] = []
        for page in Dictionary(grouping: words, by: \.page).sorted(by: { $0.key < $1.key }) {
            for line in ReadingOrder.lines(page.value) {
                let folded = line.map(\.folded)
                guard folded.count >= wanted.count else { continue }
                for start in 0...(folded.count - wanted.count) where Self.matches(wanted, folded[start...]) {
                    let run = line[start..<(start + wanted.count)]
                    let box = run.dropFirst().reduce(line[start].box) { $0.union($1.box) }
                    found.append(FindMatch(page: page.key, box: box))
                }
            }
        }
        return found
    }

    /// One query word matches inside a word; several match a run: the first ends the word it is
    /// in, the middle ones are whole words, the last starts its word.
    static func matches(_ wanted: [String], _ words: ArraySlice<String>) -> Bool {
        let words = Array(words)
        guard wanted.count > 1 else { return words[0].contains(wanted[0]) }
        for (index, part) in wanted.enumerated() {
            let word = words[index]
            let ok =
                index == 0
                ? word.hasSuffix(part) : index == wanted.count - 1 ? word.hasPrefix(part) : word == part
            if !ok { return false }
        }
        return true
    }
}

// The calls of Foundation the shared sources make, under Foundation's own names, for WebAssembly
// alone: macOS and Linux have the real ones.
#if os(WASI)
    import FoundationEssentials

    public struct CharacterSet: Sendable {
        public static let whitespaces = CharacterSet { TextGaps.isWhitespace($0) }
        public static let newlines = CharacterSet { TextGaps.isNewline($0) }
        public static let whitespacesAndNewlines = CharacterSet { TextGaps.isWhitespace($0) || TextGaps.isNewline($0) }

        let holds: @Sendable (Unicode.Scalar) -> Bool
    }

    extension String {
        public struct SearchOptions: OptionSet, Sendable {
            public static let caseInsensitive = SearchOptions(rawValue: 1)
            public static let diacriticInsensitive = SearchOptions(rawValue: 2)
            public static let widthInsensitive = SearchOptions(rawValue: 4)

            public let rawValue: Int

            public init(rawValue: Int) { self.rawValue = rawValue }
        }

        public var decomposedStringWithCanonicalMapping: String { TextGaps.decomposed(self) }
        public var precomposedStringWithCanonicalMapping: String { TextGaps.composed(self) }

        public init(format: String, _ arguments: any CVarArg...) {
            self = TextGaps.formatted(format, arguments)
        }

        /// Folds case, accents and width together, the one set the rules ask for.
        public func folding(options: SearchOptions, locale: Locale?) -> String {
            precondition(options == [.caseInsensitive, .diacriticInsensitive, .widthInsensitive] && locale == nil)
            return TextGaps.folded(self)
        }

        public func range(of target: String) -> Range<String.Index>? { firstRange(of: target) }

        /// Searches from the start of `range` to the end of the text, the one range the rules ask for.
        public func range(
            of target: String, options: SearchOptions, range: Range<String.Index>
        ) -> Range<String.Index>? {
            precondition(options == .caseInsensitive && range.upperBound == endIndex)
            return TextGaps.range(ofAnyCase: target, in: self, from: range.lowerBound)
        }

        public func replacingOccurrences(of target: String, with replacement: String) -> String {
            replacing(target, with: replacement)
        }

        public func trimmingCharacters(in set: CharacterSet) -> String { TextGaps.trimmed(self, set.holds) }
    }

    extension FileManager {
        public func contentsOfDirectory(at folder: URL, includingPropertiesForKeys keys: [URLResourceKey]?) throws
            -> [URL]
        {
            try contentsOfDirectory(atPath: folder.path(percentEncoded: false)).map { folder.appending(path: $0) }
        }

        /// Replaces a file in two steps: a page has no reader that could see the moment between them.
        public func replaceItemAt(_ place: URL, withItemAt file: URL) throws -> URL? {
            if fileExists(atPath: place.path(percentEncoded: false)) { try removeItem(at: place) }
            try moveItem(at: file, to: place)
            return place
        }
    }

    /// A lock with nobody to keep out: the module runs on one thread.
    public final class NSLock: Sendable {
        public init() {}

        public func withLock<Answer, Failure: Error>(_ body: () throws(Failure) -> Answer) throws(Failure) -> Answer {
            try body()
        }
    }

    extension Error {
        public var localizedDescription: String { (self as? any LocalizedError)?.errorDescription ?? "\(self)" }
    }
#endif

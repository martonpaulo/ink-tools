// The text calls of Foundation that the small Foundation of WebAssembly lacks. TextGapsTests
// compares each with Foundation's own on macOS and Linux, where nothing else calls them.
#if os(WASI)
    @_spi(_Unicode) import Swift
    import FoundationEssentials
    import WASILibc
#else
    #if !canImport(Darwin)
        @_spi(_Unicode) import Swift
    #endif
    import Foundation
#endif

public enum TextGaps {
    /// The bytes a formatted text may take, its closing zero among them.
    private static let formattedRoom = 512

    /// `format` filled by the C library: numbers alone, as `%@` needs an object.
    /// shortcut: 511 bytes at most, enough for one number; size the buffer first for a longer text.
    public static func formatted(_ format: String, _ arguments: [any CVarArg]) -> String {
        withVaList(arguments) { list in
            var room = [CChar](repeating: 0, count: formattedRoom)
            vsnprintf(&room, room.count, format, list)
            return String(decoding: room.prefix { $0 != 0 }.map(UInt8.init(bitPattern:)), as: UTF8.self)
        }
    }

    /// `text` without the scalars at its two ends that `drops` names.
    public static func trimmed(_ text: some StringProtocol, _ drops: (Unicode.Scalar) -> Bool) -> String {
        let scalars = text.unicodeScalars
        guard let first = scalars.firstIndex(where: { !drops($0) }), let last = scalars.lastIndex(where: { !drops($0) })
        else { return "" }
        return String(String.UnicodeScalarView(scalars[first...last]))
    }

    /// Unicode's spaces and the tab: `CharacterSet.whitespaces`.
    public static func isWhitespace(_ scalar: Unicode.Scalar) -> Bool {
        scalar == "\t" || scalar.properties.generalCategory == .spaceSeparator
    }

    /// `CharacterSet.newlines`.
    public static func isNewline(_ scalar: Unicode.Scalar) -> Bool {
        ("\u{A}"..."\u{D}").contains(scalar) || ["\u{85}", "\u{2028}", "\u{2029}"].contains(scalar)
    }

    /// The first place of `target` in `text` after `start`, its letters' case ignored.
    public static func range(
        ofAnyCase target: String, in text: String, from start: String.Index
    ) -> Range<String.Index>? {
        let wanted = target.map(foldedCase)
        guard !wanted.isEmpty else { return nil }
        for index in text[start...].indices {
            var end = index
            var matched = 0
            while matched < wanted.count, end < text.endIndex, foldedCase(text[end]) == wanted[matched] {
                end = text.index(after: end)
                matched += 1
            }
            if matched == wanted.count { return index..<end }
        }
        return nil
    }

    /// `text` with case, accents and width folded, as `folding(options:locale:)` with those three
    /// options and no locale. As there, only Latin, Greek and Cyrillic letters lose an accent that is
    /// one character with them, a mark that starts the text stays, and `ガ` keeps its voice mark.
    /// shortcut: the half-width Hangul letters stay as they are; add them when a note holds one.
    public static func folded(_ text: String) -> String {
        var out = String.UnicodeScalarView()
        for scalar in text.unicodeScalars {
            let wide = fullForm(scalar)
            let parts = decomposed(String(wide)).unicodeScalars
            if wide.properties.isGraphemeExtend {
                if out.isEmpty { out.append(losesAccent(wide.value) ? parts.first ?? wide : wide) }
            } else if losesAccent(wide.value) {
                out.append(contentsOf: parts.filter { !$0.properties.isGraphemeExtend })
            } else {
                out.append(wide)
            }
        }
        return String(String.UnicodeScalarView(out.flatMap { foldedCase($0).unicodeScalars }))
    }

    /// Whether the scalar loses the accent that is one character with it: the letters of Latin, Greek
    /// and Cyrillic, the angstrom sign and `≠ ≮ ≯`, but not the breathings Greek writes alone.
    private static func losesAccent(_ value: UInt32) -> Bool {
        switch value {
        case 0x1FCD...0x1FCF, 0x1FDD...0x1FDF: false
        case 0..<0x510, 0x1E00...0x1FFF, 0x212B, 0x2260, 0x226E...0x226F: true
        default: false
        }
    }

    /// Canonical decomposition, `decomposedStringWithCanonicalMapping`.
    public static func decomposed(_ text: String) -> String {
        #if canImport(Darwin)
            text.decomposedStringWithCanonicalMapping
        #else
            String(String.UnicodeScalarView(text._nfd))
        #endif
    }

    /// Canonical composition, `precomposedStringWithCanonicalMapping`.
    public static func composed(_ text: String) -> String {
        #if canImport(Darwin)
            text.precomposedStringWithCanonicalMapping
        #else
            String(String.UnicodeScalarView(text._nfc))
        #endif
    }

    /// One case for every form of a letter: `ß`, `ẞ` and `SS` give `ss`, `ς` and `Σ` give `σ`.
    private static func foldedCase(_ scalar: Unicode.Scalar) -> String {
        // The dotless i has the upper case of `i`, and the old forms of the Cyrillic letters that of the
        // usual ones; each is another letter.
        guard scalar != "\u{131}", !(0x1C80...0x1C88).contains(scalar.value) else { return String(scalar) }
        return scalar.properties.lowercaseMapping.unicodeScalars
            .flatMap { $0.properties.uppercaseMapping.unicodeScalars }.map(\.properties.lowercaseMapping).joined()
    }

    private static func foldedCase(_ character: Character) -> String {
        character.unicodeScalars.map(foldedCase).joined()
    }

    /// The usual form of a full-width or half-width letter; any other scalar as it is.
    private static func fullForm(_ scalar: Unicode.Scalar) -> Unicode.Scalar {
        switch scalar.value {
        case 0xFF01...0xFF5E: Unicode.Scalar(scalar.value - 0xFEE0) ?? scalar
        case 0xFF5F: "\u{2985}"
        case 0xFF60: "\u{2986}"
        case 0xFF61...0xFF9F: katakana[Int(scalar.value - 0xFF61)]
        case 0xFFE0...0xFFE6: signs[Int(scalar.value - 0xFFE0)]
        case 0xFFE8...0xFFEE: shapes[Int(scalar.value - 0xFFE8)]
        default: scalar
        }
    }

    /// What U+FF61 to U+FF9F are the half-width form of, in order.
    private static let katakana = Array(
        "。「」、・ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン\u{3099}\u{309A}"
            .unicodeScalars)
    /// What U+FFE0 to U+FFE6 are the full-width form of, in order; the macron, U+FFE3, stays.
    private static let signs = Array("\u{A2}\u{A3}\u{AC}\u{FFE3}\u{A6}\u{A5}\u{20A9}".unicodeScalars)
    /// What U+FFE8 to U+FFEE are the half-width form of, in order.
    private static let shapes = Array("│←↑→↓■○".unicodeScalars)
}

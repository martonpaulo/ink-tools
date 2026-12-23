import PortableFoundation

/// The Swift reader of the language registry (#500), over `LanguageData`, which
/// `scripts/language_registry.py` generates from Unicode CLDR. It gives the same answers as the
/// TypeScript, Python and Java readers: `registry/languages/cases.json` is the case table each runs.
///
/// Inside, a language is its BCP 47 tag (`pt-BR`); each outside form is made only here: `pt_BR` on
/// the tablet, `pt` for Wikipedia, `por` for Apertium, `PT` in a label, `es-ES>pt-BR` for a pair.
public enum Languages {
    /// A language the registry does not hold.
    public struct Unknown: Error, Equatable {
        public let language: String
    }

    struct Entry {
        let alpha3: String
        let region: String?
        let letters: Set<String>
        let fold: [String: String]
    }

    static let latinAscii: [String: String] = pairs(LanguageData.latinAscii[...])
    static let wikipedia: [String: String] = pairs(LanguageData.wikipedia[...])
    static let entries: [String: Entry] = {
        var folds: [String: [String: String]] = [:]
        for row in LanguageData.folds { folds[row[0]] = pairs(row.dropFirst()) }
        var map: [String: Entry] = [:]
        for row in LanguageData.languages {
            let code = row[0] ?? ""
            let letters = (row[4] ?? "").split(separator: " ").map(String.init)
            map[code] = Entry(alpha3: row[1] ?? code, region: row[3], letters: Set(letters), fold: folds[code] ?? [:])
        }
        return map
    }()

    static func pairs(_ flat: ArraySlice<String>) -> [String: String] {
        var map: [String: String] = [:]
        var items = flat.makeIterator()
        while let key = items.next(), let value = items.next() { map[key] = value }
        return map
    }

    static func base(_ language: String) -> String {
        String(language.split(separator: "-", maxSplits: 1).first ?? "")
    }

    static func entry(_ language: String) throws -> Entry {
        guard let found = entries[base(language)] else { throw Unknown(language: language) }
        return found
    }

    static func stripMarks(_ text: String) -> String {
        var out = String.UnicodeScalarView()
        for scalar in text.decomposedStringWithCanonicalMapping.unicodeScalars {
            switch scalar.properties.generalCategory {
            case .nonspacingMark, .spacingMark, .enclosingMark: continue
            default: out.append(scalar)
            }
        }
        return String(out)
    }

    /// The text's code points after NFC, each as a string, as the TypeScript reader reads `[...text]`.
    static func points(_ text: String) -> [String] {
        text.unicodeScalars.map { String($0) }
    }

    /// The text with each Latin letter in ASCII and its case kept: «Limão» reads «Limao», «Æ» «AE».
    public static func withoutAccents(_ text: String) -> String {
        var out = ""
        for ch in points(text.precomposedStringWithCanonicalMapping) {
            let upper = ch.uppercased()
            if upper.unicodeScalars.count > 1 {
                // A letter whose upper case is two letters (ß → SS) folds as those letters, its case kept.
                let letters = points(upper).map { latinAscii[$0] ?? stripMarks($0) }.joined()
                out += ch == upper ? letters : letters.lowercased()
            } else if let replaced = latinAscii[upper] {
                out += ch == upper ? replaced : replaced.lowercased()
            } else {
                out += stripMarks(ch)
            }
        }
        return out
    }

    /// The text in the language's grid letters, upper case, or nil when a letter has no place in the
    /// grid: a grid letter stays, any other goes through the language's own CLDR transform, then
    /// Latin-ASCII, then loses its marks.
    public static func foldToGrid(_ text: String, language: String) throws -> String? {
        let found = try entry(language)
        let folded = points(text.precomposedStringWithCanonicalMapping.uppercased())
            .map { found.letters.contains($0) ? $0 : found.fold[$0] ?? latinAscii[$0] ?? stripMarks($0) }
            .joined()
        guard !folded.isEmpty, points(folded).allSatisfy(found.letters.contains) else { return nil }
        return folded
    }

    /// The BCP 47 tag with CLDR's likely region: `pt` → `pt-BR`; a tag with a region stays.
    public static func languageTag(_ language: String) throws -> String {
        if language.contains("-") { return language }
        guard let region = try entry(language).region else { return language }
        return "\(language)-\(region)"
    }

    /// The tablet's form of a tag: `pt_BR`.
    public static func tabletLocale(_ language: String) throws -> String {
        try languageTag(language).replacingOccurrences(of: "-", with: "_")
    }

    /// The Wikipedia subdomain: the base code, unless the registry names another.
    public static func wikipediaCode(_ language: String) -> String {
        wikipedia[base(language)] ?? base(language)
    }

    /// Apertium's ISO 639-3 code: `por`.
    public static func apertiumCode(_ language: String) throws -> String {
        try entry(language).alpha3
    }

    /// The short label a button shows: `PT`.
    public static func languageLabel(_ language: String) -> String {
        base(language).uppercased()
    }

    /// A translation pair's id: `es-ES>pt-BR`.
    public static func pairId(_ source: String, _ target: String) throws -> String {
        "\(try languageTag(source))>\(try languageTag(target))"
    }
}

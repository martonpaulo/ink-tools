// Find and Replace inside typed text boxes, and the spelling language of a box (#344). Pure.
import PortableFoundation

public enum TextReplacement {
    /// Where `query` is in `text`, left to right with no overlap, case ignored, as TextEdit's
    /// find does by default. An empty query is nowhere.
    public static func ranges(of query: String, in text: String) -> [Range<String.Index>] {
        var found: [Range<String.Index>] = []
        var start = text.startIndex
        while !query.isEmpty,
            let range = text.range(of: query, options: .caseInsensitive, range: start..<text.endIndex)
        {
            found.append(range)
            start = range.upperBound
        }
        return found
    }

    /// `text` with the occurrence at `occurrence` of `query`, or every one when nil, replaced.
    public static func replacing(
        _ query: String, with replacement: String, in text: String, occurrence: Int? = nil
    ) -> String {
        let all = ranges(of: query, in: text)
        let chosen = occurrence.map { all.indices.contains($0) ? [all[$0]] : [] } ?? all
        var out = ""
        var start = text.startIndex
        for range in chosen {
            out += text[start..<range.lowerBound]
            out += replacement
            start = range.upperBound
        }
        return out + text[start...]
    }
}

public enum SpellingLanguage {
    /// The spelling checker's language for a note written in `note` (the `.note` header's value,
    /// `pt_BR`, or `none`): the same one, else one of the same base language. Nil leaves the
    /// checker on the Mac's own languages.
    public static func pick(note: String?, available: [String]) -> String? {
        guard let note, note != "none", !note.isEmpty else { return nil }
        let wanted = note.replacingOccurrences(of: "-", with: "_")
        if available.contains(wanted) { return wanted }
        let base = wanted.prefix { $0 != "_" }
        return available.first { $0 == base } ?? available.first { $0.prefix { $0 != "_" } == base }
    }
}

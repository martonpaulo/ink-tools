import Foundation

// The find's words about the pages it could not read and the results on a page (#900); its other
// words are in Copy+Window.swift.
extension Copy {
    /// The results on a Contact Sheet page, beside its number and for VoiceOver: «3 results».
    static func findResults(_ count: Int) -> String {
        count == 1 ? String(localized: "1 result") : String(localized: "\(count) results")
    }

    /// The find's result and the pages that are not in it: «3 of 12, 2 pages not read».
    static func findUnread(_ result: String, _ pages: Int) -> String {
        pages == 1
            ? String(localized: "\(result), 1 page not read") : String(localized: "\(result), \(pages) pages not read")
    }

    /// The same in a narrow bar: «3 of 12, 2 not read».
    static func findUnreadShort(_ result: String, _ pages: Int) -> String {
        String(localized: "\(result), \(pages) not read")
    }

    /// The status's tooltip and spoken label: what the count of pages means.
    static func findUnreadHelp(_ result: String, _ pages: Int) -> String {
        pages == 1
            ? String(
                localized:
                    "\(result). The handwriting on 1 page could not be fully read, so some of its words may be missing. Ink Pages tries again when you change or reopen the note."
            )
            : String(
                localized:
                    "\(result). The handwriting on \(pages) pages could not be fully read, so some of their words may be missing. Ink Pages tries again when you change or reopen the note."
            )
    }
}

import Foundation

// The find bar's words about the pages it could not read (#900); its other words are in
// Copy+Window.swift.
extension Copy {
    /// The find's result and the pages that are not in it: «3 of 12, 2 pages not read».
    static func findUnread(_ result: String, _ pages: Int) -> String {
        pages == 1
            ? String(localized: "\(result), 1 page not read") : String(localized: "\(result), \(pages) pages not read")
    }

    /// The status's tooltip and spoken label: what the count of pages means.
    static func findUnreadHelp(_ result: String, _ pages: Int) -> String {
        pages == 1
            ? String(
                localized:
                    "\(result). The handwriting on 1 page could not be read, so its words are not found. Ink Pages tries again when you change or reopen the note."
            )
            : String(
                localized:
                    "\(result). The handwriting on \(pages) pages could not be read, so their words are not found. Ink Pages tries again when you change or reopen the note."
            )
    }
}

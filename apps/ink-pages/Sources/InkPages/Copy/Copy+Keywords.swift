import Foundation
import InkPagesKit

/// The Keywords sidebar's words (#346).
nonisolated extension Copy {
    static let keywords = String(localized: "Keywords")
    static let noKeywordsTitle = String(localized: "No Keywords")

    static func keywordsPage(_ page: Int) -> String { String(localized: "Page \(page)") }

    static let noKeywordsNext = String(
        localized:
            "Type a keyword below to add it to this page.")
    static let noKeywordsReadOnly = String(
        localized: "To add a keyword, open the note from the tablet.")

    static func addKeywordPrompt(_ page: Int) -> String { String(localized: "Add Keyword to Page \(page)") }

    static let keywordsFailedTitle = String(localized: "The Keywords cannot be read")
    static let keywordsFailedNext = String(
        localized: "The pages still show. Open the note from the tablet again to see its Keywords.")

    static func addKeywordHelp(_ page: Int) -> String {
        String(localized: "Adds a keyword to page \(page), the page in view. Press Return to add it.")
    }

    /// Why the add field is off: a Revert to Backup is running.
    static let keywordsWaitForRestore = String(localized: "A keyword can be added once the backup is put back.")
    /// The help of the mark on a keyword still on its way.
    static let keywordOnItsWay = String(localized: "On its way to the tablet")

    static func keywordOnItsWayLabel(_ text: String, _ page: Int, _ count: Int) -> String {
        String(localized: "\(text), page \(page) of \(count), on its way to the tablet")
    }

    static let addKeyword = String(localized: "Add Keyword")
    static let removeKeyword = String(localized: "Remove Keyword")

    static func keywordLabel(_ text: String, _ page: Int, _ count: Int) -> String {
        String(localized: "\(text), page \(page) of \(count)")
    }

    static func refusal(_ refusal: KeywordRefusal) -> String {
        switch refusal {
        case .empty: String(localized: "Type the keyword first.")
        case .tooLong: String(localized: "A keyword holds at most \(KeywordText.maxLength) characters.")
        case .lineBreak: String(localized: "A keyword holds one line.")
        }
    }
}

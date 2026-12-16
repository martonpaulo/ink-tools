import Foundation
import InkPagesKit

/// The words of page edits and of Change Template.
nonisolated extension Copy {
    // MARK: Pages (#329)

    static let insertPageEllipsis = String(localized: "Insert Page…")
    static let deletePageEllipsis = String(localized: "Delete Page…")

    /// Delete Page… for one page, «Delete 3 Pages…» for several (#329).
    static func deletePagesEllipsis(_ count: Int) -> String {
        count > 1 ? String(localized: "Delete \(count) Pages…") : deletePageEllipsis
    }

    static func beforePage(_ page: Int) -> String {
        String(localized: "Before Page \(page)")
    }

    static let insertPageTitle = String(localized: "Insert Page")
    static let insertPlace = String(localized: "Place")
    static let template = String(localized: "Template")

    static func afterPage(_ page: Int) -> String {
        String(localized: "After Page \(page)")
    }

    static let insert = String(localized: "Insert")
    static let delete = String(localized: "Delete")
    static let lastPageStays = String(localized: "A note keeps at least one page.")

    static func deletePageTitle(_ page: Int) -> String {
        String(localized: "Delete page \(page)?")
    }

    /// The confirmation's title: the page by its number, or how many pages, from 0-based `pages`.
    static func deletePagesTitle(_ pages: [Int]) -> String {
        pages.count == 1 ? deletePageTitle(pages[0] + 1) : String(localized: "Delete \(pages.count) pages?")
    }

    /// The confirmation's message, naming each page of several by its number, from 0-based `pages`.
    static func deletePagesMessage(_ pages: [Int]) -> String {
        guard pages.count > 1 else {
            return String(localized: "The tablet deletes the page with its ink. Edit › Undo puts it back.")
        }
        let numbers = pages.map { String($0 + 1) }.formatted(.list(type: .and))
        return String(localized: "The tablet deletes pages \(numbers) with their ink. Edit › Undo puts them back.")
    }

    // MARK: Change Template (#337)

    /// Edit › Change Template… and the page list's item.
    static let changeTemplateEllipsis = String(localized: "Change Template…")
    /// The sheet's title.
    static let changeTemplateTitle = String(localized: "Change Template")

    /// The 1-based numbers of 0-based `pages`, as a list: «2 and 3».
    static func pageNumbers(_ pages: [Int]) -> String {
        pages.map { String($0 + 1) }.formatted(.list(type: .and))
    }

    /// How many selected pages the sheet names one by one before it counts them.
    static let pagesNamed = 3

    /// The sheet's choice of the selected pages, from 0-based `pages`: each page by its number up
    /// to `pagesNamed`, then how many.
    static func selectedPages(_ pages: [Int]) -> String {
        if pages.count == 1 { return String(localized: "Page \(pages[0] + 1)") }
        return pages.count <= pagesNamed
            ? String(localized: "Pages \(pageNumbers(pages))") : String(localized: "Selected Pages (\(pages.count))")
    }

    /// The confirmation's button: the change and the pages it changes, from 0-based `pages`.
    static func changePages(_ pages: [Int]) -> String {
        pages.count == 1
            ? String(localized: "Change Page \(pages[0] + 1)") : String(localized: "Change \(pages.count) Pages")
    }

    /// The sheet's choice of which pages change.
    static let templatePages = String(localized: "Pages")

    static func allPages(_ count: Int) -> String {
        String(localized: "All Pages (\(count))")
    }

    /// The sheet's button.
    static let change = String(localized: "Change")

    /// The confirmation's title before a change that hides content or drops a PDF background.
    static func changeTemplateAskTitle(_ pages: [Int]) -> String {
        pages.count == 1
            ? String(localized: "Change the template of page \(pages[0] + 1)?")
            : String(localized: "Change the template of \(pages.count) pages?")
    }

    /// The confirmation's message: the pages whose content the new template hides, then the pages
    /// that lose their PDF background, which only Undo brings back, or else the undo; each page by
    /// its number, from 0-based lists.
    static func changeTemplateWarning(hidden: [Int], pdf: [Int]) -> String {
        var lines: [String] = []
        if !hidden.isEmpty {
            lines.append(
                hidden.count == 1
                    ? String(
                        localized:
                            "Some content of page \(pageNumbers(hidden)) falls outside the new template and is hidden.")
                    : String(
                        localized:
                            "Some content of pages \(pageNumbers(hidden)) falls outside the new template and is hidden."
                    ))
        }
        if pdf.isEmpty {
            lines.append(String(localized: "Edit › Undo puts the old template back."))
        } else {
            lines.append(
                pdf.count == 1
                    ? String(
                        localized:
                            "Page \(pageNumbers(pdf)) loses its PDF background. Only Edit › Undo can bring it back.")
                    : String(
                        localized:
                            "Pages \(pageNumbers(pdf)) lose their PDF background. Only Edit › Undo can bring it back."))
        }
        return lines.joined(separator: " ")
    }

    static let readingTemplates = String(localized: "Reading the tablet's templates…")
    /// Insert pressed while the list loads (#531): the page is added once the list is read.
    static let insertWaits = String(localized: "The page is added once the tablet's templates are read.")
    static let customTemplates = String(localized: "Custom")

    /// Why the sheet offers only the note's own templates, or none, then `reason`: the plain cause
    /// and the next step. The list is read again when the sheet opens (#451).
    static func templatesFailed(_ reason: String, noteHasTemplates: Bool) -> String {
        noteHasTemplates
            ? String(localized: "Only this note's templates are shown: the tablet's list did not load. \(reason)")
            : String(
                localized:
                    "The tablet's list did not load, and no page of this note uses a template the Mac can send. \(reason)"
            )
    }

    /// The step after a list the tablet did not send: the sheet reads it again when it opens (#451).
    static let templatesNext = String(
        localized: "Check that the tablet is connected and awake, then open Insert Page again.")

    /// The plain cause of a list the tablet did not send, and the step that fits it (#531). inkctl's
    /// own words stay out of the sheet: they can carry a hint for the developer, such as an `adb`
    /// command.
    static func templatesCause(_ failure: InkctlFailure) -> String {
        switch failure {
        case .missing: "\(missingTitle). \(missingNext)"
        case .notConnected: thenNext(String(localized: "The Mac cannot reach the tablet."))
        case .notFound, .failed, .cancelled, .refused, .unanswered:
            thenNext(String(localized: "The tablet's answer could not be read."))
        case .helperOff: failure.words
        }
    }

    /// The reason of a list the tablet did not send within the sheet's limit (#531), and the step.
    static func templatesTimedOut(_ limit: Duration) -> String {
        thenNext(String(localized: "The tablet did not answer within \(limit.components.seconds) seconds."))
    }

    /// A template list's cause, then the step that reads the list again.
    private static func thenNext(_ cause: String) -> String { "\(cause) \(templatesNext)" }

    /// A template's name as the picker shows it: a system one from its id, a custom one by its file name.
    static func templateName(_ choice: PageTemplateChoice) -> String {
        choice.isCustom ? choice.name : templateName(choice.value)
    }

    /// A template's name as the menu shows it, from its style: `style_8mm_ruled` reads «8mm ruled».
    /// shortcut: made from the style id, since the tablet's list names each system template only by
    /// its id (sn-plugin-lib 0.2.3 answers `name`, `vUri`, `hUri`, #451); use the tablet's own words
    /// if a later list gives them.
    static func templateName(_ style: String) -> String {
        let words = style.replacingOccurrences(of: "style_", with: "").replacingOccurrences(of: "_", with: " ")
        return words.prefix(1).uppercased() + words.dropFirst()
    }
}

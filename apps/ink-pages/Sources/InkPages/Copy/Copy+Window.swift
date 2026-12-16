import Foundation
import InkPagesKit

/// The note window's words: the sidebar, Find, Share, a live note and Open from Tablet.
nonisolated extension Copy {
    // MARK: Note window

    static let pages = String(localized: "Pages")
    static let loadingPage = String(localized: "Drawing the page…")
    static let pageFailedTitle = String(localized: "This page cannot be drawn")
    static let pageFailedNext = String(localized: "Look at another page, or open the note from the tablet.")
    static let unreadableTitle = String(localized: "This file is not a note the app can read")
    static let unreadableNext = String(localized: "Open another .note file, or open the note from the tablet.")
    static let turnedOffTitle = String(localized: "Notes cannot be opened in this version")
    static let noPagesTitle = String(localized: "This note has no pages")
    static let noPagesNext = String(localized: "Open another .note file.")
    static let openAnother = String(localized: "Open Another File…")
    static let pageHasNoImage = String(localized: "The page has no image.")

    // MARK: Find, Headings and copy (#322, #331, #323)

    static let findMenu = String(localized: "Find")
    static let findItem = String(localized: "Find…")
    static let findAndReplaceItem = String(localized: "Find and Replace…")
    static let replaceWith = String(localized: "Replace with")
    static let replaceMatch = String(localized: "Replace")
    static let replaceAll = String(localized: "Replace All")
    static let textBoxes = String(localized: "Text Boxes")
    static let replaceWouldEmptyBox = String(
        localized: "A text box was not changed: replacing would leave it empty. Delete the box instead.")
    static let findNext = String(localized: "Find Next")
    static let findPrevious = String(localized: "Find Previous")
    static let findInNote = String(localized: "Find in Note")
    static let previousMatch = String(localized: "Previous Match")
    static let nextMatch = String(localized: "Next Match")
    static let done = String(localized: "Done")
    static let noResults = String(localized: "No results")
    /// The find bar's scope menu (#359).
    static let findScope = String(localized: "Look In")
    static let allText = String(localized: "All Text")
    /// The tablet's word for its five-star marks, beside Headings and Keywords.
    static let stars = String(localized: "Stars")
    static let noStarsTitle = String(localized: "No Stars")
    static let starsFailedTitle = String(localized: "The Stars cannot be read")
    static let sidebarShows = String(localized: "Sidebar")
    /// The toolbar's sidebar button, named as View › Toggle Sidebar (#460).
    static let toggleSidebar = String(localized: "Toggle Sidebar")
    static let headings = String(localized: "Headings")
    static let heading = String(localized: "Heading")
    static let noHeadingsTitle = String(localized: "No Headings")
    static let noHeadingsNext = String(localized: "Select text or ink, then choose Format › Heading.")
    static let noHeadingsReadOnly = String(localized: "To add a Heading, open the note from the tablet.")
    static let headingsFailedTitle = String(localized: "The Headings cannot be read")
    /// The Headings or the Keywords of a note could not be read.
    static let listFailedNext = String(
        localized: "The pages still show. To try again, open the note from the tablet.")
    static let copyPageAsText = String(localized: "Copy Page as Text")
    static let copySelectionAsText = String(localized: "Copy Selection as Text")
    static let toolsMenu = String(localized: "Tools")
    static let copyNoteAsText = String(localized: "Copy Note as Text")
    static let textNotReady = String(localized: "The handwriting is still being read.")
    static let pageHasNoWords = String(localized: "This page has no recognized words.")
    static let selectionHasNoWords = String(localized: "The selection has no recognized words.")
    static let untitledNote = String(localized: "Note")
    /// The note as a PDF of vector ink with its words searchable, named as Preview's File › Export
    /// as PDF… (#365, #364).
    static let exportPDF = String(localized: "Export as PDF…")
    static let exportPageSVG = String(localized: "Export Page as SVG…")
    static let exportVectorHelp = String(localized: "The ink as sharp outlines, over the page's template.")
    static let exportPDFHelp = String(
        localized: """
            The ink as sharp outlines, over the page's template; its recognized words can be \
            searched and copied.
            """)
    static let exportMarkdown = String(localized: "Export as Markdown…")
    /// The PDF export before the handwriting is read (#364).
    static let wordsNotReadTitle = String(localized: "The handwriting is still being read")
    static let wordsNotReadNext = String(
        localized: """
            Export the PDF now and its handwriting cannot be searched or copied. Wait until the \
            reading ends to include it.
            """)
    static let exportWithoutWords = String(localized: "Export Without Words")
    static let exportMarkdownHelp = String(
        localized: "The Headings, text boxes and recognized words, page by page, as Markdown or plain text.")
    static let exportFailed = String(localized: "The note could not be exported")

    // MARK: Share (#467)

    /// The toolbar's Share button.
    static let share = String(localized: "Share")
    /// The two items of the toolbar's Share menu and of the File menu.
    static let shareNote = String(localized: "Share Note")
    static let sharePage = String(localized: "Share Page")
    /// Why a Share item is off: no note file, no page in view, or edits on their way.
    static let shareNeedsFile = String(localized: "Open the note from a file to share it.")
    static let shareNeedsPage = String(localized: "Go to a page to share it.")
    static let shareNoteWaits = String(localized: "The file lacks the edits on their way. Share the page.")

    // MARK: A live note (#315)

    static let syncing = String(localized: "Syncing…")
    static let tabletNotConnected = String(localized: "Tablet not connected. Connect the cable and unlock it.")
    static let notOnTablet = String(localized: "This note is not on the tablet.")
    static let copyUnreadable = String(localized: "The note copied from the tablet cannot be read.")
    static let readingHandwritingStart = String(localized: "Reading the handwriting…")

    // MARK: Open from Tablet

    static let loadingTablet = String(localized: "Reading the tablet…")
    static let notConnectedTitle = String(localized: "The tablet is not connected")
    static let notConnectedNext = String(localized: "Connect the tablet by cable or Wi-Fi, unlock it, then try again.")
    static let noNotesTitle = String(localized: "No notes in this folder")
    static let noNotesNext = String(localized: "Make a note on the tablet, then refresh.")
    static let notFoundTitle = String(localized: "This folder is not on the tablet")
    static let notFoundNext = String(localized: "Go back to the notes folder and choose again.")
    static let failedTitle = String(localized: "The tablet did not finish the request")
    static let failedDetail = String(localized: "Ink Pages could not use the tablet's answer.")
    static let failedNext = String(localized: "Check that the tablet is connected and awake, then try again.")
    static let cancelledTitle = String(localized: "The request was canceled")
    static let copyFailedTitle = String(localized: "The note could not be copied")
    static let openFailedTitle = String(localized: "The note could not be opened")
    static let reportBug = String(localized: "Report a Bug…")

    // MARK: Where the note lives (#896)

    /// The window's subtitle, as Title Case names a place in Finder.
    static func place(_ place: NotePlace) -> String {
        switch place {
        case .tablet: String(localized: "On Tablet")
        case .tabletReadOnly: String(localized: "On Tablet · Read-Only")
        case .gone: String(localized: "Not on Tablet · Read-Only")
        case .mac: String(localized: "On This Mac · Read-Only")
        }
    }
    static func placeAndPage(_ place: String, _ page: String) -> String {
        String(localized: "\(place) · \(page)", comment: "Window subtitle: where the note lives, then the page")
    }
    static let readOnlyOnMac = String(
        localized: "This note is read-only. It is a file on this Mac. To edit it, open it from the tablet.")
    static let readOnlyNoBackup = String(
        localized:
            "This note is read-only: its backup cannot be kept on this Mac. Check that the disk has free space, then open the note again."
    )

    // MARK: Copy with values

    static func pageOf(_ page: Int, _ count: Int) -> String {
        String(localized: "Page \(page) of \(count)")
    }

    static func pageOfSelected(_ page: Int, _ count: Int, _ selected: Int) -> String {
        String(localized: "Page \(page) of \(count), \(selected) selected")
    }

    static func syncedAgo(_ seconds: Int) -> String {
        String(localized: "Synced \(seconds) s ago")
    }

    /// A failure's reason as a sentence, and the retry.
    static func syncFailed(_ reason: String) -> String {
        let sentence = reason.hasSuffix(".") ? reason : reason + "."
        return String(localized: "\(sentence) The app tries again in 2 s.")
    }

    /// Which copy a window still shows while the tablet does not answer, after a space.
    static func showingCopy(from time: Date) -> String {
        String(localized: " Showing the copy from \(time.formatted(date: .omitted, time: .standard)).")
    }

    static func selectedCount(_ selected: Int) -> String {
        String(localized: "Elements selected: \(selected)")
    }

    static func templateNotShown(_ style: String) -> String {
        String(localized: "Template \(style) cannot be drawn")
    }

    static func elementsNotSelectable(_ reason: String) -> String {
        String(localized: "Nothing on this page can be selected: \(reason)")
    }

    static func copying(_ name: String) -> String {
        String(localized: "Copying \(name) from the tablet…")
    }

    static func cannotCopy(_ tabletPath: String) -> String {
        String(localized: "\(tabletPath) is not a path the app can copy.")
    }

    static func cannotOpen(_ path: String, _ reason: String) -> String {
        String(localized: "\(path): \(reason)")
    }

    static func matchOf(_ match: Int, _ count: Int) -> String {
        String(localized: "\(match) of \(count)")
    }

    /// A scope's name in the find bar's menu (#359).
    static func findScope(_ scope: FindScope) -> String {
        switch scope {
        case .allText: allText
        case .keywords: keywords
        case .headings: headings
        case .stars: stars
        }
    }

    /// The bar's status when the scope's places cannot be read (#359).
    static func findScopeFailed(_ scope: FindScope) -> String {
        switch scope {
        case .allText: noResults
        case .keywords: keywordsFailedTitle
        case .headings: headingsFailedTitle
        case .stars: starsFailedTitle
        }
    }

    /// A scope's failure with its way out, for the status's tooltip and spoken label (#359).
    static func findScopeWayOut(_ failure: String) -> String {
        String(localized: "\(failure). Choose All Text in Look In to find in all the handwriting.")
    }

    /// The bar's status when the note holds no place of the scope (#359).
    static func findScopeEmpty(_ scope: FindScope) -> String {
        switch scope {
        case .allText: noResults
        case .keywords: noKeywordsTitle
        case .headings: noHeadingsTitle
        case .stars: noStarsTitle
        }
    }

    /// The scope menu's help: «Look In: Headings» (#359).
    static func lookIn(_ scope: FindScope) -> String {
        String(localized: "\(findScope): \(findScope(scope))")
    }

    /// The find bar's count and its empty result while a scope narrows the find (#359).
    static func matchOfIn(_ match: Int, _ count: Int, _ scope: String) -> String {
        String(localized: "\(match) of \(count) in \(scope)")
    }

    static func noResultsIn(_ scope: String) -> String {
        String(localized: "No results in \(scope)")
    }

    static func readingHandwriting(_ done: Int, _ count: Int) -> String {
        String(localized: "Reading page \(done) of \(count)…")
    }

    static func headingLabel(_ text: String, _ level: Int, _ page: Int, _ count: Int) -> String {
        String(localized: "\(text), level \(level), page \(page) of \(count)")
    }
}

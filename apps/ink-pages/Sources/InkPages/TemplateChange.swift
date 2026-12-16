// A template change on route B (#337): the page of the note that stores the template's background,
// the Mac's bytes that point the chosen pages at it (`NoteWriter.changeStyle`), and Edit › Change
// Template… with its warning.
import Foundation
import InkPagesKit
import NoteFormat

extension EditSession {
    /// The page of `note` that stores `template`'s background, besides `pages`, the last one first:
    /// the page a template change points `pages` at; nil when the note stores none.
    nonisolated static func templateSource(in note: NoteFile, pages: [Int], template: String) -> Int? {
        let choice = PageTemplateChoice.of(value: template)
        return note.pages.indices.last { place in
            !pages.contains(place) && note.pages[place].style.map(choice.matches(style:)) == true
        }
    }

    /// The note with `pages` on `template`. With `scratchAdded`, the template's page is the scratch
    /// page the write path added last, which leaves the note; a last page on another template is
    /// refused, so no page takes a background the owner did not pick.
    nonisolated static func templateBytes(_ note: NoteFile, pages: [Int], template: String, scratchAdded: Bool)
        throws -> Data
    {
        let found = templateSource(in: note, pages: pages, template: template)
        guard let source = found, !scratchAdded || source == note.pages.count - 1 else {
            throw NoteFormatError.badPage(scratchAdded ? note.pages.count - 1 : pages.min() ?? 0)
        }
        try NoteCheck.requireKept(note)
        let written = try NoteWriter.changeStyle(note, pages: pages, like: source, droppingSource: scratchAdded)
        return Data(
            try NoteCheck.proved(
                written, from: note, order: note.pages.indices.filter { !scratchAdded || $0 != source },
                restyled: Set(pages), template: note.pages[source].style))
    }

    /// The note with page `from` at the place `to`, proved to keep everything else (#891).
    nonisolated static func movedBytes(_ note: NoteFile, from: Int, to: Int) throws -> Data {
        try NoteCheck.requireKept(note)
        let written = try NoteWriter.movePage(note, from: from, to: to)
        var order = Array(note.pages.indices)
        order.insert(order.remove(at: from), at: to)
        return Data(try NoteCheck.proved(written, from: note, order: order))
    }
}

/// Edit › Change Template… of the selected pages or all pages (#337): one edit and one Undo on the
/// Mac's route B, asked first when it would hide content or drop a PDF background.
extension EditSession {
    /// A template change that hides content or drops a PDF background, before the window's
    /// confirmation (#337): the pages it changes, the template, and why it asks.
    struct TemplateChangeWarning: Equatable {
        let pages: [Int]
        let template: String
        /// The pages where an element leaves the page the new template gives.
        let hidden: [Int]
        /// The pages on a PDF template, which the tablet's list cannot give back.
        let pdf: [Int]
    }

    /// Changes the template of `pages` (each from 0) to `template` as one edit and one Undo, or asks
    /// first when the change would hide content or drop a PDF background. A page already on the
    /// template is left out, and a change with no page left sends nothing; false then.
    @discardableResult
    func askTemplateChange(pages: [Int], template: String) -> Bool {
        let targets = templateTargets(pages, template: template)
        // The Mac writes a template change's bytes: never asked while its writer is off (#294).
        guard canWriteOnMac, !targets.isEmpty else { return false }
        let warning = TemplateChangeWarning(
            pages: targets, template: template, hidden: hiddenPages(targets, template: template),
            pdf: targets.filter { shown.pages[$0].style?.hasPrefix(Self.pdfStyle) == true })
        guard warning.hidden.isEmpty, warning.pdf.isEmpty else {
            templateChangeAsked = warning
            return true
        }
        return record(.changeTemplate(pages: targets, template: template))
    }

    /// The pages of `pages` a change to `template` changes, lowest first: each once, in the note,
    /// and not on the template already.
    func templateTargets(_ pages: [Int], template: String) -> [Int] {
        let choice = PageTemplateChoice.of(value: template)
        return Set(pages).sorted().filter { page in
            shown.pages.indices.contains(page) && shown.pages[page].style.map(choice.matches(style:)) != true
        }
    }

    /// The confirmed change of `warning`'s pages.
    @discardableResult
    func changeTemplate(_ warning: TemplateChangeWarning) -> Bool {
        record(.changeTemplate(pages: warning.pages, template: warning.template))
    }

    /// The style a page on a PDF template has (`docs/supernote.md` › Note file format).
    static let pdfStyle = "user_pdf_"

    /// The pages of `pages` whose content `template` would hide (`HiddenContent`). shortcut: every
    /// template in the Manta's list keeps the page's size (device round of #337, 2026-11-27), so the
    /// new size is the page's own and nothing is read; read the template's size once a landscape
    /// template is in the list.
    /// A page whose elements cannot be read counts as hiding content: the warning is never skipped
    /// for a page the Mac could not check.
    func hiddenPages(_ pages: [Int], template: String) -> [Int] {
        var unread: [Int] = []
        let changes = pages.compactMap { page -> PageChange? in
            let size = pageSize(page)
            let new = templateSize(template, size)
            guard new != size else { return nil }
            guard let elements = try? shown.elements(page: page) else {
                unread.append(page)
                return nil
            }
            let boxes = elements.map(\.bounds).map {
                EditRect(left: Int($0.minX), top: Int($0.minY), right: Int($0.maxX), bottom: Int($0.maxY))
            }
            return PageChange(
                page: page, boxes: boxes, width: size.width, height: size.height, newWidth: new.width,
                newHeight: new.height)
        }
        return (HiddenContent.pages(changes) + unread).sorted()
    }
}

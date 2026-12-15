import CoreTransferable
import NoteFormat
import SwiftUI
import UniformTypeIdentifiers

/// What Share offers for the note in front (#467), as Preview's Share button does for its
/// document: the note's file, and the page in view as PNG and PDF. Nothing without a note file.
struct NoteShare {
    /// The note's own file, as the Finder shares it; nil while edits shown in the window are still
    /// on their way to it, so the file would not hold what the window shows.
    let file: URL?
    /// The page in view, as the window shows it, or nil when no page is current.
    let page: SharedPage?

    /// The offer for the note at `file`, whose page `page` (from 0) is in view, with `editsOnTheirWay`
    /// edits the window shows and the file does not hold yet; nil with no file.
    static func offer(file: URL?, note: NoteFile?, page: Int?, name: String, editsOnTheirWay: Int = 0) -> NoteShare? {
        guard let file else { return nil }
        let shared = note.flatMap { note in
            page.map { SharedPage(note: note, page: $0, name: PageExport.name(note: name, page: $0)) }
        }
        return NoteShare(file: editsOnTheirWay == 0 ? file : nil, page: shared)
    }
}

/// One page of a note, drawn only when the app it is shared with asks for it: PNG first, then PDF.
struct SharedPage: Transferable {
    let note: NoteFile
    /// The page's index, from 0.
    let page: Int
    /// The file name it is shared under, without its extension.
    let name: String

    func png() throws -> Data { try PageExport.png(PageExport.image(of: note, page: page)) }
    func pdf() throws -> Data { try PageExport.pdf(PageExport.image(of: note, page: page)) }

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .png) { try $0.png() }
            .suggestedFileName { $0.name }
        DataRepresentation(exportedContentType: .pdf) { try $0.pdf() }
            .suggestedFileName { $0.name }
    }
}

/// Share Note and Share Page, each the platform's share menu: in the toolbar under one Share
/// button, and in the File menu.
struct ShareItems: View {
    let share: NoteShare?

    var body: some View {
        // A share menu needs an item, so an item with nothing to share stands disabled, saying why.
        if let file = share?.file {
            ShareLink(Copy.shareNote, item: file)
        } else {
            Button(Copy.shareNote) {}.disabled(true)
                .help(share == nil ? Copy.shareNeedsFile : Copy.shareNoteWaits)
        }
        if let page = share?.page {
            ShareLink(Copy.sharePage, item: page, preview: SharePreview(page.name))
        } else {
            Button(Copy.sharePage) {}.disabled(true).help(share == nil ? Copy.shareNeedsFile : Copy.shareNeedsPage)
        }
    }
}

extension FocusedValues {
    /// What File › Share offers for the notebook window in front.
    @Entry var noteShare: NoteShare?
}

/// File › Share Note and Share Page (#467), disabled with no note in front.
struct ShareCommands: View {
    @FocusedValue(\.noteShare) private var share

    var body: some View {
        ShareItems(share: share)
    }
}

// What the editor draws while an add or a delete of a page is on its way to the tablet (#329).
// Each call returns an in-memory copy for drawing only: it is never written to a file or sent,
// as the tablet applies those edits itself.
import PortableFoundation

public enum NotePreview {
    /// The note with a page of no ink at `index` (from 0, up to the page count), on the template of
    /// page `source`: `NoteWriter.addPage`'s page, of a stand-in id. With `keepsTemplate` false the
    /// page is blank too: the computer has no picture of a template no page of the note uses, so it
    /// draws white until the tablet's page comes back (#451).
    public static func insertingPage(
        _ file: NoteFile, at index: Int, like source: Int, keepsTemplate: Bool = true
    ) throws -> NoteFile {
        guard file.pages.indices.contains(source) else { throw NoteFormatError.badPage(source) }
        let id = "\(file.pages[source].metadata["PAGEID"] ?? "")-added-\(index)"
        return try NoteFile(
            bytes: try NoteWriter.addPage(file, at: index, like: source, pageID: id, keepsTemplate: keepsTemplate))
    }

    /// The note without page `index` (from 0): `NoteWriter.removePage`'s. The last page is never removed.
    public static func removingPage(_ file: NoteFile, at index: Int) throws -> NoteFile {
        try NoteFile(bytes: try NoteWriter.removePage(file, at: index))
    }
}

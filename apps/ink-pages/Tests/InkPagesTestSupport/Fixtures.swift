import Foundation
import NoteFormat

/// The reader's test notebooks, made on the tablet (NoteFormat/Tests/NoteFormatTests/Fixtures).
public enum Fixtures {
    public static let folder = URL(filePath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appending(path: "NoteFormat/Tests/NoteFormatTests/Fixtures", directoryHint: .isDirectory)

    /// `landscape.note` (#291) and `custom-template.note` (#308) are synthetic, not made on the tablet.
    public static let notes = [
        "blank.note", "content.note", "landscape.note", "templates.note", "custom-template.note",
    ]

    public static func data(_ name: String) throws -> Data {
        try Data(contentsOf: folder.appending(path: name))
    }

    public static func note(_ name: String) throws -> NoteFile {
        try NoteFile(data: data(name))
    }

    /// `content.note` with its first element record's point count past the record, so page 1
    /// draws while its elements cannot be read (#459).
    public static func damagedElementsNote() throws -> NoteFile {
        var bytes = [UInt8](try data("content.note"))
        let note = try NoteFile(data: Data(bytes))
        guard let block = note.pages[0].metadata.address("TOTALPATH") else { throw CocoaError(.fileReadCorruptFile) }
        // The block's length and count, the record's 212 bytes from its length word, then the
        // count of its disabled areas (none): the point count.
        let points = block + 4 + 4 + 212 + 4
        bytes.replaceSubrange(points..<(points + 4), with: [0xFF, 0xFF, 0xFF, 0x00])
        return try NoteFile(data: Data(bytes))
    }

    /// `custom-template.note` with its template picture's signature broken, so the reader cannot
    /// draw the template (#308).
    public static func damagedTemplateNote() throws -> NoteFile {
        var bytes = [UInt8](try data("custom-template.note"))
        let signature: [UInt8] = [0x89, 0x50, 0x4e, 0x47]
        guard let start = bytes.indices.first(where: { bytes[$0...].starts(with: signature) }) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        bytes[start] = 0
        return try NoteFile(data: Data(bytes))
    }
}

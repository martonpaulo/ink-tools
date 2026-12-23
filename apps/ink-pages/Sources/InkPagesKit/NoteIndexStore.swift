// Where the word indexes of the notes are kept on this computer (#321).
import PortableFoundation

/// The index files of every note opened, one per note content, in a folder of the Caches.
public struct NoteIndexStore: Sendable {
    public let root: URL

    public init(root: URL) {
        self.root = root
    }

    /// The index of the note whose bytes hash to `digest`, read for `languages`; nil when there is
    /// none, or it was written by another format version or for other languages.
    public func index(digest: String, languages: [String]) -> NoteIndex? {
        guard let data = try? Data(contentsOf: file(digest)),
            let index = try? JSONDecoder().decode(NoteIndex.self, from: data),
            index.formatVersion == NoteIndex.formatVersion, index.languages == languages
        else { return nil }
        return index
    }

    public func save(_ index: NoteIndex, digest: String) throws {
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        try JSONEncoder().encode(index).write(to: file(digest), options: .atomic)
    }

    func file(_ digest: String) -> URL {
        root.appending(path: "\(digest).json")
    }
}

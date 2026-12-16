import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

@testable import InkPages
@testable import NoteFormat

/// What the Mac writes is proved before it replaces the note (#891): a note with a part the reader
/// does not know is never written again by the Mac.
@MainActor
@Suite final class ProvedWriteTests {
    let folder: URL
    let copy: URL
    let unknown: Data
    let tablet: FakeTablet

    init() throws {
        let original: Data
        (folder, copy, original) = try FakeTablet.fixtureCopy("ink-pages-proved")
        unknown = try Self.withUnknownPart(original)
        try unknown.write(to: copy)
        tablet = FakeTablet(note: unknown)
    }

    deinit {
        try? FileManager.default.removeItem(at: folder)
    }

    /// The note with one more footer key, which names a block no version of the reader knows.
    nonisolated static func withUnknownPart(_ data: Data) throws -> Data {
        let file = try NoteFile(data: data)
        let end = NoteWriter.footerAddress(file)
        let pair = Metadata.Pair(key: "AUDIO_0001", value: String(end))
        let body = Array(file.bytes[..<end]) + NoteWriter.lengthPrefixed([1, 2, 3])
        return Data(try NoteWriter.withFooter(file, prefix: body, pairs: file.footer.pairs + [pair]))
    }

    @Test func aPageMoveOfANoteWithAnUnknownPartIsRefusedWithTheReason() async throws {
        let path = EditSession.writePath(
            tablet: tablet, backups: NoteBackups(folder: folder.appending(path: "Backups")))
        let move = TabletOperation(
            note: FakeTablet.note, baseHash: try EditSession.hash(copy), page: 0, change: .movePage(from: 0, to: 1))
        let reason = try #require(InternalFailure.copy["noteNotKept"])
        await #expect(throws: WriteFailure.macWrite(reason)) { try await path.send(move, copy: self.copy) }
        #expect(tablet.bytes == unknown && !tablet.calls.contains("stage"))
    }
}

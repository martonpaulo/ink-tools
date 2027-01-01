// What extension/reader.js calls to compare two copies of a note changed on both sides, and to take a page of one
// into the other (#909). Both need no open note; the input is the bytes of one note, `length` of them, then those
// of the other, as `join`'s.
import NoteFormat
import PortableFoundation

/// A page that differs, as `compare` answers it: its place in each copy, from 0, or null, and the kinds of change.
struct ComparedPage: Encodable {
    @OrNull var first: Int?
    @OrNull var second: Int?
    let kinds: [String]

    init(_ difference: PageDifference) {
        (first, second) = (difference.first, difference.second)
        kinds = difference.kinds.map(\.rawValue)
    }
}

/// What `takePage` answers: why the page cannot go in, a `PageTransferRefusal`, or null.
struct TakenPage: Encodable {
    @OrNull var refusal: String?
}

/// The note that `takePage` made last, until `taken` takes it.
private nonisolated(unsafe) var takenNote: [UInt8] = []

/// The two notes of the input, split at `length`.
private func notes(split length: Int32) throws -> (NoteFile, NoteFile) {
    let bytes = takeInput()
    let split = Int(length)
    guard split >= 0, split <= bytes.count else { throw PageFailure.damaged }
    return (try NoteFile(bytes: Array(bytes[..<split])), try NoteFile(bytes: Array(bytes[split...])))
}

/// The pages that differ between the two notes, by the core's `NoteDiff.differences`: JSON, a list of
/// `{"first", "second", "kinds"}`, empty when they are alike.
@_expose(wasm, "compare")
@_cdecl("page_reader_compare")
func compare(length: Int32) -> Int32 {
    answer {
        let (first, second) = try notes(split: length)
        return try json(NoteDiff.differences(first, second).map(ComparedPage.init))
    }
}

/// Add as New Page: the first note with page `page` (from 0) of the second at `at` (from 0, up to its page count),
/// a new page of a new id, as `NoteWriter.copyPage` writes and proves it; every page the first note holds keeps its
/// bytes. The answer is JSON, `{"refusal"}`; with `refusal` null the note waits for `taken`.
@_expose(wasm, "takePage")
@_cdecl("page_reader_take_page")
func takePage(length: Int32, page: Int32, at: Int32) -> Int32 {
    answer {
        takenNote = []
        let (target, source) = try notes(split: length)
        let (index, place) = (Int(page), Int(at))
        guard source.pages.indices.contains(index), (0...target.pages.count).contains(place) else {
            throw PageFailure.damaged
        }
        var random = SystemRandomNumberGenerator()
        let id = NoteIDs.page(at: Date(), random: &random)
        if let refusal = NoteWriter.transferRefusal(from: source, pages: [index], into: target, newIDs: [id]) {
            return try json(TakenPage(refusal: refusal.rawValue))
        }
        takenNote = try NoteWriter.copyPage(source, page: index, into: target, at: place, pageID: id)
        return try json(TakenPage(refusal: nil))
    }
}

/// The bytes of the note `takePage` made last, once; none after.
@_expose(wasm, "taken")
@_cdecl("page_reader_taken")
func taken() -> Int32 {
    answer {
        defer { takenNote = [] }
        return takenNote
    }
}

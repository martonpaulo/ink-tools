import Foundation
import Testing

@testable import NoteFormat

/// Cut and changed copies of every bundled note: what the app reads and writes of each one works or
/// fails with a `NoteFormatError`, and nothing stops the app (#895). The damage is drawn from a seed
/// made from the note's name and the copy's number, so a failure repeats. Drawing and inking a page
/// takes seconds in a debug build, so an ordinary run does it for a few copies only;
/// `DAMAGED_COPIES=<count>` tries that many of each note and draws them all, for a release build:
/// `DAMAGED_COPIES=2000 swift test -c release -Xswiftc -enable-testing --filter DamagedCopiesTests`.
@Suite struct DamagedCopiesTests {
    static let asked = ProcessInfo.processInfo.environment["DAMAGED_COPIES"].flatMap(Int.init)
    static let copies = asked ?? 28
    /// One copy in this many is drawn and inked.
    static let drawnShare = asked == nil ? 100 : 1

    /// SplitMix64: the same numbers on each run, which the system's generator does not give.
    struct Dice {
        var state: UInt64

        init(note: String, copy: Int) {
            state = note.utf8.reduce(UInt64(copy)) { $0 &* 1_099_511_628_211 ^ UInt64($1) }
        }

        mutating func roll(_ sides: Int) -> Int {
            state &+= 0x9e37_79b9_7f4a_7c15
            var value = state
            value = (value ^ (value >> 30)) &* 0xbf58_476d_1ce4_e5b9
            value = (value ^ (value >> 27)) &* 0x94d0_49bb_1331_11eb
            return Int((value ^ (value >> 31)) % UInt64(max(sides, 1)))
        }
    }

    static func notes() throws -> [URL] {
        let folder = try #require(Bundle.module.url(forResource: "Fixtures", withExtension: nil))
        let own = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "note" }
        return own.sorted { $0.lastPathComponent < $1.lastPathComponent } + (try CorpusTests.samples())
    }

    /// Where the values that steer the reader lie: each decimal field of the file's metadata, and
    /// the bytes of each page's element records.
    struct Targets {
        var fields: [Range<Int>] = []
        var elements: [Range<Int>] = []

        init(_ bytes: [UInt8], _ note: NoteFile) {
            var start: Int?
            for (at, byte) in bytes.enumerated() {
                switch byte {
                case UInt8(ascii: ":"): start = at + 1
                case UInt8(ascii: "0")...UInt8(ascii: "9"), UInt8(ascii: ","): break
                case UInt8(ascii: ">"):
                    if let start, start < at { fields.append(start..<at) }
                    start = nil
                default: start = nil
                }
            }
            elements = note.pages.compactMap { page in
                guard let address = page.metadata.address(ElementRecord.key), address != 0 else { return nil }
                return try? note.block(at: address).indices
            }
        }
    }

    /// The words that break a sum, a length or an index: the ends of the signed and unsigned ranges.
    static let words = [Int(Int32.max), -1, Int(Int32.min), 0, 0x7f80_0000, 0x00ff_ffff]

    /// Numbers a decimal field can hold and no file, page or picture has.
    static let extremes = [String(Int.max), String(Int.min), "4294967296", "100000"]

    static func damaged(_ bytes: [UInt8], _ targets: Targets, _ dice: inout Dice, kind: Int) -> [UInt8] {
        var copy = bytes
        switch kind % 7 {
        case 0:
            copy.removeSubrange(dice.roll(copy.count)...)
        case 1:
            let start = dice.roll(copy.count)
            copy.removeSubrange(start..<min(start + 1 + dice.roll(4096), copy.count))
        case 2:
            for _ in 0..<64 { copy[dice.roll(copy.count)] = UInt8(dice.roll(256)) }
        case 3:
            for _ in 0..<3 where !targets.fields.isEmpty {
                for at in targets.fields[dice.roll(targets.fields.count)] { copy[at] = UInt8(ascii: "9") }
            }
        case 4:
            // Another field's digits, so an address points at a block of another kind.
            for _ in 0..<3 where !targets.fields.isEmpty {
                let from = targets.fields[dice.roll(targets.fields.count)]
                let to = targets.fields[dice.roll(targets.fields.count)]
                for (read, write) in zip(from, to) { copy[write] = bytes[read] }
            }
        case 5:
            // A number past every address, written over the field and what follows it.
            guard !targets.fields.isEmpty else { break }
            let field = targets.fields[dice.roll(targets.fields.count)]
            let sides = bytes[field].split(separator: UInt8(ascii: ",")).count
            let number = extremes[dice.roll(extremes.count)]
            let text = Array((Array(repeating: number, count: sides).joined(separator: ",") + ">").utf8)
            let end = min(field.lowerBound + text.count, copy.count)
            copy.replaceSubrange(field.lowerBound..<end, with: text.prefix(end - field.lowerBound))
        default:
            for _ in 0..<3 where !targets.elements.isEmpty {
                let block = targets.elements[dice.roll(targets.elements.count)]
                // Most of a record's counts and places lie in its first 600 bytes.
                let at = block.lowerBound + dice.roll(min(block.count, 600) / 4) * 4
                guard at + 4 <= block.upperBound else { continue }
                copy.replaceSubrange(at..<(at + 4), with: NoteWriter.word(words[dice.roll(words.count)]))
            }
        }
        return copy
    }

    /// Runs `work` and keeps what it returns; only a failure of the reader's own kind may stop it.
    static func tried<Value>(_ name: String, _ work: () throws -> Value) -> Value? {
        do {
            return try work()
        } catch {
            #expect(error is NoteFormatError, "\(name): \(error)")
            return nil
        }
    }

    /// Everything the app reads of a note, and each way it writes one, on one page of it.
    static func use(_ bytes: [UInt8], of whole: NoteFile, page roll: Int, draws: Bool, name: String) {
        guard let note = tried(name, { try NoteFile(bytes: bytes) }) else { return }
        for page in note.pages.indices {
            _ = tried(name) { try note.readElements(page: page) }
            _ = tried(name) { try note.recognizedWords(page: page) }
        }
        _ = tried(name) { try note.starredPages() }
        _ = tried(name) { try note.keywords() }
        for heading in tried(name, { try note.headings() }) ?? [] {
            _ = tried(name) { try note.image(of: heading) }
        }
        let page = roll % note.pages.count
        _ = NoteDiff.lines(whole, note)
        _ = NoteCheck.problem(in: note)
        _ = NoteCheck.unproved(whole, note, order: Array(note.pages.indices))
        _ = tried(name) { try NoteWriter.movePage(note, from: page, to: 0) }
        _ = tried(name) { try NoteWriter.changeStyle(note, pages: [page], like: (page + 1) % note.pages.count) }
        _ = tried(name) { try NotePreview.removingPage(note, at: page) }
        guard draws else { return }
        _ = tried(name) { try note.render(page: page) }
        _ = tried(name) {
            try NoteWriter.addStrokes(note, page: page, strokes: [PenStroke(points: StrokeWriterTests.wave)])
        }
    }

    @Test(arguments: try notes()) func aDamagedCopyWorksOrFailsWithAMessage(note url: URL) throws {
        let bytes = [UInt8](try Data(contentsOf: url))
        let whole = try NoteFile(bytes: bytes)
        let targets = Targets(bytes, whole)
        for copy in 0..<Self.copies {
            var dice = Dice(note: url.lastPathComponent, copy: copy)
            let damaged = Self.damaged(bytes, targets, &dice, kind: copy)
            let draws = dice.roll(Self.drawnShare) == 0
            let name = "\(url.lastPathComponent) copy \(copy)"
            Self.use(damaged, of: whole, page: dice.roll(1 << 20), draws: draws, name: name)
        }
    }
}

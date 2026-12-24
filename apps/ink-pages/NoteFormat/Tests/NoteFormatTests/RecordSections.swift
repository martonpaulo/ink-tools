import Foundation

@testable import NoteFormat

/// The parts of one raw record (its length word first) that a change to it keeps or sets, read
/// for the tests apart from the writer's own reading: `docs/research/2026-11-note-format.md` ›
/// Element records gives the layout (#911).
struct RecordSections {
    let bytes: [UInt8]
    /// Where each part starts, from the record's length word.
    let points: Int, trail: Int, ten: Int, rings: Int, hierarchy: Int, parentAt: Int, listAt: Int, tailAt: Int

    init(_ bytes: [UInt8]) {
        self.bytes = bytes
        func word(_ at: Int) -> Int { NoteFile.word(bytes, at: at) }
        points = ElementRecord.disabledAreas + 4 + word(ElementRecord.disabledAreas) * ElementRecord.disabledAreaLength
        var at = points + 4 + word(points) * ElementRecord.pointLength
        for size in ElementRecord.arraysAfterPoints { at += 4 + word(at) * size }
        trail = at
        ten = trail + ElementRecord.outlineAfterTrail + 4 * (1 + word(trail + ElementRecord.outlineAfterTrail))
        rings = ten + ElementRecord.outlineGap
        at = rings + 4
        for _ in 0..<word(rings) { at += 4 + word(at) * ElementRecord.pointLength }
        hierarchy = at
        parentAt = hierarchy + 4 + 16 * word(hierarchy)
        // The parent's number, a double of 1, a zero byte and a zero word, then the erasers' list.
        listAt = parentAt + 4 + 8 + 1 + 4
        tailAt = listAt + 4 + 4 * word(listAt)
    }

    func word(_ at: Int) -> Int { NoteFile.word(bytes, at: at) }
    func signed(_ at: Int) -> Int { Int(Int32(bitPattern: NoteFile.bits(bytes, at: at))) }

    var kind: String {
        String(decoding: bytes[ElementRecord.kindName..<ElementRecord.box].prefix { $0 != 0 }, as: UTF8.self)
    }
    var pointCount: Int { word(points) }
    /// The five counts of the arrays after the points.
    var arrayCounts: [Int] {
        var at = points + 4 + pointCount * ElementRecord.pointLength
        return ElementRecord.arraysAfterPoints.map { size in
            defer { at += 4 + word(at) * size }
            return word(at)
        }
    }
    var status: Int { signed(trail) }
    var operation: Int { word(trail + 4) }
    var number: Int { word(trail + 8) }
    /// The trail's fixed words after the number.
    var trailTail: [Int] { stride(from: trail + 12, to: trail + ElementRecord.outlineAfterTrail, by: 4).map(word) }
    /// The signed numbers after the trail: the elements a tool acted on.
    var names: [Int] {
        let at = trail + ElementRecord.outlineAfterTrail
        return (0..<word(at)).map { signed(at + 4 * (1 + $0)) }
    }
    var tenBytes: [UInt8] { Array(bytes[ten..<(ten + ElementRecord.outlineGap)]) }
    var ringCount: Int { word(rings) }
    /// Each ring's four signed words after the rings: next, previous, first child, parent.
    var links: [[Int]] {
        (0..<word(hierarchy)).map { ring in (0..<4).map { signed(hierarchy + 4 + 16 * ring + 4 * $0) } }
    }
    var parent: Int { signed(parentAt) }
    var erasers: [Int] { (0..<word(listAt)).map { word(listAt + 4 * (1 + $0)) } }
    var tail: [UInt8] { Array(bytes[tailAt...]) }
    /// The head with no length word, kind name or box corners: what a piece copies.
    var headWithoutBoxOrKind: [UInt8] {
        var head = Array(bytes[4..<ElementRecord.disabledAreas + 4])
        for at in [ElementRecord.box, ElementRecord.box + 4, ElementRecord.box + 16, ElementRecord.box + 20] {
            head.replaceSubrange((at - 4)..<at, with: [0, 0, 0, 0])
        }
        head.replaceSubrange(
            (ElementRecord.kindName - 4)..<(ElementRecord.box - 4), with: [UInt8](repeating: 0, count: 52))
        return head
    }
}

extension RawRecords.Record {
    var sections: RecordSections { RecordSections(bytes) }
}

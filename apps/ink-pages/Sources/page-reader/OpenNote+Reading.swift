import InkPagesKit
import NoteFormat
import PortableFoundation

/// What the side list's Stars (#349), an export (#901, #941) and the keyboard (#916) read from the open note, apart from `OpenNote.swift`,
/// whose struct stays within SwiftLint's length limits.
extension OpenNote {
    /// What an export of the note needs beside its pixels (#901, #941): the pages' dots per inch, which give a PDF
    /// page its size; each page's recognized words, each with its box in page pixels, in reading order, empty where
    /// none was read; and the pages, from 0, whose words were not read: those whose recognition cannot be read, and
    /// those that hold handwriting with no word. A page with no stroke is empty, never counted.
    struct ExportFacts: Encodable {
        struct Word: Encodable {
            let text: String
            let box: EditRect
        }

        let dotsPerInch: Int
        let words: [[Word]]
        let unread: [Int]
    }

    var exportFacts: ExportFacts {
        let unread = recognized.indices.filter { page in
            guard let lines = recognized[page] else { return true }
            guard lines.allSatisfy(\.isEmpty) else { return false }
            // Elements that cannot be read leave it unknown whether the page holds handwriting: it is named.
            guard let elements = try? note.elements(page: page) else { return true }
            return elements.contains { $0.kind == .stroke }
        }
        return ExportFacts(
            dotsPerInch: Registry.NotefileFormatVersions.recognitionBoxDotsPerInch,
            words: recognized.map { lines in
                (lines ?? []).joined().map { ExportFacts.Word(text: $0.text, box: EditRect($0.box)) }
            },
            unread: unread)
    }

    /// One stop of the keyboard on a page (#916): the numbers of its elements, `handwriting`, `picture` or `textBox`,
    /// its box in page pixels where the page draws it, and its recognized words, nil when the tablet read none.
    struct Stop: Encodable {
        let ids: [Int]
        let kind: ElementStop.Kind
        let box: EditRect
        @OrNull var words: String?
    }

    /// The stops of page `page` in reading order, over its elements with the edits ahead.
    func stops(page: Int) throws -> [Stop] {
        let words = (recognized[page] ?? []).flatMap { $0 }
        return ElementStops.of(try shownElements(page: page), words: words).map {
            Stop(ids: $0.ids, kind: $0.kind, box: EditRect($0.box), words: $0.words)
        }
    }

    /// One five-star mark as the side list shows it (#349): its page from 0, the box of its ink, the band of the page
    /// its small picture shows, and the recognized words whose middle is in that band, nil when the tablet recognized
    /// none there. All in page pixels.
    struct StarItem: Encodable {
        let page: Int
        let box: EditRect
        let line: EditRect
        @OrNull var words: String?
    }

    /// How much of the page a mark's band holds above and below the mark, as a part of the mark's height: a star is
    /// drawn beside the line it marks, about as tall.
    private static let starRoom = 0.5

    /// The band of page `page` that mark `box` marks: the page's whole width, the mark's height and `starRoom` of it
    /// above and below, inside the page; whole pixels, as a picture of it needs.
    private func starLine(page: Int, box: CGRect) -> CGRect {
        let size = pages[page]
        let room = box.height * Self.starRoom
        let top = max(0, (box.minY - room).rounded(.down))
        let bottom = min(Double(size.height), (box.maxY + room).rounded(.up))
        return CGRect(x: 0, y: top, width: Double(size.width), height: max(1, bottom - top))
    }

    /// The note's five-star marks, by page, then from the top, as `NoteFile.starMarks` reads them; a word belongs to a
    /// mark when its middle is in the mark's band, as a Heading's words are in its box.
    func stars() throws -> [StarItem] {
        try note.starMarks().map { mark in
            let line = starLine(page: mark.page, box: mark.box)
            let inside = (recognized[mark.page] ?? []).map { words in
                words.filter { line.contains(CGPoint(x: $0.box.midX, y: $0.box.midY)) }
            }
            let words = inside.filter { !$0.isEmpty }.map(Self.text).joined(separator: " ")
            return StarItem(
                page: mark.page, box: EditRect(mark.box), line: EditRect(line), words: words.isEmpty ? nil : words)
        }
    }

    /// The gray pixels of the band of mark `index` of `stars`, as large as the band: the page's ink on white, with no
    /// template, so the marked line reads as it was written.
    func starPicture(_ index: Int) throws -> [UInt8] {
        let marks = try note.starMarks()
        guard marks.indices.contains(index) else { throw PageFailure.damaged }
        let mark = marks[index]
        let line = starLine(page: mark.page, box: mark.box)
        let drawn = try note.render(page: mark.page, template: false).pixels
        let width = pages[mark.page].width
        let (top, bottom) = (Int(line.minY), Int(line.maxY))
        guard drawn.count >= bottom * width else { throw PageFailure.damaged }
        return Array(drawn[(top * width)..<(bottom * width)])
    }
}

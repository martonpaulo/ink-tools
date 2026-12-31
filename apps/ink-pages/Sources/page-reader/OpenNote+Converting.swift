import InkPagesKit
import NoteFormat
import PortableFoundation

/// Convert to Text (#342), apart from `OpenNote.swift`, whose struct stays within SwiftLint's length limits.
extension OpenNote {
    /// A selection to convert: the numbers of its elements on page `page`, from 0, and the text the person corrected,
    /// absent for the words the tablet recognized inside it; `keepInk` for a box put under the ink rather than in
    /// its place.
    struct Converting: Decodable {
        let page: Int
        let ids: [Int]
        let text: String?
        let keepInk: Bool?
    }

    /// The text box that takes the selection's place: its text, the tablet's recognized words when none was given,
    /// whether the tablet recognized any, and the box as `insertElements` takes it, at the font size of the
    /// handwriting (`TextConversion`), as tall as its lines.
    struct Conversion: Encodable {
        let text: String
        let recognized: Bool
        let element: InsertedElement
    }

    /// The conversion of the elements of `asked`, where the page shows them now: an own element moved by the edits
    /// ahead and one they insert, as `elements` gives their frames. A number not on the page is `PageFailure.damaged`.
    func convert(_ asked: Converting) throws -> Conversion {
        let sizes = pages
        guard sizes.indices.contains(asked.page) else { throw PageFailure.damaged }
        let clipped = try clipping(page: asked.page, numbers: asked.ids)
        // The selection's frame as the page draws it, each element's whole box, its ink's width too.
        let wanted = Set(asked.ids)
        let boxes = try shownElements(page: asked.page).filter { wanted.contains($0.id) }.map { EditRect($0.bounds) }
        guard boxes.count == wanted.count, let first = boxes.first else { throw PageFailure.damaged }
        let frame = boxes.dropFirst().reduce(first) { $0.union($1) }
        let page = CGSize(width: Double(sizes[asked.page].width), height: Double(sizes[asked.page].height))
        let sizesOffered = Registry.NotefileTextBoxFontSizes.self
        let fontSize = TextConversion.fontSize(
            wordHeights: clipped.wordHeights, offered: sizesOffered.sizes, fallback: sizesOffered.defaultSize)
        let text = asked.text ?? clipped.text
        guard let unbroken = PageDrawing.unbrokenWidth(of: text, fontSize: Double(fontSize)) else {
            throw NoteFormatError.textUnavailable
        }
        let width = TextConversion.width(of: frame, fontSize: fontSize, unbroken: unbroken, page: page)
        guard let lines = PageDrawing.lineCount(of: text, width: Int(width.rounded()), fontSize: Double(fontSize))
        else { throw NoteFormatError.textUnavailable }
        let box = TextConversion.box(
            for: frame, keepingInk: asked.keepInk == true, lines: lines, fontSize: fontSize, unbroken: unbroken,
            page: page)
        return Conversion(
            text: text, recognized: !clipped.text.isEmpty, element: .text(rect: box, text: text, fontSize: fontSize))
    }
}

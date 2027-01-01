import InkPagesKit
import NoteFormat
import PortableFoundation

/// Page with Background (#340), apart from `OpenNote.swift`, whose struct stays within SwiftLint's length limits. The
/// extension fits each picture first and keeps the PNGs, which are its preview; only `addBackgrounds` writes a
/// note, so a Cancel before it leaves the note as it was.
extension OpenNote {
    /// What `backgroundRefusal` and `addBackgrounds` answer: why new pages cannot take a background, `readOnly` or a
    /// `PageTransferRefusal`, or null.
    struct BackgroundRefusal: Encodable, Equatable {
        @OrNull var refusal: String?
    }

    /// New pages with backgrounds, as `addBackgrounds` takes them: where they go (from 0, up to the page count), the
    /// page they are like (from 0), the name of the file the pictures came from, and the byte count of each PNG
    /// `fitBackground` gave, in the order of the pages.
    struct AddingBackgrounds: Decodable {
        let at: Int
        let like: Int
        let name: String
        let sizes: [Int]
    }

    /// The refusal of a note that stays read-only (#891).
    static let readOnlyBackground = "readOnly"

    /// Why new pages like page `like` cannot take a background; a page outside the note is `PageFailure.damaged`.
    func backgroundRefusal(like page: Int) throws -> BackgroundRefusal {
        guard note.pages.indices.contains(page) else { throw PageFailure.damaged }
        if check.problem != nil { return BackgroundRefusal(refusal: Self.readOnlyBackground) }
        return BackgroundRefusal(refusal: NoteWriter.backgroundRefusal(note, like: page)?.rawValue)
    }

    /// A picture of `width` by `height` RGBA pixels fitted to this note's page as a background: each pixel's luma
    /// laid on white, the nearest of the 16 grays (`MantaGreys.greys`, not the Photo style, so printed text keeps
    /// its contrast), then `PageBackground.fittedPNG`.
    func fitBackground(_ rgba: [UInt8], width: Int, height: Int) throws -> [UInt8] {
        try checkRGBA(rgba, width: width, height: height)
        let picture = PageBitmap(width: width, height: height, pixels: MantaGreys.greys(rgba: rgba))
        let (pageWidth, pageHeight) = note.pageSize
        return try PageBackground.fittedPNG(picture, width: pageWidth, height: pageHeight)
    }

    /// The note with a new page for each PNG of `pictures`, as `NoteWriter.addPages` writes and proves it, each PNG
    /// checked first (`PageBackground.Fitted`); the bytes are nil when the pages are refused. Sizes that do not
    /// split `pictures` whole, and a PNG that is not a fitted background of this note's page, are damaged.
    func addBackgrounds(_ asked: AddingBackgrounds, pictures: [UInt8]) throws -> (
        answer: BackgroundRefusal, bytes: [UInt8]?
    ) {
        let refused = try backgroundRefusal(like: asked.like)
        if refused.refusal != nil { return (refused, nil) }
        // Each size at most the bytes given, so their sum cannot overflow and trap instead of refusing.
        guard !asked.sizes.isEmpty, asked.sizes.allSatisfy({ $0 > 0 && $0 <= pictures.count }),
            asked.sizes.count <= pictures.count, asked.sizes.reduce(0, +) == pictures.count,
            (0...note.pages.count).contains(asked.at)
        else { throw PageFailure.damaged }
        let name = PageBackground.templateName(asked.name)
        let (width, height) = note.pageSize
        var start = 0
        let fitted = try asked.sizes.map { size in
            defer { start += size }
            return try PageBackground.Fitted(
                name: name, png: Array(pictures[start..<(start + size)]), width: width, height: height)
        }
        var random = SystemRandomNumberGenerator()
        let now = Date()
        let ids = fitted.map { _ in NoteIDs.page(at: now, random: &random) }
        let bytes = try NoteWriter.addPages(note, at: asked.at, like: asked.like, fitted: fitted, pageIDs: ids)
        return (refused, bytes)
    }
}

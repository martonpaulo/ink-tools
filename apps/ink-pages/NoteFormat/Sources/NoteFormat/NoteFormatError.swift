import PortableFoundation

/// Why a `.note` file could not be read. A file the reader cannot read fails with one of these,
/// never a blank page (#261).
public enum NoteFormatError: LocalizedError, Equatable, CustomStringConvertible {
    /// The file does not start with a note signature this reader knows.
    case unsupportedVersion(String)
    /// The footer address in the last 4 bytes, or the footer it points to, is not usable.
    case badFooter(String)
    /// A block's address or length runs past the end of the file.
    case blockOutOfRange(address: Int)
    /// A layer is encoded with a protocol this reader does not decode.
    case unknownProtocol(String)
    /// A decoded bitmap does not hold exactly one value per page pixel.
    case badBitmapLength(expected: Int, got: Int)
    /// A bitmap of a size no picture has, refused before any memory is taken (#895).
    case badBitmapSize(width: Int, height: Int)
    /// A page number outside the note, counted from 0.
    case badPage(Int)
    /// A note keeps one page at least: its last page is never deleted.
    case lastPage
    /// The page list cannot change, for the reason given.
    case badPageList(String)
    /// A background picture of a custom template could not be decoded.
    case badPicture(String)
    /// A page's element records cannot be read (#324): its page, counted from 0, and why.
    case badElement(page: Int, reason: String)
    /// A page's recognition block cannot be read, counted from 0 (#321).
    case badRecognition(page: Int, reason: String)
    /// A Heading's footer key or block cannot be read (#331).
    case badHeading(String)
    /// A keyword's footer key or block cannot be read (#346).
    case badKeyword(String)
    /// A stroke tone that is not one of the Manta's four pen tones (#648).
    case badTone(Int)
    /// A stroke the writer refuses: why (#648).
    case badStroke(String)
    /// A change to elements already on a page that the writer refuses: its page, counted from 0, and
    /// why (#911).
    case badChange(page: Int, reason: String)
    /// A part of one page cannot be read: its page, counted from 0, and the failure below it (#895).
    indirect case onPage(Int, NoteFormatError)
    /// This system cannot draw: the Mac gave no bitmap, or the host of the reader gave no picture
    /// reader (#905, #969).
    case drawingUnavailable
    /// A text cannot be drawn: the core's copy of the tablet's font cannot be read (#973, #976).
    case textUnavailable
    /// A picture in a format this system does not read, by the format's name (#973).
    case unsupportedPicture(String)
    /// The pages of one note cannot go into another, for the reason named (#338).
    case transferRefused(PageTransferRefusal)
    /// A page cannot be turned between portrait and landscape, for the reason named (#341).
    case turnRefused(PageTurnRefusal)

    /// The sentence a caller shows through `localizedDescription`, never the system's «error 5» (#891).
    public var errorDescription: String? { description }

    public var description: String {
        switch self {
        case .unsupportedVersion(let found):
            return "This note format is not supported: \(found)."
        case .badFooter(let reason):
            return "The note's footer cannot be read: \(reason)."
        case .blockOutOfRange(let address):
            return "The note is damaged or truncated: a block at byte \(address) runs past the end."
        case .unknownProtocol(let name):
            return "A page layer uses an unknown encoding: \(name)."
        case .badBitmapLength(let expected, let got):
            return "A page layer decoded to \(got) pixels instead of \(expected)."
        case .badBitmapSize(let width, let height):
            return "A picture of \(width) by \(height) pixels cannot be read."
        case .badPage(let page):
            return "The note has no page \(page + 1)."
        case .lastPage:
            return "A note keeps one page at least, so its last page cannot be deleted."
        case .badPageList(let reason):
            return "The pages of the note cannot be changed: \(reason)."
        case .badPicture(let layer):
            return "The background picture of layer \(layer) cannot be decoded."
        case .badElement(let page, let reason):
            return "The strokes and elements of page \(page + 1) cannot be read: \(reason)."
        case .badRecognition(let page, let reason):
            return "The handwriting recognition of page \(page + 1) cannot be read: \(reason)."
        case .badHeading(let reason):
            return "A Heading cannot be read: \(reason)."
        case .badKeyword(let reason):
            return "A keyword cannot be read: \(reason)."
        case .badTone(let tone):
            return "A stroke's tone \(tone) is not a pen tone of the tablet: 0, 157, 201 or 254."
        case .badStroke(let reason):
            return "A stroke cannot be written: \(reason)."
        case .badChange(let page, let reason):
            return "The elements of page \(page + 1) cannot be changed: \(reason)."
        case .onPage(let page, let failure):
            return "Page \(page + 1): \(failure)"
        case .drawingUnavailable:
            return "This system cannot draw a picture, a text or a stroke."
        case .textUnavailable:
            return "The copy of the tablet's font in Ink Pages cannot be read, so it cannot draw a text."
        case .unsupportedPicture(let format):
            return "A \(format) picture cannot be read on this system; give it as a PNG."
        case .transferRefused(let refusal):
            return "The pages of one note cannot go into the other: \(refusal.rawValue)."
        case .turnRefused(let refusal):
            return "The page cannot be turned: \(refusal.rawValue)."
        }
    }

    /// What `read` returns; a failure that does not name its page becomes one that names `page`,
    /// counted from 0.
    static func naming<Value>(page: Int, _ read: () throws -> Value) throws -> Value {
        do {
            return try read()
        } catch let error as NoteFormatError {
            switch error {
            case .badPage, .badElement, .badChange, .badRecognition, .onPage, .drawingUnavailable, .textUnavailable:
                throw error
            default: throw NoteFormatError.onPage(page, error)
            }
        }
    }
}

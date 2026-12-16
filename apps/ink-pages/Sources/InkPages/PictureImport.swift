import AppKit
import CoreGraphics
import Foundation
import ImageIO
import InkPagesKit
import NoteFormat
import PDFKit
import UniformTypeIdentifiers

/// A picture made ready to insert (#264): read from a PNG, a JPEG, a PDF's first page or the
/// pasteboard, rounded to the Manta's 16 greys, and written as the PNG the helper inserts. The
/// same picture is what the Mac draws, so the Mac shows it as the tablet will.
nonisolated struct PictureImport: @unchecked Sendable {
    /// The picture in Manta greys.
    let image: CGImage
    /// Its PNG in the app's own folder, which `inkctl note edit` copies to the tablet.
    let file: URL

    /// The kinds a picture may come from.
    static let types: [UTType] = [.png, .jpeg, .pdf]

    /// Whether the file at `url` is of a kind `image(at:)` reads, by its extension.
    static func reads(_ url: URL) -> Bool {
        types.contains { UTType(filenameExtension: url.pathExtension)?.conforms(to: $0) == true }
    }

    /// The resolution a PDF page is drawn at, in pixels per point: a Letter page is 1700 pixels
    /// wide, near the Manta's 1920.
    static let pdfScale: CGFloat = 2

    /// What went wrong, so the bar says the right cause (#896): `Copy.imageFailed` words each.
    enum Failure: Error, Equatable {
        /// The file of this name is damaged or of a kind the app does not read.
        case unreadable(String)
        /// The image is too large to convert in this Mac's memory.
        case notConverted
        /// The converted image could not be written to the app's own folder.
        case notWritten
        /// The note's own page could not be read.
        case pageUnreadable(String)
        /// The record holds no picture whose PNG decodes: nothing to send, and trying again
        /// changes nothing (#447).
        case noPicture
    }

    /// The image of a PNG or JPEG file, or of a PDF's first page.
    static func image(at url: URL) throws(Failure) -> CGImage {
        if UTType(filenameExtension: url.pathExtension)?.conforms(to: .pdf) == true {
            guard let page = PDFDocument(url: url)?.page(at: 0) else { throw .unreadable(url.lastPathComponent) }
            let bounds = page.bounds(for: .mediaBox)
            let image = page.thumbnail(
                of: CGSize(width: bounds.width * pdfScale, height: bounds.height * pdfScale), for: .mediaBox)
            guard let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
                throw .unreadable(url.lastPathComponent)
            }
            return cgImage
        }
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
            let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { throw .unreadable(url.lastPathComponent) }
        return image
    }

    /// An image on the pasteboard, as Paste gives it.
    static func image(on pasteboard: NSPasteboard) -> CGImage? {
        NSImage(pasteboard: pasteboard)?.cgImage(forProposedRect: nil, context: nil, hints: nil)
    }

    /// `image` in Manta greys, written to `folder` as a new PNG.
    static func make(_ image: CGImage, folder: URL) throws(Failure) -> PictureImport {
        try write(try greys(of: image, photo: true), folder: folder)
    }

    /// `image`'s pixels rounded to the Manta's 16 greys, a see-through pixel laid on white; with
    /// `photo`, a new picture, converted by Image Editing's Photo style (#356).
    static func greys(of image: CGImage, photo: Bool = false) throws(Failure) -> PictureEdit {
        let width = image.width
        let height = image.height
        var rgba = [UInt8](repeating: 0, count: width * height * MantaGreys.Channel.count)
        let drawn = rgba.withUnsafeMutableBytes { buffer -> Bool in
            guard
                let context = CGContext(
                    data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width * MantaGreys.Channel.count, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        guard drawn else { throw .notConverted }
        // Premultiplied colour over its alpha is the colour itself laid on black; the greys lay it
        // on white instead.
        let alphaAt = MantaGreys.Channel.alpha
        for index in stride(from: 0, to: rgba.count, by: MantaGreys.Channel.count)
        where rgba[index + alphaAt] > 0 && rgba[index + alphaAt] < UInt8.max {
            let alpha = Int(rgba[index + alphaAt])
            for channel in 0..<alphaAt {
                rgba[index + channel] = UInt8(min(Int(rgba[index + channel]) * Int(UInt8.max) / alpha, Int(UInt8.max)))
            }
        }
        return PictureEdit(
            width: width, height: height,
            pixels: photo ? MantaGreys.photo(rgba: rgba, width: width, height: height) : MantaGreys.greys(rgba: rgba))
    }

    /// Grey `pixels` as an image.
    static func image(of pixels: PictureEdit) -> CGImage? {
        guard let provider = CGDataProvider(data: Data(pixels.pixels) as CFData) else { return nil }
        return CGImage(
            width: pixels.width, height: pixels.height, bitsPerComponent: 8, bitsPerPixel: 8,
            bytesPerRow: pixels.width, space: CGColorSpaceCreateDeviceGray(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue),
            provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    }

    /// Grey `pixels` written to `folder` as a new PNG.
    static func write(_ pixels: PictureEdit, folder: URL) throws(Failure) -> PictureImport {
        guard let grey = image(of: pixels) else { throw .notConverted }
        let file = folder.appending(path: "picture-\(UUID().uuidString).png")
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        } catch {
            throw .notWritten
        }
        guard
            let destination = CGImageDestinationCreateWithURL(file as CFURL, UTType.png.identifier as CFString, 1, nil)
        else { throw .notWritten }
        CGImageDestinationAddImage(destination, grey, nil)
        guard CGImageDestinationFinalize(destination) else { throw .notWritten }
        return PictureImport(image: grey, file: file)
    }

    /// The picture `record` on page `page` of `note`, at `box`, mapped by `matrix` into the bounds
    /// of its mapped corners, in Manta greys, as a new PNG in `folder`: the file the helper puts in
    /// its place (#326), made of the picture's own pixels, never the ink over it (#447).
    @concurrent
    static func transformed(
        _ note: NoteFile, page: Int, record: Int, box: EditRect, matrix: PageMatrix, folder: URL
    ) async throws(Failure) -> PictureImport {
        try make(try cut(note, page: page, record: record, box: box, matrix: matrix), folder: folder)
    }

    /// The grey pixels of the picture `record` on page `page` of `note` at `box`, mapped by
    /// `matrix`: what Crop, Trim Margins and Invert change (#355), one pixel per page pixel of the box.
    @concurrent
    static func pixels(
        _ note: NoteFile, page: Int, record: Int, box: EditRect, matrix: PageMatrix
    ) async throws(Failure) -> PictureEdit {
        try greys(of: try cut(note, page: page, record: record, box: box, matrix: matrix))
    }

    /// The picture element `record`'s own PNG, as the note stores it (#447), drawn into `box`
    /// through `matrix`. A record that is no picture, or a PNG that does not decode, fails.
    private static func cut(
        _ note: NoteFile, page: Int, record: Int, box: EditRect, matrix: PageMatrix
    ) throws(Failure) -> CGImage {
        let elements: [PageElement]
        do {
            elements = try note.elements(page: page)
        } catch {
            throw .pageUnreadable(String(describing: error))
        }
        guard case .picture(let png) = elements.first(where: { $0.record == record })?.content,
            let source = CGImageSourceCreateWithData(png as CFData, nil),
            let own = CGImageSourceCreateImageAtIndex(source, 0, nil),
            let image = mapped(own, box: box.rect, matrix: matrix)
        else { throw .noPicture }
        return image
    }

    /// `cut`, the pixels of `box` on the page, drawn through `matrix` into the bounds of its mapped
    /// corners, rounded out to whole pixels. A freely turned picture's corners are white: an
    /// inserted picture is opaque.
    static func mapped(_ cut: CGImage, box: CGRect, matrix: PageMatrix) -> CGImage? {
        let target = box.applying(matrix.affine).integral
        let width = Int(target.width)
        let height = Int(target.height)
        guard width > 0, height > 0,
            let context = CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        context.setFillColor(gray: 1, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        // Page pixels count down from the top; the context counts up from the bottom.
        context.translateBy(x: 0, y: CGFloat(height))
        context.scaleBy(x: 1, y: -1)
        context.translateBy(x: -target.minX, y: -target.minY)
        context.concatenate(matrix.affine)
        // The picture is drawn upright in its box in this downward space.
        context.translateBy(x: 0, y: box.minY + box.maxY)
        context.scaleBy(x: 1, y: -1)
        context.draw(cut, in: box)
        return context.makeImage()
    }

    /// The app's folder of pictures waiting to be inserted: Application Support/Ink Pages/Pictures.
    static func folder() throws -> URL {
        AppFolders.pictures(in: try AppFolders.support())
    }
}

/// A text box drawn on the Mac while it is on its way (#264): black text as the tablet draws it,
/// in Helvetica at `NoteWriter.textInset` (#649), see-through elsewhere, at the box's size in page
/// pixels. The PDF export draws its text boxes with the same `draw`.
nonisolated enum TextPreview {
    static func image(_ text: String, width: Int, height: Int, fontSize: Int, style: TextBoxStyle = .plain) -> CGImage?
    {
        guard width > 0, height > 0,
            let context = CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        // `draw` counts y from the top, as the page does.
        context.translateBy(x: 0, y: CGFloat(height))
        context.scaleBy(x: 1, y: -1)
        draw(
            text, fontSize: Double(fontSize), style: style, in: CGRect(x: 0, y: 0, width: width, height: height),
            on: context)
        return context.makeImage()
    }

    /// Draws `text` in black, or the grey `tone`, wrapped in `rect`, of a context whose y axis runs down, as the tablet
    /// draws a text box: in Helvetica, its capitals `NoteWriter.textInset` in from the box's top
    /// left (#649), bold, italic or both as the box's `style` is (#404). It takes only the style the
    /// tablet keeps, never Markdown, so it cannot show a style the mapping dropped.
    static func draw(
        _ text: String, fontSize: Double, style: TextBoxStyle = .plain, tone: UInt8 = 0, in box: CGRect,
        on context: CGContext
    ) {
        let font = font(fontSize, style: style)
        let attributes: [NSAttributedString.Key: Any] = [
            NSAttributedString.Key(kCTFontAttributeName as String): font as Any,
            NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(
                gray: CGFloat(tone) / CGFloat(UInt8.max), alpha: 1),
        ]
        let width = max(box.width - NoteWriter.textInset.left, 1)
        let setter = CTFramesetterCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
        // The frame may need more height than the box holds; the text stays readable below it.
        let height = max(
            box.height,
            CTFramesetterSuggestFrameSizeWithConstraints(
                setter, CFRange(), nil, CGSize(width: width, height: .greatestFiniteMagnitude), nil
            ).height)
        let frame = CTFramesetterCreateFrame(
            setter, CFRange(), CGPath(rect: CGRect(x: 0, y: 0, width: width, height: height), transform: nil), nil)
        // The frame is placed so that its first baseline lies one cap height below the inset, where
        // the tablet's capitals start.
        var origin = CGPoint.zero
        CTFrameGetLineOrigins(frame, CFRange(location: 0, length: 1), &origin)
        let baseline = box.minY + NoteWriter.textInset.top + CTFontGetCapHeight(font)
        context.saveGState()
        context.translateBy(x: box.minX + NoteWriter.textInset.left, y: baseline + origin.y)
        context.scaleBy(x: 1, y: -1)
        context.textMatrix = .identity
        CTFrameDraw(frame, context)
        context.restoreGState()
    }

}

extension TextPreview {
    /// How many lines `text` takes at `fontSize` in a box `width` pixels wide, its own line breaks
    /// and the lines it wraps to, as `image` draws it: in Helvetica, inside the left inset; at
    /// least one (#264, #649).
    static func lines(_ text: String, width: Int, fontSize: Int, style: TextBoxStyle = .plain) -> Int {
        let font = font(Double(fontSize), style: style)
        let attributes = [NSAttributedString.Key(kCTFontAttributeName as String): font as Any]
        let setter = CTFramesetterCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
        let wrap = max(CGFloat(width) - NoteWriter.textInset.left, 1)
        let frame = CTFramesetterCreateFrame(
            setter, CFRange(), CGPath(rect: CGRect(x: 0, y: 0, width: wrap, height: 1_000_000), transform: nil), nil)
        let wrapped = CFArrayGetCount(CTFrameGetLines(frame))
        let breaks = text.split(separator: "\n", omittingEmptySubsequences: false).count
        return max(breaks, wrapped, 1)
    }

    /// Helvetica at `size`, in its bold, oblique or bold oblique face for `style` (#404).
    nonisolated static func font(_ size: Double, style: TextBoxStyle) -> CTFont {
        let font = CTFontCreateWithName(NoteWriter.textFont as CFString, size, nil)
        var traits = CTFontSymbolicTraits()
        if style.bold { traits.insert(.traitBold) }
        if style.italic { traits.insert(.traitItalic) }
        guard !traits.isEmpty else { return font }
        return CTFontCreateCopyWithSymbolicTraits(font, size, nil, traits, traits) ?? font
    }

    /// Rich text from another app keeps only its plain text and line breaks (owner, 2026-11-26).
    nonisolated static func plain(from pasteboard: NSPasteboard) -> String? {
        if let string = pasteboard.string(forType: .string) { return string }
        return NSAttributedString(pasteboard: pasteboard)?.string
    }
}

extension NSAttributedString {
    /// The rich text on `pasteboard`, RTF first.
    nonisolated convenience init?(pasteboard: NSPasteboard) {
        guard let data = pasteboard.data(forType: .rtf) else { return nil }
        self.init(rtf: data, documentAttributes: nil)
    }
}

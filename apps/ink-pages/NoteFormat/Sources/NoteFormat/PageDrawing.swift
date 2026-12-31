// The only part of the module that draws: reading and writing a picture, scaling one, and the
// pixels a text or a stroke covers. On Apple's systems it uses CoreGraphics, CoreText and ImageIO.
// Elsewhere, on Linux and in WebAssembly, the portable drawing does the same in plain Swift (#973), and
// draws text in Roboto, the tablet's font, by the tablet's measured layout (`PortableText`, #976).
import PortableFoundation

extension PageDrawing {
    /// The characters of `text` that Roboto, the tablet's font, has no glyph for, each once and in order: the
    /// portable drawing draws each as the font's box for a missing character, so the page can say so (#976).
    /// The whole text when the core's copy of the font cannot be read.
    public static func missingCharacters(in text: String) -> [Character] {
        guard let font = TrueTypeFont.roboto else { return Array(text) }
        return PortableText.missing(in: text, font: font)
    }

    /// How many lines `text` takes in a text box `width` page pixels wide at `fontSize`, broken as the tablet breaks
    /// them (`PortableText.lines`, #976), so a new box is made as tall as its text (#342); nil when the core's copy
    /// of the font cannot be read.
    public static func lineCount(of text: String, width: Int, fontSize: Double) -> Int? {
        guard let font = TrueTypeFont.roboto, width > 0, fontSize > 0 else { return nil }
        return PortableText.lines(text, width: width, fontSize: fontSize, font: font).count
    }

    /// The least width of a text box whose lines break no word of `text` at `fontSize`: its widest word and the
    /// tablet's inset on each side (`PortableText.inset`), in page pixels, rounded up (#342); nil when the core's
    /// copy of the font cannot be read.
    public static func unbrokenWidth(of text: String, fontSize: Double) -> Int? {
        guard let font = TrueTypeFont.roboto, fontSize > 0 else { return nil }
        let scale = fontSize / Double(font.unitsPerEm)
        let widest =
            text.split(whereSeparator: { $0 == " " || $0 == "\n" }).map { word in
                word.unicodeScalars.reduce(0) { $0 + Double(font.advance(font.glyph($1))) * scale }
            }.max() ?? 0
        return Int((widest + 2 * PortableText.inset * fontSize).rounded(.up))
    }
}

#if canImport(CoreGraphics)
    import CoreGraphics
    import CoreText
    import ImageIO

    /// What draws a page's pictures, text and strokes on this system.
    public enum PageDrawing {
        /// Whether this system draws text; a test that draws text is skipped where it does not.
        public static let drawsText = true

        /// How much of each pixel `text` covers, 0 to 255, one line from the top left of a
        /// `width * height` box.
        static func textCoverage(_ text: String, width: Int, height: Int, fontSize: Double) throws -> [UInt8] {
            try greyPixels(width: width, height: height, ground: 0) { context in
                context.setFillColor(gray: 1, alpha: 1)
                let font = CTFontCreateWithName(NoteWriter.textFont as CFString, fontSize, nil)
                let attributes = [kCTFontAttributeName: font as Any, kCTForegroundColorFromContextAttributeName: true]
                let line = CTLineCreateWithAttributedString(
                    NSAttributedString(string: text, attributes: attributes as [NSAttributedString.Key: Any]))
                // CoreGraphics counts y from the bottom: the capitals' top sits `textInset.top` below the box's top.
                context.textPosition = CGPoint(
                    x: NoteWriter.textInset.left,
                    y: Double(height) - NoteWriter.textInset.top - CTFontGetCapHeight(font))
                CTLineDraw(line, context)
            }
        }

        /// How much of each pixel of a `width * height` page `stroke` covers: its polyline at its width
        /// with round ends, no smoothing, so each pixel is covered or not.
        static func strokeCoverage(_ stroke: PenStroke, width: Int, height: Int) throws -> [UInt8] {
            try greyPixels(width: width, height: height, ground: 0) { context in
                // Page rows count from the top; CoreGraphics counts from the bottom.
                context.translateBy(x: 0, y: CGFloat(height))
                context.scaleBy(x: 1, y: -1)
                context.setShouldAntialias(false)
                context.setStrokeColor(gray: 1, alpha: 1)
                context.setLineWidth(CGFloat(StrokeRecord.drawnWidth(stroke)))
                context.setLineCap(.round)
                context.setLineJoin(.round)
                context.addLines(between: stroke.points.count == 1 ? stroke.points + stroke.points : stroke.points)
                context.strokePath()
            }
        }

        /// What a failure calls a picture that has no name.
        fileprivate static let givenImage = "the given image"

        /// The size the picture in `data` declares, read without its pixels.
        static func pictureSize(_ data: Data) throws -> (width: Int, height: Int) {
            guard let source = CGImageSourceCreateWithData(data as CFData, nil),
                let values = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
                let width = values[kCGImagePropertyPixelWidth] as? Int,
                let height = values[kCGImagePropertyPixelHeight] as? Int
            else { throw NoteFormatError.badPicture(PageDrawing.givenImage) }
            return (width, height)
        }

        /// A `width * height` bitmap of grey bytes, `ground` everywhere, after `draw`.
        fileprivate static func greyPixels(
            width: Int, height: Int, ground: UInt8, draw: (CGContext) -> Void
        ) throws -> [UInt8] {
            var pixels = [UInt8](repeating: ground, count: width * height)
            try pixels.withUnsafeMutableBytes { buffer in
                guard
                    let context = CGContext(
                        data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                        bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
                        bitmapInfo: CGImageAlphaInfo.none.rawValue)
                else { throw NoteFormatError.drawingUnavailable }
                draw(context)
            }
            return pixels
        }
    }

    extension PageBitmap {
        /// Reads a PNG or JPEG into grey pixels, on white where it is transparent.
        public init(imageData: Data) throws {
            let (width, height) = try PageDrawing.pictureSize(imageData)
            guard NoteLimits.pixelCount(width: width, height: height) != nil,
                let source = CGImageSourceCreateWithData(imageData as CFData, nil),
                let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
            else { throw NoteFormatError.badPicture(PageDrawing.givenImage) }
            let pixels = try PageDrawing.greyPixels(width: width, height: height, ground: 255) {
                $0.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            }
            self.init(width: width, height: height, pixels: pixels)
        }

        /// The page as a grey CGImage.
        public func cgImage() -> CGImage? {
            guard let provider = CGDataProvider(data: Data(pixels) as CFData) else { return nil }
            return CGImage(
                width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 8,
                bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue), provider: provider,
                decode: nil, shouldInterpolate: false, intent: .defaultIntent)
        }

        /// The page as PNG bytes.
        public func pngData() throws -> Data {
            let output = NSMutableData()
            guard let image = cgImage(),
                let destination = CGImageDestinationCreateWithData(
                    output as CFMutableData, "public.png" as CFString, 1, nil)
            else { throw NoteFormatError.drawingUnavailable }
            CGImageDestinationAddImage(destination, image, nil)
            guard CGImageDestinationFinalize(destination) else { throw NoteFormatError.drawingUnavailable }
            return output as Data
        }

        /// This picture drawn into `rect`'s size, on white, as grey bytes.
        func scaled(to rect: PageRect) throws -> PageBitmap {
            guard let image = cgImage() else { throw NoteFormatError.badPicture("the inserted picture") }
            let pixels = try PageDrawing.greyPixels(
                width: rect.width, height: rect.height, ground: RattaRLE.Grey.white
            ) { context in
                context.interpolationQuality = .high
                context.draw(image, in: CGRect(x: 0, y: 0, width: rect.width, height: rect.height))
            }
            return PageBitmap(width: rect.width, height: rect.height, pixels: pixels)
        }
    }
#else
    /// What draws a page's pictures, text and strokes on this system: the portable drawing (#973, #976).
    /// A JPEG fails with `unsupportedPicture`: the browser decodes one before it reaches the writer.
    public enum PageDrawing {
        /// Whether this system draws text; a test that draws text is skipped where it does not.
        public static let drawsText = true

        /// How much of each pixel `text` covers, 0 to 255, in a `width * height` box, in Roboto at
        /// `fontSize` pixels, its lines broken at the box's width as the tablet breaks them (`PortableText`).
        /// A character the font lacks is drawn as its box for a missing character (`missingCharacters`).
        static func textCoverage(_ text: String, width: Int, height: Int, fontSize: Double) throws -> [UInt8] {
            guard let font = TrueTypeFont.roboto else { throw NoteFormatError.textUnavailable }
            return try PortableText.coverage(text, width: width, height: height, fontSize: fontSize, font: font)
        }

        static func strokeCoverage(_ stroke: PenStroke, width: Int, height: Int) throws -> [UInt8] {
            try PortableDrawing.strokeCoverage(stroke, width: width, height: height)
        }

        static func pictureSize(_ data: Data) throws -> (width: Int, height: Int) {
            let header = try PortablePNG.header(try png(data), name: givenImage)
            return (header.width, header.height)
        }

        /// What a failure calls a picture that has no name.
        fileprivate static let givenImage = "the given image"
        /// The first bytes of every JPEG file.
        private static let jpegStart: [UInt8] = [0xff, 0xd8, 0xff]

        /// The bytes of `data`, refused by name when they are a JPEG.
        fileprivate static func png(_ data: Data) throws -> [UInt8] {
            let bytes = [UInt8](data)
            guard !bytes.starts(with: jpegStart) else { throw NoteFormatError.unsupportedPicture("JPEG") }
            return bytes
        }
    }

    extension PageBitmap {
        /// Reads a PNG into grey pixels, on white where it is transparent.
        public init(imageData: Data) throws {
            self = try PortablePNG.decode(try PageDrawing.png(imageData), name: PageDrawing.givenImage)
        }

        /// The page as PNG bytes.
        public func pngData() throws -> Data {
            Data(try PortablePNG.encode(self))
        }

        /// This picture drawn into `rect`'s size, as grey bytes.
        func scaled(to rect: PageRect) throws -> PageBitmap {
            try PortableDrawing.scaled(self, toWidth: rect.width, height: rect.height)
        }
    }
#endif

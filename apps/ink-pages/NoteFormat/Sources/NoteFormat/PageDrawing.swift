// The only part of the module that draws: reading and writing a picture, scaling one, and the
// pixels a text or a stroke covers. It needs CoreGraphics, CoreText and ImageIO, which only Apple's
// systems have; elsewhere the same calls fail with `drawingUnavailable`, never with a blank page (#905).
import PortableFoundation

#if canImport(CoreGraphics)
    import CoreGraphics
    import CoreText
    import ImageIO

    /// What draws a page's pictures, text and strokes on this system.
    public enum PageDrawing {
        /// Whether this system can draw; a test that draws is skipped where it cannot.
        public static let isAvailable = true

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
                context.setLineWidth(max(CGFloat(Double(stroke.thickness) / StrokeRecord.pixelsPerWidth), 1))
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
    /// Nothing draws on this system: each call fails with `NoteFormatError.drawingUnavailable`.
    public enum PageDrawing {
        public static let isAvailable = false

        static func textCoverage(_ text: String, width: Int, height: Int, fontSize: Double) throws -> [UInt8] {
            throw NoteFormatError.drawingUnavailable
        }

        static func strokeCoverage(_ stroke: PenStroke, width: Int, height: Int) throws -> [UInt8] {
            throw NoteFormatError.drawingUnavailable
        }

        static func pictureSize(_ data: Data) throws -> (width: Int, height: Int) {
            throw NoteFormatError.drawingUnavailable
        }
    }

    extension PageBitmap {
        public init(imageData: Data) throws {
            throw NoteFormatError.drawingUnavailable
        }

        public func pngData() throws -> Data {
            throw NoteFormatError.drawingUnavailable
        }

        func scaled(to rect: PageRect) throws -> PageBitmap {
            throw NoteFormatError.drawingUnavailable
        }
    }
#endif

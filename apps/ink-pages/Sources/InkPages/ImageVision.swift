import CoreGraphics
import CoreVideo
import Vision

/// Vision's subject mask and page corners for an image's edits (#357): the only file that imports
/// Vision, since `InkPagesKit` stays Foundation and CoreGraphics only. Nil means nothing found.
nonisolated enum ImageVision {
    /// A mask value at or above this is the subject.
    static let subjectFrom: Float = 0.5

    /// One flag per pixel of `image`, row by row from the top, true on its subjects (every
    /// instance Vision finds); nil when it finds none.
    static func subjectMask(of image: CGImage) async throws -> [Bool]? {
        guard let observation = try await GenerateForegroundInstanceMaskRequest().perform(on: image),
            !observation.allInstances.isEmpty
        else { return nil }
        let buffer = try observation.generateScaledMask(
            for: observation.allInstances, scaledToImageFrom: ImageRequestHandler(image))
        return flags(of: buffer, width: image.width, height: image.height)
    }

    /// The four corners of the page Vision finds in `image`, top left, top right, bottom right and
    /// bottom left, in image pixels from the top left; nil when it finds none.
    static func documentCorners(of image: CGImage) async throws -> [CGPoint]? {
        guard let page = try await DetectDocumentSegmentationRequest().perform(on: image) else { return nil }
        let size = CGSize(width: image.width, height: image.height)
        return [page.topLeft, page.topRight, page.bottomRight, page.bottomLeft].map {
            $0.toImageCoordinates(size, origin: .upperLeft)
        }
    }

    /// The mask's one float per pixel as flags; nil for a buffer of another size or format.
    private static func flags(of buffer: CVPixelBuffer, width: Int, height: Int) -> [Bool]? {
        guard CVPixelBufferGetWidth(buffer) == width, CVPixelBufferGetHeight(buffer) == height,
            CVPixelBufferGetPixelFormatType(buffer) == kCVPixelFormatType_OneComponent32Float
        else { return nil }
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(buffer) else { return nil }
        let rowBytes = CVPixelBufferGetBytesPerRow(buffer)
        var flags = [Bool](repeating: false, count: width * height)
        for row in 0..<height {
            let values = (base + row * rowBytes).assumingMemoryBound(to: Float.self)
            for column in 0..<width { flags[row * width + column] = values[column] >= subjectFrom }
        }
        return flags
    }
}

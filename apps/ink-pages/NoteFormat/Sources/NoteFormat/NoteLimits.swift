// The largest values the reader takes from a file (#895). A number past them is damage: it is
// refused where it is read, so no later code adds to it or takes memory by it. They are the Mac's own
// safety, far past what a tablet stores, not a fact about the tablet.
import PortableFoundation

enum NoteLimits {
    /// How far from the page's top left corner a coordinate may lie, in page pixels.
    static let coordinate = 1 << 20
    /// The largest font size, in page pixels: the longest side of a page, the Manta's.
    static let fontSize = StrokeRecord.mantaPage.1
    /// The most pixels a picture may hold; one byte each once read. A phone's largest photo fits.
    static let pixels = 1 << 28
    /// The most bytes a picture's data may give once inflated, where the portable reader reads it
    /// (#973): 128 MB, a picture of 33 million pixels in RGBA, well inside the memory of WebAssembly.
    static let pictureBytes = 1 << 27

    /// Whether `value` is a coordinate near a page; an infinite one and `nan` are not.
    static func isCoordinate(_ value: Double) -> Bool {
        value.magnitude <= Double(coordinate)
    }

    static func isCoordinate(_ value: Int) -> Bool {
        value.magnitude <= UInt(coordinate)
    }

    /// The number of pixels of a picture of `width` by `height`; nil when no picture has that size.
    static func pixelCount(width: Int, height: Int) -> Int? {
        let (count, overflow) = width.multipliedReportingOverflow(by: height)
        return width >= 0 && height >= 0 && !overflow && count <= pixels ? count : nil
    }
}

extension PageRect {
    /// Whether every edge lies near a page (`NoteLimits.coordinate`).
    var isNearAPage: Bool { [x, y, width, height].allSatisfy { NoteLimits.isCoordinate($0) } }
}

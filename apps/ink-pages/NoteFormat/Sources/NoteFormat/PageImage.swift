// The layer composition is ported from supernote-tool (supernotelib/converter.py
// `ImageConverter`, commit c1019f1), Copyright (c) 2020 jya, Apache License 2.0; see
// ../../../NOTICE.md (#261).
import PortableFoundation

/// A page template whose stored background the reader could not draw: its `PAGESTYLE` and why.
/// The page is drawn without it, and the caller shows a marker and logs the style (#308).
public struct TemplateFailure: Sendable, Equatable {
    public let style: String
    public let reason: NoteFormatError
}

/// A page drawn as one grey byte per pixel, 0 black to 255 white.
public struct PageBitmap: Sendable, Equatable {
    public let width: Int
    public let height: Int
    public let pixels: [UInt8]
    /// Set when the page's template could not be drawn under the other layers.
    public let templateFailure: TemplateFailure?

    public init(width: Int, height: Int, pixels: [UInt8], templateFailure: TemplateFailure? = nil) {
        self.width = width
        self.height = height
        self.pixels = pixels
        self.templateFailure = templateFailure
    }

    /// The share of pixels, 0 to 1, whose grey differs from `other` by more than `threshold`.
    /// Nil when the sizes differ.
    public func differingShare(from other: PageBitmap, threshold: Int) -> Double? {
        guard width == other.width, height == other.height, !pixels.isEmpty else { return nil }
        let differing = zip(pixels, other.pixels).reduce(0) {
            abs(Int($1.0) - Int($1.1)) > threshold ? $0 + 1 : $0
        }
        return Double(differing) / Double(pixels.count)
    }
}

/// Reads the picture a custom template is stored as. A system with no picture reader of its own takes
/// the one its host gives: a browser decodes the PNG itself (#969).
public struct TemplatePictureReader: Sendable {
    /// The size the picture declares, asked before any memory is taken for its pixels (#895).
    let size: @Sendable (Data) throws -> (width: Int, height: Int)
    let bitmap: @Sendable (Data) throws -> PageBitmap

    public init(
        size: @escaping @Sendable (Data) throws -> (width: Int, height: Int),
        bitmap: @escaping @Sendable (Data) throws -> PageBitmap
    ) {
        self.size = size
        self.bitmap = bitmap
    }

    /// What this system reads a picture with; where it has nothing, each call fails with `drawingUnavailable`.
    public static let system = TemplatePictureReader(
        size: { try PageDrawing.pictureSize($0) }, bitmap: { try PageBitmap(imageData: $0) })
}

extension NoteFile {
    static let rleEncoding = "RATTA_RLE"
    static let backgroundLayer = "BGLAYER"
    static let mainLayer = "MAINLAYER"
    static let whiteStyle = "style_white"
    static let customStylePrefix = "user_"
    /// The size of the stored background of a blank `style_white` page (supernotelib
    /// `SPECIAL_WHITE_STYLE_BLOCK_SIZE`), whose long runs are short.
    static let blankWhiteBlockSize = 0x140e

    /// Draws page `index`, counted from 0: the shown layers in `LAYERSEQ` order over the
    /// background, on white. A background that cannot be decoded leaves the ink drawn and sets
    /// `templateFailure`; any other layer that cannot be decoded fails the page. Without
    /// `template`, the background layer is left out: the ink alone, on white (#323). Without
    /// `ink`, only the background: what a lifted selection leaves behind (#325). `reader` reads a
    /// custom template's picture.
    public func render(
        page index: Int, template: Bool = true, ink: Bool = true, reader: TemplatePictureReader = .system
    ) throws -> PageBitmap {
        guard pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let page = pages[index]
        guard !page.layers.isEmpty else {
            throw NoteFormatError.unknownProtocol("a page without layers (\(page.metadata["PROTOCOL"] ?? "none"))")
        }
        let (portraitWidth, portraitHeight) = pageSize
        let (width, height) =
            page.isHorizontal
            ? (portraitHeight, portraitWidth) : (portraitWidth, portraitHeight)
        var canvas = [UInt8](repeating: RattaRLE.Grey.transparent, count: width * height)
        let visibility = page.visibility
        var templateFailure: TemplateFailure?
        let pictures = pictureBoxes(page: index)

        for name in page.layerOrder.reversed() {
            // supernotelib `_get_layer_visibility`: with LAYERINFO, a layer it does not name is
            // hidden, except MAINLAYER. Without LAYERINFO every layer is shown.
            let shown = visibility.isEmpty || (visibility[name] ?? (name == Self.mainLayer))
            guard shown, template || name != Self.backgroundLayer, ink || name == Self.backgroundLayer,
                let layer = page.layers.first(where: { $0.name == name }),
                layer.bitmapAddress != 0
            else { continue }
            let pixels: [UInt8]
            do {
                pixels = try layerPixels(
                    layer, of: page, width: width, height: height,
                    pictures: name == Self.backgroundLayer ? [] : pictures, reader: reader)
            } catch let error as NoteFormatError where name == Self.backgroundLayer && error != .drawingUnavailable {
                templateFailure = TemplateFailure(style: page.style ?? "none", reason: error)
                continue
            } catch {
                return try NoteFormatError.naming(page: index) { throw error }
            }
            // What no layer covers stays `Grey.transparent`, 255, the white of the page.
            for offset in 0..<canvas.count where pixels[offset] != RattaRLE.Grey.transparent {
                canvas[offset] = pixels[offset]
            }
        }
        return PageBitmap(width: width, height: height, pixels: canvas, templateFailure: templateFailure)
    }

    /// The boxes in which an ink layer of page `index` takes the picture codes (#512): a picture's
    /// and a text box's, as the element records say. A page whose elements cannot be read, or a
    /// file before greyscale, keeps the ink table everywhere.
    func pictureBoxes(page index: Int) -> [CGRect] {
        guard storesGreyscale else { return [] }
        return ((try? readElements(page: index).elements) ?? []).filter { $0.kind != .stroke }.map(\.bounds)
    }

    /// The picture file of page `index`'s custom template; nil when the page has none.
    public func customTemplate(page index: Int) throws -> Data? {
        guard pages.indices.contains(index) else { throw NoteFormatError.badPage(index) }
        let page = pages[index]
        guard let layer = page.layers.first(where: { $0.name == Self.backgroundLayer }) else { return nil }
        return try NoteFormatError.naming(page: index) { try customTemplate(layer, of: page) }
    }

    private func customTemplate(_ layer: Layer, of page: Page) throws -> Data? {
        guard layer.name == Self.backgroundLayer, layer.bitmapAddress != 0,
            page.style?.hasPrefix(Self.customStylePrefix) == true
        else { return nil }
        return Data(try block(at: layer.bitmapAddress))
    }

    func layerPixels(
        _ layer: Layer, of page: Page, width: Int, height: Int, pictures: [CGRect] = [],
        reader: TemplatePictureReader = .system
    ) throws -> [UInt8] {
        if let picture = try customTemplate(layer, of: page) {
            guard try reader.size(picture) == (width, height) else { throw NoteFormatError.badPicture(layer.name) }
            let bitmap = try reader.bitmap(picture)
            // A reader from outside is not trusted to give what it declared.
            guard (bitmap.width, bitmap.height) == (width, height), bitmap.pixels.count == width * height else {
                throw NoteFormatError.badPicture(layer.name)
            }
            return bitmap.pixels
        }
        let data = try block(at: layer.bitmapAddress)
        let isBackground = layer.name == Self.backgroundLayer
        guard layer.encoding == Self.rleEncoding else {
            throw NoteFormatError.unknownProtocol(layer.encoding ?? "none")
        }
        let blankPage =
            isBackground && page.style == Self.whiteStyle
            && data.count == Self.blankWhiteBlockSize
        return try RattaRLE.decode(
            data, width: width, height: height, blankPage: blankPage, greyscale: storesGreyscale,
            pictures: pictures)
    }
}

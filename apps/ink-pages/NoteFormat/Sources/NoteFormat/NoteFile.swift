// Ported from supernote-tool (supernotelib/parser.py and fileformat.py, commit c1019f1),
// Copyright (c) 2020 jya, Apache License 2.0; see ../../../NOTICE.md (#261).
import PortableFoundation

/// The `<KEY:VALUE>` pairs of one metadata block, in file order. A key can repeat.
public struct Metadata: Sendable, Equatable {
    public let pairs: [Pair]

    public struct Pair: Sendable, Equatable {
        public let key: String
        public let value: String
    }

    public init(pairs: [Pair]) {
        self.pairs = pairs
    }

    /// Parses `<KEY1:VALUE1><KEY2:VALUE2>...`, as supernotelib's `_extract_parameters` does.
    public init(text: String) {
        let pattern = /<([^:<>]+):(.*?)>/
        pairs = text.matches(of: pattern).map { Pair(key: String($0.1), value: String($0.2)) }
    }

    /// The first value of `key`, or nil.
    public subscript(key: String) -> String? {
        pairs.first { $0.key == key }?.value
    }

    /// The first value of `key` read as a byte address; nil when absent or not a number.
    public func address(_ key: String) -> Int? {
        self[key].flatMap(Self.address(text:))
    }

    /// The number an address field holds. One too large for this system's `Int` reads as the largest,
    /// which is outside every file, so it is damage here as it is elsewhere, never a missing part (#969).
    static func address(text: String) -> Int? {
        Int64(text).map { Int(clamping: $0) }
    }
}

/// One layer of a page: its name, its encoding and where its bitmap is.
public struct Layer: Sendable, Equatable {
    public let key: String
    public let name: String
    public let encoding: String?
    public let bitmapAddress: Int
    public let type: String?
}

/// One page: its metadata and its layers, in the order of `NoteFile.layerKeys`.
public struct Page: Sendable, Equatable {
    public let metadata: Metadata
    public let layers: [Layer]

    /// The page template, such as `style_white`, or `user_...` for a custom picture.
    public var style: String? { metadata["PAGESTYLE"] }

    /// A landscape page: its stored bitmap is the page's width and height swapped.
    public var isHorizontal: Bool {
        let orientation = metadata["ORIENTATION"]
        return orientation == "1090" || orientation == "1270"
    }

    /// The layer names from top to bottom (`LAYERSEQ`); the default stack when absent.
    public var layerOrder: [String] {
        guard let sequence = metadata["LAYERSEQ"], !sequence.isEmpty else {
            return NoteFile.layerKeys
        }
        return sequence.split(separator: ",").map(String.init)
    }

    /// Which layers are shown, from `LAYERINFO`. A layer it does not name is shown.
    public var visibility: [String: Bool] {
        guard var info = metadata["LAYERINFO"], info != "none" else { return [:] }
        info = info.replacingOccurrences(of: "#", with: ":")
        let decoder = JSONDecoder()
        let entries =
            (try? decoder.decode([LayerInfo].self, from: Data(info.utf8)))
            ?? Data(base64Encoded: info).flatMap { try? decoder.decode([LayerInfo].self, from: $0) }
        var shown: [String: Bool] = [:]
        for entry in entries ?? [] {
            if entry.isBackground {
                shown["BGLAYER"] = entry.isVisible
            } else if entry.id == 0 {
                shown["MAINLAYER"] = entry.isVisible
            } else {
                shown["LAYER\(entry.id)"] = entry.isVisible
            }
        }
        return shown
    }
}

/// One layer of a page's `LAYERINFO`: a value it lacks, or of another type, is the tablet's default.
private struct LayerInfo: Decodable {
    let id: Int
    let isVisible: Bool
    let isBackground: Bool

    enum CodingKeys: String, CodingKey {
        case id = "layerId"
        case isVisible
        case isBackground = "isBackgroundLayer"
    }

    init(from decoder: any Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        func flag(_ key: CodingKeys) -> Bool? {
            (try? values.decode(Bool.self, forKey: key)) ?? (try? values.decode(Int.self, forKey: key)).map { $0 != 0 }
        }
        id = (try? values.decode(Int.self, forKey: .id)) ?? 0
        isVisible = flag(.isVisible) ?? true
        isBackground = flag(.isBackground) ?? false
    }
}

/// A parsed `.note` file: signature, footer, header and pages. Bitmaps stay in `bytes` and are
/// decoded only when a page is drawn.
public struct NoteFile: Sendable {
    /// The layer keys of a page block, top layer first.
    public static let layerKeys = ["MAINLAYER", "LAYER1", "LAYER2", "LAYER3", "BGLAYER"]

    /// The format versions this reader was ported for, with the firmware that wrote each
    /// (supernotelib `SupernoteXParser.SN_SIGNATURES`; registry item notefile.format-versions).
    public static let knownVersions = Set(Registry.NotefileFormatVersions.knownVersions)

    /// The first version that stores anti-aliased greys (supernotelib `supports_highres_grayscale`).
    static let firstGreyscaleVersion = Registry.NotefileFormatVersions.firstGreyscaleVersion

    static let fileTypeLength = 4
    static let signaturePrefix = Registry.NotefileFormatVersions.signaturePrefix
    static let versionDigits = 8
    static let wordSize = 4

    public let bytes: [UInt8]
    /// The file type in the first 4 bytes: `note` or `mark`.
    public let fileType: String
    public let version: Int
    public let header: Metadata
    public let footer: Metadata
    public let pages: [Page]

    public init(data: Data) throws {
        try self.init(bytes: [UInt8](data))
    }

    /// Reads `bytes` through the reader's port (#294), so every caller passes the kill switch (#293).
    public init(bytes: [UInt8]) throws {
        self = try NoteReader.port().read(bytes: bytes)
    }

    /// The level-2 parse itself (`FormatReader`).
    init(parsing bytes: [UInt8]) throws {
        self.bytes = bytes
        (fileType, version, footer, header) = try Self.head(bytes)
        let pageAddresses = try Self.pageAddresses(footer)
        guard !pageAddresses.isEmpty else {
            throw NoteFormatError.badFooter("it lists no page")
        }
        pages = try pageAddresses.enumerated().map { index, address in
            try NoteFormatError.naming(page: index) { try Self.page(bytes, at: address) }
        }
    }

    /// The model the header of `bytes` names, read without its pages, for a note whose pages cannot be read
    /// (#928): `.some(nil)` when the header names none, nil when even the header cannot be read.
    static func headModel(_ bytes: [UInt8]) -> String?? {
        guard let (_, _, _, header) = try? head(bytes) else { return nil }
        return .some(header["APPLY_EQUIPMENT"])
    }

    /// The file type, the version, the footer and the header: what the reader reads before the pages.
    private static func head(_ bytes: [UInt8]) throws -> (String, Int, Metadata, Metadata) {
        let signatureEnd = Self.fileTypeLength + Self.signaturePrefix.count + Self.versionDigits
        guard bytes.count > signatureEnd + Self.wordSize,
            let signature = String(bytes: bytes[Self.fileTypeLength..<signatureEnd], encoding: .ascii),
            signature.hasPrefix(Self.signaturePrefix),
            let version = Int(signature.dropFirst(Self.signaturePrefix.count)),
            Self.knownVersions.contains(version)
        else {
            let start = String(decoding: bytes.prefix(signatureEnd), as: UTF8.self)
            throw NoteFormatError.unsupportedVersion(start.isEmpty ? "an empty file" : start)
        }
        let fileType = String(decoding: bytes.prefix(Self.fileTypeLength), as: UTF8.self)

        let footerAddress = Self.word(bytes, at: bytes.count - Self.wordSize)
        guard footerAddress > signatureEnd, footerAddress < bytes.count - Self.wordSize else {
            throw NoteFormatError.badFooter("its address \(footerAddress) is outside the file")
        }
        let footer = try Self.metadata(bytes, at: footerAddress)
        guard let headerAddress = footer.address("FILE_FEATURE") else {
            throw NoteFormatError.badFooter("it names no header")
        }
        return (fileType, version, footer, try Self.metadata(bytes, at: headerAddress))
    }

    /// The page size in pixels, portrait: Manta (`N5`) 1920 x 2560, else 1404 x 1872.
    public var pageSize: (width: Int, height: Int) {
        Registry.NotefileFormatVersions.largePageModels.contains(model ?? "") ? (1920, 2560) : (1404, 1872)
    }

    /// The code of the tablet model the note was made on, the header's `APPLY_EQUIPMENT` (`N5` is the Manta);
    /// nil when the header names none.
    public var model: String? { header["APPLY_EQUIPMENT"] }

    /// Whether the reader knows the model the note was made on (registry item notefile.format-versions, #928).
    /// A note of another model can be read, never written.
    public var knowsModel: Bool { Self.knows(model: model) }

    static func knows(model: String?) -> Bool { model.map(Registry.NotefileFormatVersions.models.contains) ?? false }

    /// Whether greys are stored with the X2 colour codes.
    public var storesGreyscale: Bool { version >= Self.firstGreyscaleVersion }

    /// The content of the length-prefixed block at `address`.
    public func block(at address: Int) throws -> ArraySlice<UInt8> {
        try Self.block(bytes, at: address)
    }

    /// The page block addresses, page 1 first. A page whose address is no number fails the note,
    /// never a page left out in silence (#895).
    static func pageAddresses(_ footer: Metadata) throws -> [Int] {
        try footer.pairs.compactMap { pair -> (Int, Int)? in
            guard let number = NoteWriter.pageNumber(of: pair.key) else { return nil }
            guard let address = Metadata.address(text: pair.value) else {
                throw NoteFormatError.badFooter("page \(number) has no readable address")
            }
            return (number, address)
        }
        .sorted { $0.0 < $1.0 }
        .map(\.1)
    }

    /// The unsigned word at `offset`. Where `Int` has 32 bits, as in WebAssembly, a larger one reads as
    /// the largest `Int`: past the end of any file, so the check that follows refuses it (#969).
    static func word(_ bytes: [UInt8], at offset: Int) -> Int {
        Int(clamping: bits(bytes, at: offset))
    }

    /// The 32 bits at `offset`, for a signed word or a float.
    static func bits(_ bytes: [UInt8], at offset: Int) -> UInt32 {
        (0..<wordSize).reduce(0) { $0 | UInt32(bytes[offset + $1]) << (8 * $1) }
    }

    static func block(_ bytes: [UInt8], at address: Int) throws -> ArraySlice<UInt8> {
        // Compared by subtraction: an address near the largest integer has no sum (#895).
        guard address >= 0, address <= bytes.count - wordSize else {
            throw NoteFormatError.blockOutOfRange(address: address)
        }
        let length = word(bytes, at: address)
        let start = address + wordSize
        guard length <= bytes.count - start else {
            throw NoteFormatError.blockOutOfRange(address: address)
        }
        return bytes[start..<(start + length)]
    }

    static func metadata(_ bytes: [UInt8], at address: Int) throws -> Metadata {
        guard address != 0 else { return Metadata(pairs: []) }
        return Metadata(text: String(decoding: try block(bytes, at: address), as: UTF8.self))
    }

    static func page(_ bytes: [UInt8], at address: Int) throws -> Page {
        let info = try metadata(bytes, at: address)
        var layers: [Layer] = []
        var sawMainLayer = false
        for key in layerKeys {
            guard let layerAddress = info.address(key), layerAddress != 0 else { continue }
            let layer = try metadata(bytes, at: layerAddress)
            var name = layer["LAYERNAME"] ?? key
            // supernotelib WorkaroundPageWrapper: a second MAINLAYER is the background.
            if name == "MAINLAYER" {
                if sawMainLayer { name = "BGLAYER" }
                sawMainLayer = true
            }
            layers.append(
                Layer(
                    key: key, name: name, encoding: layer["LAYERPROTOCOL"],
                    bitmapAddress: layer.address("LAYERBITMAP") ?? 0, type: layer["LAYERTYPE"]))
        }
        return Page(metadata: info, layers: layers)
    }
}

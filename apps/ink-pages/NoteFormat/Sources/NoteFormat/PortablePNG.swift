// A PNG reader into grey pixels and a writer of grey PNG, for the systems with no image library (#973).
// The reader takes every PNG of the specification (W3C PNG, third edition); it checks each length,
// size and checksum before use, and refuses a picture whose pixels would pass `NoteLimits` before any
// memory is taken for them.
import PortableFoundation

enum PortablePNG {
    static let signature: [UInt8] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

    /// The filter a scanline starts with (PNG, 7.3).
    private enum Filter: UInt8 {
        case none, sub, up, average, paeth
    }

    /// One chunk: its type and where its data lies in the file.
    private struct Chunk {
        let type: String
        let data: ArraySlice<UInt8>
    }

    // MARK: - Reading

    /// The header of the PNG in `bytes`, checked: a size `NoteLimits` takes and a depth its colour has.
    static func header(_ bytes: [UInt8], name: String) throws -> Header {
        let chunks = try chunks(bytes, name: name, upTo: "IHDR")
        guard let first = chunks.first, first.type == "IHDR", first.data.count == headerLength else {
            throw NoteFormatError.badPicture(name)
        }
        let data = Array(first.data)
        let size = (width: bigEndian(data, at: 0), height: bigEndian(data, at: wordBytes))
        // The specification's largest size, checked before `Int`, which has 32 bits in WebAssembly.
        guard max(size.width, size.height) <= UInt32(Int32.max) else { throw NoteFormatError.badPicture(name) }
        let (width, height) = (Int(size.width), Int(size.height))
        let header = Header(
            width: width, height: height, depth: Int(data[8]), colour: Int(data[9]), interlaced: data[12] == 1)
        guard width > 0, height > 0, Header.depths[header.colour]?.contains(header.depth) == true,
            data[10] == 0, data[11] == 0, data[12] <= 1
        else { throw NoteFormatError.badPicture(name) }
        guard NoteLimits.pixelCount(width: width, height: height) != nil,
            header.dataBytes <= Int64(NoteLimits.pictureBytes)
        else { throw NoteFormatError.badBitmapSize(width: width, height: height) }
        return header
    }

    /// The picture in `bytes` as grey pixels, on white where it is transparent.
    static func decode(_ bytes: [UInt8], name: String) throws -> PageBitmap {
        let header = try header(bytes, name: name)
        var compressed: [UInt8] = []
        var palette: [UInt8] = []
        var transparency: [UInt8] = []
        for chunk in try chunks(bytes, name: name, upTo: "IEND") {
            switch chunk.type {
            case "IDAT": compressed += chunk.data
            case "PLTE": palette = Array(chunk.data)
            case "tRNS": transparency = Array(chunk.data)
            default: continue
            }
        }
        let paletteValid = palette.count % paletteEntryBytes == 0 && palette.count <= paletteEntryBytes * paletteEntries
        guard !compressed.isEmpty, paletteValid, header.colour != Header.paletteColour || !palette.isEmpty else {
            throw NoteFormatError.badPicture(name)
        }
        var data: [UInt8]
        do {
            data = try Deflate.inflate(compressed, expected: Int(header.dataBytes))
        } catch {
            throw NoteFormatError.badPicture(name)
        }
        let samples = Samples(header: header, palette: palette, transparency: transparency, name: name)
        var pixels = [UInt8](repeating: 0, count: header.width * header.height)
        // The scanlines are undone in place and read through the buffers: arrays read a byte at a
        // time took seconds for a page in a debug build.
        try data.withUnsafeMutableBufferPointer { raw in
            try pixels.withUnsafeMutableBufferPointer { out in
                var offset = 0
                for pass in header.passes where pass.width > 0 && pass.height > 0 {
                    let length = Int(header.lineBytes(pass.width)) - 1
                    for row in 0..<pass.height {
                        let above = row == 0 ? nil : offset + 1 - (length + 1)
                        guard unfilter(raw, at: offset, length: length, above: above, step: header.filterStep) else {
                            throw NoteFormatError.badPicture(name)
                        }
                        try samples.row(raw, line: offset + 1, of: pass, row: row, into: out)
                        offset += length + 1
                    }
                }
            }
        }
        return PageBitmap(width: header.width, height: header.height, pixels: pixels)
    }

    /// The chunks of `bytes` up to the first of type `last`, that one included, each checked: its
    /// length inside the file, and the CRC of every chunk the picture needs.
    private static func chunks(_ bytes: [UInt8], name: String, upTo last: String) throws -> [Chunk] {
        guard bytes.starts(with: signature) else { throw NoteFormatError.badPicture(name) }
        var chunks: [Chunk] = []
        var at = signature.count
        while at < bytes.count {
            guard bytes.count - at >= chunkOverhead else { throw NoteFormatError.badPicture(name) }
            let length = Int64(bigEndian(bytes, at: at))
            guard length <= Int64(bytes.count - at - chunkOverhead) else { throw NoteFormatError.badPicture(name) }
            let start = at + 2 * wordBytes
            let end = start + Int(length)
            let type = String(decoding: bytes[(at + wordBytes)..<start], as: UTF8.self)
            // A chunk whose type starts with a capital letter is one a reader must understand.
            let critical = bytes[at + wordBytes] & 0x20 == 0
            if critical {
                guard ["IHDR", "PLTE", "IDAT", "IEND"].contains(type) else { throw NoteFormatError.badPicture(name) }
            }
            // The transparency is not critical, but it changes the pixels: damaged, it is refused too.
            if critical || type == "tRNS" {
                guard Deflate.crc32(bytes[(at + wordBytes)..<end]) == bigEndian(bytes, at: end) else {
                    throw NoteFormatError.badPicture(name)
                }
            }
            chunks.append(Chunk(type: type, data: bytes[start..<end]))
            if type == last { return chunks }
            at = end + wordBytes
        }
        throw NoteFormatError.badPicture(name)
    }

    /// Undoes the filter of the scanline whose filter byte is at `offset`, in place, over the
    /// scanline at `above` of the same pass, or none on its first row; false for a filter that does
    /// not exist.
    private static func unfilter(
        _ raw: UnsafeMutableBufferPointer<UInt8>, at offset: Int, length: Int, above: Int?, step: Int
    ) -> Bool {
        let line = offset + 1
        guard let filter = Filter(rawValue: raw[offset]) else { return false }
        // The first row of a pass has none above: Up adds nothing, Average and Paeth take only the left.
        guard let above else {
            if filter != .none && filter != .up {
                for index in step..<max(step, length) {
                    raw[line + index] &+= filter == .average ? raw[line + index - step] / 2 : raw[line + index - step]
                }
            }
            return true
        }
        switch filter {
        case .none: break
        case .sub: for index in step..<max(step, length) { raw[line + index] &+= raw[line + index - step] }
        case .up: for index in 0..<length { raw[line + index] &+= raw[above + index] }
        case .average:
            for index in 0..<min(step, length) { raw[line + index] &+= raw[above + index] / 2 }
            for index in step..<max(step, length) {
                raw[line + index] &+= UInt8((Int(raw[line + index - step]) + Int(raw[above + index])) / 2)
            }
        case .paeth:
            for index in 0..<min(step, length) { raw[line + index] &+= raw[above + index] }
            for index in step..<max(step, length) {
                raw[line + index] &+= paeth(
                    Int(raw[line + index - step]), Int(raw[above + index]), Int(raw[above + index - step]))
            }
        }
        return true
    }

    private static func paeth(_ left: Int, _ above: Int, _ corner: Int) -> UInt8 {
        let estimate = left + above - corner
        let (toLeft, toAbove, toCorner) = (abs(estimate - left), abs(estimate - above), abs(estimate - corner))
        if toLeft <= toAbove && toLeft <= toCorner { return UInt8(left) }
        return toAbove <= toCorner ? UInt8(above) : UInt8(corner)
    }

    // MARK: - Writing

    /// `bitmap` as a PNG of 8-bit grey, no filter, one data chunk.
    static func encode(_ bitmap: PageBitmap) throws -> [UInt8] {
        guard bitmap.width > 0, bitmap.height > 0,
            let count = NoteLimits.pixelCount(width: bitmap.width, height: bitmap.height)
        else { throw NoteFormatError.badBitmapSize(width: bitmap.width, height: bitmap.height) }
        guard bitmap.pixels.count == count else {
            throw NoteFormatError.badBitmapLength(expected: count, got: bitmap.pixels.count)
        }
        var lines: [UInt8] = []
        lines.reserveCapacity((bitmap.width + 1) * bitmap.height)
        for row in 0..<bitmap.height {
            lines.append(0)
            lines += bitmap.pixels[(row * bitmap.width)..<((row + 1) * bitmap.width)]
        }
        let size = Deflate.bigEndian(UInt32(bitmap.width)) + Deflate.bigEndian(UInt32(bitmap.height))
        // 8 bits of grey, then deflate, the standard filters and no interlace.
        let header = size + [8, 0, 0, 0, 0]
        return signature + chunk("IHDR", header) + chunk("IDAT", Deflate.deflate(lines)) + chunk("IEND", [])
    }

    private static func chunk(_ type: String, _ data: [UInt8]) -> [UInt8] {
        let typed = Array(type.utf8) + data
        return Deflate.bigEndian(UInt32(data.count)) + typed + Deflate.bigEndian(Deflate.crc32(typed))
    }

    // MARK: - Help

    /// The IHDR chunk's data length; a chunk's length, type and CRC, a word each.
    private static let headerLength = 13
    private static let wordBytes = 4
    private static let chunkOverhead = 12
    /// A palette's entries, 3 bytes each, at most one for each value of an 8-bit index.
    private static let paletteEntryBytes = 3
    private static let paletteEntries = Int(UInt8.max) + 1

    private static func bigEndian(_ bytes: [UInt8], at offset: Int) -> UInt32 {
        (0..<wordBytes).reduce(0) { $0 << 8 | UInt32(bytes[offset + $1]) }
    }

    private static func bigEndian16(_ bytes: [UInt8], at offset: Int) -> UInt16 {
        UInt16(bytes[offset]) << 8 | UInt16(bytes[offset + 1])
    }
}

// MARK: - The header and the samples

extension PortablePNG {
    /// What the header chunk declares.
    struct Header: Equatable {
        let width: Int
        let height: Int
        let depth: Int
        let colour: Int
        let interlaced: Bool

        /// Samples a pixel holds, by its colour kind: grey, RGB, a palette index, grey and alpha, RGBA.
        static let channelsOf: [Int: Int] = [0: 1, 2: 3, 3: 1, 4: 2, 6: 4]
        static let paletteColour = 3
        var channels: Int { Self.channelsOf[colour] ?? 0 }
        var bitsPerPixel: Int { channels * depth }
        /// The bytes from one pixel to the same sample of the next, for the filters: at least 1.
        var filterStep: Int { max(1, bitsPerPixel / 8) }

        /// The bytes of one filtered scanline of `pixels` pixels, its filter byte first.
        func lineBytes(_ pixels: Int) -> Int64 {
            pixels == 0 ? 0 : 1 + (Int64(pixels) * Int64(bitsPerPixel) + 8 - 1) / 8
        }

        /// The bytes the zlib stream gives: every scanline of every pass.
        var dataBytes: Int64 {
            passes.reduce(0) { $0 + Int64($1.height) * lineBytes($1.width) }
        }

        /// The Adam7 passes, or the whole picture as one, as (first column, column step, first row,
        /// row step, width, height).
        var passes: [Pass] {
            guard interlaced else { return [Pass(x: 0, dx: 1, y: 0, dy: 1, width: width, height: height)] }
            return Self.adam7.map { x, dx, y, dy in
                Pass(
                    x: x, dx: dx, y: y, dy: dy, width: width > x ? (width - x + dx - 1) / dx : 0,
                    height: height > y ? (height - y + dy - 1) / dy : 0)
            }
        }

        static let adam7 = [
            (0, 8, 0, 8), (4, 8, 0, 8), (0, 4, 4, 8), (2, 4, 0, 4), (0, 2, 2, 4), (1, 2, 0, 2), (0, 1, 1, 2),
        ]
        static let depths: [Int: Set<Int>] = [
            0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16],
        ]
    }

    struct Pass {
        let x: Int, dx: Int, y: Int, dy: Int, width: Int, height: Int
    }

    /// How a scanline's samples become one grey: RGB by Rec. 709 luma, as `MantaGreys` of the app weighs
    /// it, 16 bits rounded to 8, then laid on white by its alpha.
    private struct Samples {
        let header: Header
        let palette: [UInt8]
        let transparency: [UInt8]
        /// What a failure calls the picture.
        let name: String

        /// The greys of the scanline that starts at `line`, row `row` of `pass`, into their pixels of `out`.
        func row(
            _ raw: UnsafeMutableBufferPointer<UInt8>, line: Int, of pass: Pass, row: Int,
            into out: UnsafeMutableBufferPointer<UInt8>
        ) throws {
            let (pixels, step) = (pass.width, pass.dx)
            let start = (pass.y + row * pass.dy) * header.width + pass.x
            // The tablet's own kinds, 8-bit RGBA, RGB and grey with no transparent colour, read straight.
            let channels = header.channels
            switch (header.depth, header.colour, transparency.isEmpty) {
            case (8, 0, true):
                for pixel in 0..<pixels { out[start + pixel * step] = raw[line + pixel] }
            case (8, 2, true):
                for pixel in 0..<pixels {
                    let first = line + pixel * channels
                    out[start + pixel * step] = UInt8(luma(Int(raw[first]), Int(raw[first + 1]), Int(raw[first + 2])))
                }
            case (8, 6, _):
                for pixel in 0..<pixels {
                    let first = line + pixel * channels
                    let grey = luma(Int(raw[first]), Int(raw[first + 1]), Int(raw[first + 2]))
                    out[start + pixel * step] = onWhite(grey, Int(raw[first + Self.alphaSample]))
                }
            default:
                for pixel in 0..<pixels {
                    out[start + pixel * step] = try grey(raw, line: line, pixel: pixel)
                }
            }
        }

        /// The grey of pixel `pixel` of the scanline that starts at `line`.
        private func grey(_ raw: UnsafeMutableBufferPointer<UInt8>, line: Int, pixel: Int) throws -> UInt8 {
            let index = pixel * header.channels
            let most = (1 << header.depth) - 1
            func eight(_ offset: Int) -> Int {
                (sample(raw, line: line, index: index + offset) * Self.opaque + most / 2) / most
            }
            func isTransparent(_ offset: Int) -> Bool {
                sample(raw, line: line, index: index + offset) == Int(bigEndian16(transparency, at: 2 * offset))
            }
            switch header.colour {
            case 0:
                return onWhite(eight(0), transparency.count == 2 && isTransparent(0) ? 0 : Self.opaque)
            case 2:
                let clear =
                    transparency.count == Self.rgbTransparencyBytes && isTransparent(0) && isTransparent(1)
                    && isTransparent(2)
                return onWhite(luma(eight(0), eight(1), eight(2)), clear ? 0 : Self.opaque)
            case 3:
                let entry = sample(raw, line: line, index: index)
                let at = PortablePNG.paletteEntryBytes * entry
                guard at + 2 < palette.count else { throw NoteFormatError.badPicture(name) }
                let grey = luma(Int(palette[at]), Int(palette[at + 1]), Int(palette[at + 2]))
                return onWhite(grey, entry < transparency.count ? Int(transparency[entry]) : Self.opaque)
            case 4:
                return onWhite(eight(0), eight(1))
            default:
                return onWhite(luma(eight(0), eight(1), eight(2)), eight(Self.alphaSample))
            }
        }

        /// Sample `index` of the scanline at `line`, packed from the most significant bit of each byte.
        private func sample(_ raw: UnsafeMutableBufferPointer<UInt8>, line: Int, index: Int) -> Int {
            switch header.depth {
            case 16: return Int(raw[line + 2 * index]) << 8 | Int(raw[line + 2 * index + 1])
            case 8: return Int(raw[line + index])
            default:
                let bit = index * header.depth
                let shift = 8 - header.depth - bit % 8
                return Int(raw[line + bit / 8]) >> shift & ((1 << header.depth) - 1)
            }
        }

        /// `grey` laid on white by `alpha`, both 0 to 255.
        private func onWhite(_ grey: Int, _ alpha: Int) -> UInt8 {
            UInt8((grey * alpha + Self.opaque * (Self.opaque - alpha) + Self.opaque / 2) / Self.opaque)
        }

        private func luma(_ red: Int, _ green: Int, _ blue: Int) -> Int {
            let (weights, scale) = (Self.lumaWeights, Self.lumaScale)
            return (red * weights.red + green * weights.green + blue * weights.blue + scale / 2) / scale
        }

        /// White, and an alpha that hides nothing.
        static let opaque = Int(UInt8.max)
        /// RGBA's alpha follows its three colours; RGB's transparent colour is 3 samples of 2 bytes.
        static let alphaSample = 3
        static let rgbTransparencyBytes = 6
        /// Rec. 709 luma, in ten-thousandths.
        static let lumaWeights = (red: 2126, green: 7152, blue: 722)
        static let lumaScale = 10_000
    }
}

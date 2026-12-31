// Ported from supernote-tool (supernotelib/decoder.py and color.py, commit c1019f1),
// Copyright (c) 2020 jya, Apache License 2.0; see ../../../NOTICE.md (#261).

import PortableFoundation

/// The run-length encoding of a layer bitmap (`LAYERPROTOCOL` `RATTA_RLE`), decoded to one
/// grey byte per pixel, with `Grey.transparent` where the layer shows what is under it.
public enum RattaRLE {
    /// The grey values a decoded layer holds (supernotelib's default grey palette).
    public enum Grey {
        public static let black: UInt8 = 0x00
        public static let darkGray: UInt8 = 0x9d
        public static let gray: UInt8 = 0xc9
        public static let white: UInt8 = 0xfe
        public static let transparent: UInt8 = 0xff
        static let darkGrayCompat: UInt8 = 0x30
        static let grayCompat: UInt8 = 0x50
    }

    /// The colour codes of files before `firstGreyscaleVersion`, as (code, grey) pairs in the
    /// registry's order (`notefile.greyscale-codes`, #512).
    static let codePairs = pairs(Registry.NotefileGreyscaleCodes.inkCodes)
    static let codes = Dictionary(uniqueKeysWithValues: codePairs)

    /// The colour codes of greyscale files: four codes moved, the old two mean compat greys, and
    /// any other code is an anti-aliased grey whose value is the code itself.
    static let greyscaleCodePairs = pairs(Registry.NotefileGreyscaleCodes.greyscaleInkCodes)
    static let greyscaleCodes = Dictionary(uniqueKeysWithValues: greyscaleCodePairs)

    /// The colour codes inside a picture or a text box of a greyscale file (#512): a grey whose value is one of
    /// the ink codes is stored as the grey that code means, and that grey as the code, so each pair
    /// swaps and every other code is its own grey. Measured on the Manta with `picture-tablet.note`
    /// (each of the greys 97 to 104) and `content.note` (black and white). The same codes in ink
    /// mean black, transparent and the compat greys (`greyscaleCodes`), so a layer's pixels take
    /// this table only inside a picture's or a text box's box, which the element records give.
    static let pictureCodes = Dictionary(
        uniqueKeysWithValues: pairs(Registry.NotefileGreyscaleCodes.pictureCodeSwaps).flatMap {
            [($0.0, $0.1), ($0.1, $0.0)]
        })

    /// A registry list of codes and greys, one after the other, as (code, grey) pairs.
    static func pairs(_ flat: [Int]) -> [(UInt8, UInt8)] {
        stride(from: 0, to: flat.count - 1, by: 2).map { (UInt8(flat[$0]), UInt8(flat[$0 + 1])) }
    }

    /// What `decode` reads for each of the 256 codes: a table's grey, or the code itself.
    static let ownCodes = everyCode(in: [:])
    static let greys = everyCode(in: codes)
    static let greyscaleGreys = everyCode(in: greyscaleCodes)
    static let pictureGreys = everyCode(in: pictureCodes)

    static func everyCode(in table: [UInt8: UInt8]) -> [UInt8] { (0...UInt8.max).map { table[$0] ?? $0 } }

    static let longRunMarker: UInt8 = 0xff
    static let longRun = 0x4000
    static let longRunOfBlankPage = 0x400
    static let continuation: UInt8 = 0x80
    static let lowBits = 0x7f
    static let continuationShift = 7
    static let tailShifts = 8

    /// Decodes `data` into `width * height` grey bytes.
    ///
    /// - Parameters:
    ///   - blankPage: the background of a `style_white` page stored as the short blank block,
    ///     whose long runs are `longRunOfBlankPage` pixels.
    ///   - greyscale: the file stores the X2 colour codes (`NoteFile.storesGreyscale`).
    public static func decode(
        _ data: ArraySlice<UInt8>, width: Int, height: Int, blankPage: Bool = false,
        greyscale: Bool, pictures: [CGRect] = []
    ) throws -> [UInt8] {
        guard let expected = NoteLimits.pixelCount(width: width, height: height) else {
            throw NoteFormatError.badBitmapSize(width: width, height: height)
        }
        // With pictures (and text boxes), the codes stay as they are and each pixel takes its table below.
        let ink = greyscale ? greyscaleGreys : greys
        let table = pictures.isEmpty ? ink : ownCodes
        // Written in place, with no growing array and no dictionary: a page has 4.9 million pixels (#917).
        // A synthetic page of 385,701 runs, 2026-12-31: 12.9 to 3.5 ms native, 14.7 to 5.5 ms as WebAssembly.
        var pixels = try [UInt8](unsafeUninitializedCapacity: expected) { page, count in
            try data.withUnsafeBufferPointer { bytes in
                try fill(page, count: &count, from: bytes, table: table, blankPage: blankPage)
            }
        }
        guard !pictures.isEmpty else { return pixels }
        let inPicture = mask(pictures, width: width, height: height)
        let picture = greyscale ? pictureGreys : ink
        for offset in 0..<expected {
            let code = Int(pixels[offset])
            pixels[offset] = inPicture[offset] ? picture[code] : ink[code]
        }
        return pixels
    }

    /// Fills `page` with the runs of `bytes`, each code as its grey in `table`; `count` is the number of
    /// pixels written so far. Throws unless the runs give the page's pixels, no more and no fewer.
    private static func fill(
        _ page: UnsafeMutableBufferPointer<UInt8>, count: inout Int, from bytes: UnsafeBufferPointer<UInt8>,
        table: [UInt8], blankPage: Bool
    ) throws {
        func emit(_ code: UInt8, _ length: Int) throws {
            guard length <= page.count - count else {
                throw NoteFormatError.badBitmapLength(expected: page.count, got: count + length)
            }
            page[count..<(count + length)].initialize(repeating: table[Int(code)])
            count += length
        }

        var held: (code: UInt8, length: UInt8)?
        var index = 0
        while index + 1 < bytes.count {
            let code = bytes[index]
            let length = bytes[index + 1]
            index += 2
            if let previous = held {
                held = nil
                let previousRun = (Int(previous.length) & lowBits) + 1
                if code == previous.code {
                    try emit(code, 1 + Int(length) + (previousRun << continuationShift))
                    continue
                }
                try emit(previous.code, previousRun << continuationShift)
            }
            if length == longRunMarker {
                try emit(code, blankPage ? longRunOfBlankPage : longRun)
            } else if length & continuation != 0 {
                held = (code, length)
            } else {
                try emit(code, Int(length) + 1)
            }
        }
        if let tail = held {
            // supernotelib `_adjust_tail_length`: the largest run that still fits the page.
            let gap = page.count - count
            for shift in stride(from: tailShifts - 1, through: 0, by: -1) {
                let run = ((Int(tail.length) & lowBits) + 1) << shift
                if run <= gap {
                    try emit(tail.code, run)
                    break
                }
            }
        }
        guard count == page.count else {
            throw NoteFormatError.badBitmapLength(expected: page.count, got: count)
        }
    }

    /// Whether each of `width * height` pixels lies inside one of `pictures`, clipped to the page.
    static func mask(_ pictures: [CGRect], width: Int, height: Int) -> [Bool] {
        var inPicture = [Bool](repeating: false, count: width * height)
        for box in pictures {
            let clipped = box.integral.intersection(CGRect(x: 0, y: 0, width: width, height: height))
            guard !clipped.isNull, !clipped.isEmpty else { continue }
            for row in Int(clipped.minY)..<Int(clipped.maxY) {
                for column in Int(clipped.minX)..<Int(clipped.maxX) { inPicture[row * width + column] = true }
            }
        }
        return inPicture
    }
    /// The codes `encode` writes for the greys `decode` returns; any other grey is its own code.
    static let encodeCodes = (0...255).map { code(for: UInt8($0), greyscale: false) }
    static let greyscaleEncodeCodes = (0...255).map { code(for: UInt8($0), greyscale: true) }

    static func code(for grey: UInt8, greyscale: Bool) -> UInt8 {
        let table = greyscale ? greyscaleCodes : codes
        // The first code of each grey, in the registry's order.
        if let found = (greyscale ? greyscaleCodePairs : codePairs).first(where: { $0.1 == grey }) { return found.0 }
        // A grey that is itself a table code would decode as another grey: the nearest that is not.
        var value = grey
        while table[value] != nil { value = value < 0x80 ? value + 1 : value - 1 }
        return value
    }

    /// Encodes `width * height` grey bytes, as `decode` reads them back (#263). Runs longer than
    /// 128 pixels are a held pair plus a pair of the same code; runs of `longRun` use its marker.
    /// A grey that only an older file stores, or that collides with a colour code, comes back as
    /// the nearest grey `decode` returns. In a greyscale file, a pixel inside one of `pictures` (a
    /// picture's or a text box's box, in a layer `width` pixels wide) takes `pictureCodes`, as
    /// `decode` reads it, so every grey there comes back unchanged (#912).
    public static func encode(
        _ pixels: [UInt8], greyscale: Bool, width: Int = 0, pictures: [CGRect] = []
    ) -> [UInt8] {
        var out: [UInt8] = []
        func emitRun(_ code: UInt8, _ count: Int) {
            var left = count
            while left > longRun {
                out += [code, longRunMarker]
                left -= longRun
            }
            if left <= lowBits + 1 {
                out += [code, UInt8(left - 1)]
            } else {
                // decode: 1 + length + (held + 1) << 7, with held at most 126 so it is never 0xff.
                let high = (left - 1) >> continuationShift
                let low = (left - 1) & lowBits
                out += [code, continuation | UInt8(high - 1), code, UInt8(low)]
            }
        }
        let codes = greyscale ? greyscaleEncodeCodes : encodeCodes
        let inPicture =
            greyscale && width > 0 && !pictures.isEmpty
            ? mask(pictures, width: width, height: pixels.count / width) : []
        func code(at offset: Int) -> UInt8 {
            let grey = pixels[offset]
            return offset < inPicture.count && inPicture[offset] ? pictureCodes[grey] ?? grey : codes[Int(grey)]
        }
        var index = 0
        while index < pixels.count {
            let current = code(at: index)
            var end = index + 1
            while end < pixels.count, code(at: end) == current { end += 1 }
            emitRun(current, end - index)
            index = end
        }
        return out
    }
}

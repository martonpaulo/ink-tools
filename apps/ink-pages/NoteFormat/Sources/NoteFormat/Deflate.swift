// The zlib stream inside a PNG (RFC 1950 and RFC 1951), for the systems with no image library (#973).
// Plain Swift with whole numbers only, so Linux and WebAssembly give the same bytes.
import PortableFoundation

enum Deflate {
    /// Why a stream cannot be read; the caller names the picture.
    struct Failure: Error, Equatable {
        let reason: String
    }

    // MARK: - Reading

    /// The bytes of the zlib stream `input`, which must give exactly `expected` bytes. It never
    /// writes past `expected`, so a stream takes no more memory than its picture declares.
    static func inflate(_ input: [UInt8], expected: Int) throws -> [UInt8] {
        guard input.count >= zlibHeaderBytes + adlerBytes else { throw Failure(reason: "the stream is too short") }
        let (method, flags) = (Int(input[0]), Int(input[1]))
        guard method & methodMask == deflateMethod, method >> windowShift <= maxWindowBits,
            (method << 8 | flags) % headerCheck == 0, flags & presetDictionary == 0
        else { throw Failure(reason: "the stream header is not zlib's") }
        var reader = BitReader(bytes: input, position: zlibHeaderBytes)
        var out = [UInt8](repeating: 0, count: expected)
        // The bytes are written into `out` through its buffer: an array that grew a byte at a time
        // took seconds for a page in a debug build.
        try out.withUnsafeMutableBufferPointer { buffer in
            var output = Output(buffer: buffer)
            var last = false
            while !last {
                last = try reader.bits(1) == 1
                switch try reader.bits(2) {
                case 0: try stored(&reader, into: &output)
                case 1: try compressed(&reader, Tables.fixed, into: &output)
                case 2: try compressed(&reader, try dynamicTables(&reader), into: &output)
                default: throw Failure(reason: "a block of an unknown kind")
                }
            }
            guard output.written == expected else { throw Failure(reason: "the data ends before the picture does") }
        }
        guard try reader.alignedWord() == adler32(out) else { throw Failure(reason: "the stream's checksum differs") }
        return out
    }

    private static func stored(_ reader: inout BitReader, into out: inout Output) throws {
        reader.alignToByte()
        let length = try reader.bits(16)
        guard try reader.bits(16) == length ^ 0xffff else {
            throw Failure(reason: "a stored block's length is damaged")
        }
        try out.reserve(length)
        for _ in 0..<length { try out.append(try reader.byte()) }
    }

    private static func compressed(_ reader: inout BitReader, _ tables: Tables, into out: inout Output) throws {
        while true {
            let symbol = try tables.literals.decode(&reader)
            if symbol < endOfBlock {
                try out.append(UInt8(symbol))
                continue
            }
            if symbol == endOfBlock { return }
            let code = symbol - firstLengthCode
            guard code < lengthBase.count else { throw Failure(reason: "a length code that does not exist") }
            let length = lengthBase[code] + (try reader.bits(lengthExtra[code]))
            let distanceCode = try tables.distances.decode(&reader)
            guard distanceCode < distanceBase.count else {
                throw Failure(reason: "a distance code that does not exist")
            }
            try out.copy(
                length: length, distance: distanceBase[distanceCode] + (try reader.bits(distanceExtra[distanceCode])))
        }
    }

    private static func dynamicTables(_ reader: inout BitReader) throws -> Tables {
        let literalCount = try reader.bits(countBits) + firstLengthCode
        let distanceCount = try reader.bits(countBits) + 1
        let codeLengthCount = try reader.bits(codeLengthCountBits) + minCodeLengthCodes
        guard literalCount <= maxLiteralCodes, distanceCount <= maxDistanceCodes else {
            throw Failure(reason: "a block declares more codes than exist")
        }
        var codeLengths = [Int](repeating: 0, count: codeLengthOrder.count)
        for index in 0..<codeLengthCount { codeLengths[codeLengthOrder[index]] = try reader.bits(codeLengthBits) }
        let lengthTable = try Huffman(lengths: codeLengths)
        var lengths: [Int] = []
        let total = literalCount + distanceCount
        while lengths.count < total {
            let symbol = try lengthTable.decode(&reader)
            let (value, repeats): (Int, Int)
            if let rule = repeatRules[symbol] {
                let previous = rule.copiesPrevious ? lengths.last : 0
                guard let previous else { throw Failure(reason: "a repeat with nothing before it") }
                (value, repeats) = (previous, rule.least + (try reader.bits(rule.extraBits)))
            } else {
                (value, repeats) = (symbol, 1)
            }
            guard repeats <= total - lengths.count else {
                throw Failure(reason: "the code lengths run past their count")
            }
            lengths += [Int](repeating: value, count: repeats)
        }
        guard lengths[endOfBlock] > 0 else { throw Failure(reason: "a block has no end code") }
        return Tables(
            literals: try Huffman(lengths: Array(lengths[..<literalCount])),
            distances: try Huffman(lengths: Array(lengths[literalCount...])))
    }

    // MARK: - Writing

    /// `data` as a zlib stream: one block of fixed Huffman codes, with matches of up to 258 bytes found
    /// in the last 32 KB by a hash of 3 bytes.
    static func deflate(_ data: [UInt8]) -> [UInt8] {
        var writer = BitWriter()
        writer.out = [0x78, 0x01]
        writer.write(1, count: 1)
        writer.write(1, count: 2)
        var head = [Int32](repeating: -1, count: hashSize)
        var previous = [Int32](repeating: -1, count: window)
        func hash(_ at: Int) -> Int {
            (Int(data[at]) << (2 * hashShift) ^ Int(data[at + 1]) << hashShift ^ Int(data[at + 2])) & (hashSize - 1)
        }
        func insert(_ at: Int) {
            guard at + minMatch <= data.count else { return }
            let key = hash(at)
            previous[at & (window - 1)] = head[key]
            head[key] = Int32(at)
        }
        var at = 0
        while at < data.count {
            var (bestLength, bestDistance) = (0, 0)
            if at + minMatch <= data.count {
                var candidate = Int(head[hash(at)])
                var chain = maxChain
                let longest = min(maxMatch, data.count - at)
                while candidate >= 0, at - candidate <= window, chain > 0 {
                    var length = 0
                    while length < longest, data[candidate + length] == data[at + length] { length += 1 }
                    if length > bestLength { (bestLength, bestDistance) = (length, at - candidate) }
                    if length == longest { break }
                    let next = Int(previous[candidate & (window - 1)])
                    guard next < candidate else { break }
                    candidate = next
                    chain -= 1
                }
            }
            if bestLength >= minMatch {
                writer.writeLength(bestLength, distance: bestDistance)
                for offset in 0..<bestLength { insert(at + offset) }
                at += bestLength
            } else {
                writer.writeLiteral(Int(data[at]))
                insert(at)
                at += 1
            }
        }
        writer.writeLiteral(endOfBlock)
        writer.flush()
        let sum = adler32(data)
        writer.out += bigEndian(sum)
        return writer.out
    }

    // MARK: - Checksums

    static func adler32(_ bytes: [UInt8]) -> UInt32 {
        var (low, high): (UInt32, UInt32) = (1, 0)
        var start = 0
        while start < bytes.count {
            // The most bytes summed before the sums must be reduced, so that they never overflow.
            let end = min(start + adlerRun, bytes.count)
            for index in start..<end {
                low += UInt32(bytes[index])
                high += low
            }
            (low, high) = (low % adlerModulus, high % adlerModulus)
            start = end
        }
        return high << 16 | low
    }

    /// `value` as 4 bytes, the most significant first, as zlib and PNG store a number.
    static func bigEndian(_ value: UInt32) -> [UInt8] {
        (0..<adlerBytes).reversed().map { UInt8(truncatingIfNeeded: value >> (8 * $0)) }
    }

    static func crc32(_ bytes: some Sequence<UInt8>) -> UInt32 {
        ~bytes.reduce(~UInt32(0)) { crcTable[Int(($0 ^ UInt32($1)) & 0xff)] ^ ($0 >> 8) }
    }

    private static let crcTable: [UInt32] = (0..<256).map { index in
        (0..<8).reduce(UInt32(index)) { value, _ in value & 1 == 1 ? 0xedb8_8320 ^ (value >> 1) : value >> 1 }
    }

    // MARK: - The format's numbers

    private static let zlibHeaderBytes = 2
    /// The zlib header's method, in its low 4 bits, and the window's size above them.
    private static let methodMask = 0x0f
    private static let windowShift = 4
    /// A dynamic block's header: the counts of its literal and distance codes in 5 bits each, from 257
    /// and 1, the count of its code-length codes in 4 bits, from 4, and each code length in 3 bits.
    private static let countBits = 5
    private static let codeLengthCountBits = 4
    private static let minCodeLengthCodes = 4
    private static let codeLengthBits = 3
    /// The code-length symbols that repeat: 16 the length before, 17 and 18 a zero, each so many times
    /// at least, plus the value of its extra bits.
    private static let repeatRules: [Int: (copiesPrevious: Bool, least: Int, extraBits: Int)] = [
        16: (true, 3, 2), 17: (false, 3, 3), 18: (false, 11, 7),
    ]
    /// The most bytes Adler-32 sums before reducing them, so that its sums never overflow (RFC 1950).
    private static let adlerRun = 5552
    /// The writer's hash takes 5 bits of each of 3 bytes.
    private static let hashShift = 5
    private static let adlerBytes = 4
    private static let deflateMethod = 8
    private static let maxWindowBits = 7
    private static let headerCheck = 31
    private static let presetDictionary = 0x20
    private static let adlerModulus: UInt32 = 65521
    private static let firstLengthCode = 257
    /// The symbol just before the length codes ends the block.
    static let endOfBlock = firstLengthCode - 1
    private static let maxLiteralCodes = 286
    private static let maxDistanceCodes = 30
    static let lengthBase = [
        3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227,
        258,
    ]
    static let lengthExtra = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]
    static let distanceBase = [
        1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097,
        6145, 8193, 12289, 16385, 24577,
    ]
    static let distanceExtra = [
        0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
    ]
    private static let codeLengthOrder = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]
    /// The fixed codes' lengths, as runs of (symbols, bits): literals 0 to 143 in 8 bits, 144 to 255 in 9,
    /// 256 to 279 in 7, the rest in 8.
    static let fixedLiteralRuns = [(144, 8), (112, 9), (24, 7), (8, 8)]
    static let fixedLiteralLengths = fixedLiteralRuns.flatMap { [Int](repeating: $0.1, count: $0.0) }
    static let fixedDistanceLengths = [Int](repeating: 5, count: 30)
    /// The writer's search: a match of 3 bytes or more, at most 258, in the last 32 KB, through at
    /// most 32 earlier places of the same hash.
    private static let minMatch = 3
    private static let maxMatch = 258
    private static let window = 1 << 15
    private static let hashSize = 1 << 15
    private static let maxChain = 32
}

// MARK: - Bits and codes

extension Deflate {
    /// The bytes written so far into a buffer of the size the picture declares.
    private struct Output {
        let buffer: UnsafeMutableBufferPointer<UInt8>
        var written = 0

        /// Room for `count` more bytes, else the failure that the data runs past the picture.
        func reserve(_ count: Int) throws {
            guard count <= buffer.count - written else { throw Failure(reason: "the data runs past the picture") }
        }

        mutating func append(_ byte: UInt8) throws {
            try reserve(1)
            buffer[written] = byte
            written += 1
        }

        /// `length` bytes from `distance` back. Copied in parts no longer than `distance`, so that no
        /// part overlaps the bytes it copies, and a short distance repeats them as RFC 1951 says.
        mutating func copy(length: Int, distance: Int) throws {
            guard distance >= 1, distance <= written else {
                throw Failure(reason: "a distance reaches before the data")
            }
            try reserve(length)
            guard let base = buffer.baseAddress else { return }
            var left = length
            while left > 0 {
                let part = min(left, distance)
                (base + written).update(from: base + written - distance, count: part)
                written += part
                left -= part
            }
        }
    }

    /// The two code tables of a compressed block.
    struct Tables {
        let literals: Huffman
        let distances: Huffman

        static let fixed = Tables(
            literals: Huffman(known: fixedLiteralLengths), distances: Huffman(known: fixedDistanceLengths))
    }

    /// A canonical Huffman code read through one table of all its longest codes, bit-reversed as the
    /// stream stores them: each entry holds its symbol and its length, 0 where no code is.
    struct Huffman {
        static let maxBits = 15
        /// An entry holds its code's length in its low 4 bits, its symbol above them.
        static let lengthBits = 4
        let bits: Int
        let entries: [UInt16]

        init(lengths: [Int]) throws {
            guard lengths.allSatisfy({ (0...Self.maxBits).contains($0) }) else {
                throw Failure(reason: "a code longer than 15 bits")
            }
            var left = 1
            let counts = Self.counts(lengths)
            for length in 1...Self.maxBits {
                left = left << 1 - counts[length]
                guard left >= 0 else { throw Failure(reason: "a code table holds more codes than fit") }
            }
            self.init(known: lengths)
        }

        /// The code of `lengths` already checked: every length 0 to 15, no more codes than fit.
        init(known lengths: [Int]) {
            let codes = Self.codes(lengths, counts: Self.counts(lengths))
            bits = lengths.max() ?? 0
            var entries = [UInt16](repeating: 0, count: 1 << bits)
            for (symbol, length) in lengths.enumerated() where length > 0 {
                var index = Self.reversed(codes[symbol], length: length)
                while index < entries.count {
                    entries[index] = UInt16(symbol << Self.lengthBits | length)
                    index += 1 << length
                }
            }
            self.entries = entries
        }

        /// How many codes have each length, 0 to 15; none of length 0.
        static func counts(_ lengths: [Int]) -> [Int] {
            var counts = [Int](repeating: 0, count: maxBits + 1)
            for length in lengths where length > 0 { counts[length] += 1 }
            return counts
        }

        /// The canonical code of each symbol (RFC 1951, 3.2.2).
        static func codes(_ lengths: [Int], counts: [Int]) -> [Int] {
            var next = [Int](repeating: 0, count: maxBits + 1)
            var code = 0
            for length in 1...maxBits {
                code = (code + counts[length - 1]) << 1
                next[length] = code
            }
            next[0] = 0
            return lengths.map { length in
                guard length > 0 else { return 0 }
                defer { next[length] += 1 }
                return next[length]
            }
        }

        static func reversed(_ code: Int, length: Int) -> Int {
            (0..<length).reduce(0) { $0 << 1 | (code >> $1 & 1) }
        }

        func decode(_ reader: inout BitReader) throws -> Int {
            let entry = Int(entries[reader.peek(bits)])
            let length = entry & (1 << Self.lengthBits - 1)
            guard length > 0 else { throw Failure(reason: "a code that its table does not hold") }
            try reader.drop(length)
            return entry >> Self.lengthBits
        }
    }

    /// Bits from the least significant of each byte first, as RFC 1951 packs them.
    struct BitReader {
        let bytes: [UInt8]
        var position: Int
        private var buffer: UInt64 = 0
        private var count = 0

        init(bytes: [UInt8], position: Int) {
            self.bytes = bytes
            self.position = position
        }

        private mutating func fill(_ wanted: Int) {
            while count < wanted, position < bytes.count {
                buffer |= UInt64(bytes[position]) << UInt64(count)
                position += 1
                count += 8
            }
        }

        /// The next `wanted` bits, at most 16, without taking them; zeros past the end.
        mutating func peek(_ wanted: Int) -> Int {
            fill(wanted)
            return Int(buffer & (1 << UInt64(wanted) - 1))
        }

        mutating func drop(_ taken: Int) throws {
            guard taken <= count else { throw Failure(reason: "the stream ends early") }
            buffer >>= UInt64(taken)
            count -= taken
        }

        mutating func bits(_ wanted: Int) throws -> Int {
            let value = peek(wanted)
            try drop(wanted)
            return value
        }

        mutating func alignToByte() {
            buffer >>= UInt64(count % 8)
            count -= count % 8
        }

        /// The next whole byte, after `alignToByte`.
        mutating func byte() throws -> UInt8 {
            UInt8(try bits(8))
        }

        /// The 4 bytes after the last block, from its next whole byte, most significant first.
        mutating func alignedWord() throws -> UInt32 {
            alignToByte()
            var word: UInt32 = 0
            for _ in 0..<adlerBytes { word = word << 8 | UInt32(try byte()) }
            return word
        }
    }

    /// Bits packed as `BitReader` reads them, and the fixed codes of the writer.
    struct BitWriter {
        var out: [UInt8] = []
        private var buffer: UInt64 = 0
        private var count = 0

        private static let literalCodes = reversedCodes(fixedLiteralLengths)
        private static let distanceCodes = reversedCodes(fixedDistanceLengths)

        private static func reversedCodes(_ lengths: [Int]) -> [Int] {
            Huffman.codes(lengths, counts: Huffman.counts(lengths)).enumerated().map {
                Huffman.reversed($1, length: lengths[$0])
            }
        }

        mutating func write(_ value: Int, count bits: Int) {
            buffer |= UInt64(value) << UInt64(count)
            count += bits
            while count >= 8 {
                out.append(UInt8(buffer & 0xff))
                buffer >>= 8
                count -= 8
            }
        }

        mutating func writeLiteral(_ symbol: Int) {
            write(Self.literalCodes[symbol], count: fixedLiteralLengths[symbol])
        }

        mutating func writeLength(_ length: Int, distance: Int) {
            let code = lengthBase.lastIndex { $0 <= length } ?? 0
            writeLiteral(firstLengthCode + code)
            write(length - lengthBase[code], count: lengthExtra[code])
            let distanceCode = distanceBase.lastIndex { $0 <= distance } ?? 0
            write(Self.distanceCodes[distanceCode], count: fixedDistanceLengths[distanceCode])
            write(distance - distanceBase[distanceCode], count: distanceExtra[distanceCode])
        }

        mutating func flush() {
            if count > 0 { write(0, count: 8 - count) }
        }
    }
}

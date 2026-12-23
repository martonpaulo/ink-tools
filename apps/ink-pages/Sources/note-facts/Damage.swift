/// Damaged copies of a note, the same ones on every system: a file cut short, or words of the blocks its
/// addresses name replaced by the values that break arithmetic where `Int` has 32 bits (#969).
enum Damage {
    private static let word = 4
    private static let words: [UInt32] = [.max, 0x8000_0000, 0x7FFF_FFFF, 0x7FFF_FFF0, 0x4000_0000, 0x1000_0000, 0]
    /// How far into a block a word is replaced: past the fixed fields of an element record.
    private static let reach = 1200
    /// The most words one copy has replaced.
    private static let mostReplaced = 3

    static func copy(of bytes: [UInt8], number: Int) -> [UInt8] {
        var random = Random(state: UInt64(number) &+ UInt64(bytes.count) << 16)
        guard bytes.count > word else { return bytes }
        if number % 8 == 0 { return Array(bytes.prefix(random.next(below: bytes.count))) }
        var copy = bytes
        let blocks = addresses(in: bytes)
        for _ in 0...random.next(below: mostReplaced) {
            let start = blocks.isEmpty ? 0 : blocks[random.next(below: blocks.count)]
            let offset = min(start + random.next(below: reach), bytes.count - word)
            let value = words[random.next(below: words.count)]
            for index in 0..<word { copy[offset + index] = UInt8(truncatingIfNeeded: value >> UInt32(8 * index)) }
        }
        return copy
    }

    /// Every number of a `<KEY:number>` field that is a place inside the file.
    private static func addresses(in bytes: [UInt8]) -> [Int] {
        var found: [Int] = []
        var digits: Int?
        for byte in bytes {
            switch byte {
            case UInt8(ascii: ":"): digits = 0
            case UInt8(ascii: "0")...UInt8(ascii: "9"):
                digits = digits.flatMap { $0 < bytes.count ? $0 * 10 + Int(byte - UInt8(ascii: "0")) : nil }
            case UInt8(ascii: ">"):
                if let address = digits, address > 0, address < bytes.count { found.append(address) }
                digits = nil
            default: digits = nil
            }
        }
        return found
    }

    /// SplitMix64, so that both builds make the same copies.
    private struct Random {
        /// The algorithm's three shifts.
        static let shifts: (UInt64, UInt64, UInt64) = (30, 27, 31)
        var state: UInt64

        mutating func next(below limit: Int) -> Int {
            state &+= 0x9E37_79B9_7F4A_7C15
            var mixed = state
            mixed = (mixed ^ mixed >> Self.shifts.0) &* 0xBF58_476D_1CE4_E5B9
            mixed = (mixed ^ mixed >> Self.shifts.1) &* 0x94D0_49BB_1331_11EB
            return Int((mixed ^ mixed >> Self.shifts.2) % UInt64(limit))
        }
    }
}

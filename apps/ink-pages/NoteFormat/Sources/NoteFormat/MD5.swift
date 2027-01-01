// MD5 (RFC 1321), for the one place the note format names it: a custom template's `PAGESTYLEMD5` and
// its `STYLE_` footer key hold the MD5 of the stored picture (#340, measured on
// `custom-template-tablet.note`). Not a security use; PortableFoundation has no digest of its own.
import PortableFoundation

enum MD5 {
    /// The shift of each of the 64 steps, four per round.
    private static let shifts: [UInt32] = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
    /// The 64 constants: the integer part of 2^32 · |sin(i + 1)| (RFC 1321, 3.4), written out so no
    /// system's sine can change them.
    private static let constants: [UInt32] = [
        0xd76a_a478, 0xe8c7_b756, 0x2420_70db, 0xc1bd_ceee,
        0xf57c_0faf, 0x4787_c62a, 0xa830_4613, 0xfd46_9501,
        0x6980_98d8, 0x8b44_f7af, 0xffff_5bb1, 0x895c_d7be,
        0x6b90_1122, 0xfd98_7193, 0xa679_438e, 0x49b4_0821,
        0xf61e_2562, 0xc040_b340, 0x265e_5a51, 0xe9b6_c7aa,
        0xd62f_105d, 0x0244_1453, 0xd8a1_e681, 0xe7d3_fbc8,
        0x21e1_cde6, 0xc337_07d6, 0xf4d5_0d87, 0x455a_14ed,
        0xa9e3_e905, 0xfcef_a3f8, 0x676f_02d9, 0x8d2a_4c8a,
        0xfffa_3942, 0x8771_f681, 0x6d9d_6122, 0xfde5_380c,
        0xa4be_ea44, 0x4bde_cfa9, 0xf6bb_4b60, 0xbebf_bc70,
        0x289b_7ec6, 0xeaa1_27fa, 0xd4ef_3085, 0x0488_1d05,
        0xd9d4_d039, 0xe6db_99e5, 0x1fa2_7cf8, 0xc4ac_5665,
        0xf429_2244, 0x432a_ff97, 0xab94_23a7, 0xfc93_a039,
        0x655b_59c3, 0x8f0c_cc92, 0xffef_f47d, 0x8584_5dd1,
        0x6fa8_7e4f, 0xfe2c_e6e0, 0xa301_4314, 0x4e08_11a1,
        0xf753_7e82, 0xbd3a_f235, 0x2ad7_d2bb, 0xeb86_d391,
    ]
    private static let blockBytes = 64
    private static let wordBytes = 4
    private static let shiftsPerRound = 4
    private static let bitsPerByte = 8
    /// Which word each round's step reads: step · multiplier + offset, modulo 16 (RFC 1321, 3.4).
    private static let wordOrder: [(multiplier: Int, offset: Int)] = [(1, 0), (5, 1), (3, 5), (7, 0)]

    /// The digest of `bytes` as 32 lowercase hexadecimal digits.
    static func hex(_ bytes: [UInt8]) -> String {
        digest(bytes).map { String(format: "%02x", $0) }.joined()
    }

    static func digest(_ bytes: [UInt8]) -> [UInt8] {
        var message = bytes
        let bitLength = UInt64(bytes.count) &* 8
        message.append(0x80)
        while message.count % blockBytes != blockBytes - 8 { message.append(0) }
        for shift in stride(from: 0, to: 64, by: 8) {
            message.append(UInt8(truncatingIfNeeded: bitLength >> UInt64(shift)))
        }
        var state: [UInt32] = [0x6745_2301, 0xefcd_ab89, 0x98ba_dcfe, 0x1032_5476]
        var words = [UInt32](repeating: 0, count: 16)
        for start in stride(from: 0, to: message.count, by: blockBytes) {
            for index in 0..<16 {
                let offset = start + index * wordBytes
                words[index] = (0..<wordBytes).reduce(0) {
                    $0 | UInt32(message[offset + $1]) << UInt32($1 * bitsPerByte)
                }
            }
            var (a, b, c, d) = (state[0], state[1], state[2], state[3])
            for step in 0..<64 {
                let round = step / 16
                let mixed: UInt32
                switch round {
                case 0: mixed = (b & c) | (~b & d)
                case 1: mixed = (d & b) | (~d & c)
                case 2: mixed = b ^ c ^ d
                default: mixed = c ^ (b | ~d)
                }
                let word = (wordOrder[round].multiplier * step + wordOrder[round].offset) % words.count
                let sum = a &+ mixed &+ constants[step] &+ words[word]
                let shift = shifts[round * shiftsPerRound + step % shiftsPerRound]
                (a, d, c) = (d, c, b)
                b = b &+ (sum << shift | sum >> (32 - shift))
            }
            state[0] &+= a
            state[1] &+= b
            state[2] &+= c
            state[3] &+= d
        }
        return state.flatMap { value in
            (0..<wordBytes).map { UInt8(truncatingIfNeeded: value >> UInt32($0 * bitsPerByte)) }
        }
    }
}

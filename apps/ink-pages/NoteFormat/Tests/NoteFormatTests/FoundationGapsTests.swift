import Foundation
import FoundationGaps
import Testing

/// What stands for Foundation in the WebAssembly build answers as Foundation does here (#969).
@Suite struct TextGapsTests {
    static let texts = [
        "", " ", "\t Ação rápida \u{A0}", "\nline\r\n", "Straße ΣΊΣΥΦΟΣ", "ﬁne ＡＢＣ　ｶﾞｷﾞ", "e\u{301}\u{323}",
        "\u{1112}\u{1161}\u{11AB}",
        "한글", "İstanbul ı", "👩‍👩‍👧 e\u{301}", "\u{85}x\u{2028}",
    ]
    /// The half-width Hangul letters, which `TextGaps.folded` leaves as they are.
    static let hangul: ClosedRange<UInt32> = 0xFFA0...0xFFDC
    /// Vowel signs of Indian and Indonesian scripts that Unicode counts as part of the letter before
    /// them only since a later version: Foundation on Linux and Swift's own tables disagree on them.
    #if canImport(CoreGraphics)
        static let unsettled: Set<UInt32> = []
    #else
        static let unsettled: Set<UInt32> = [
            0xCC0, 0xCC7, 0xCC8, 0xCCA, 0xCCB, 0x1734, 0x1B3B, 0x1B3D, 0x1B43, 0x1B44, 0x1BAA, 0x1BF2, 0x1BF3,
            0xA953, 0xA9C0,
        ]
    #endif

    static func scalars(_ text: String) -> [UInt32] { text.unicodeScalars.map(\.value) }

    @Test func aTextIsTrimmedAsFoundationTrimsIt() {
        for text in Self.texts {
            #expect(TextGaps.trimmed(text, TextGaps.isWhitespace) == text.trimmingCharacters(in: .whitespaces))
            #expect(TextGaps.trimmed(text, TextGaps.isNewline) == text.trimmingCharacters(in: .newlines))
        }
    }

    @Test func aTextIsComposedAsFoundationComposesIt() {
        for text in Self.texts {
            #expect(Self.scalars(TextGaps.decomposed(text)) == Self.scalars(text.decomposedStringWithCanonicalMapping))
            #expect(Self.scalars(TextGaps.composed(text)) == Self.scalars(text.precomposedStringWithCanonicalMapping))
        }
    }

    /// Every letter, sign and mark of the first plane, alone and inside a word.
    @Test func aLetterFoldsAsFoundationFoldsIt() {
        var unlike: [String] = []
        for value in UInt32(0)...0xFFFF where !Self.hangul.contains(value) && !Self.unsettled.contains(value) {
            guard let scalar = Unicode.Scalar(value), Self.isSettled(scalar) else { continue }
            for text in [String(scalar), "a\(scalar)b"] where Self.scalars(TextGaps.folded(text)) != Self.folded(text) {
                unlike.append(String(value, radix: 16))
            }
        }
        #expect(unlike.isEmpty, "\(unlike)")
    }

    static func folded(_ text: String) -> [UInt32] {
        scalars(text.folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: nil))
    }

    /// Assigned long enough ago for every system's tables to hold it.
    static func isSettled(_ scalar: Unicode.Scalar) -> Bool {
        guard let age = scalar.properties.age, scalar.properties.generalCategory != .privateUse else { return false }
        return age.major < 10
    }

    @Test func aWordIsFoundInAnyCase() throws {
        let text = "Straße, straße, ÇA ça"
        for word in ["straße", "ça", "ÇA", "a", "x"] {
            var found: [Range<String.Index>] = []
            var expected: [Range<String.Index>] = []
            var start = text.startIndex
            while let range = TextGaps.range(ofAnyCase: word, in: text, from: start) {
                found.append(range)
                start = range.upperBound
            }
            start = text.startIndex
            while let range = text.range(of: word, options: .caseInsensitive, range: start..<text.endIndex) {
                expected.append(range)
                start = range.upperBound
            }
            #expect(found == expected, "\(word)")
        }
        #expect(TextGaps.range(ofAnyCase: "", in: text, from: text.startIndex) == nil)
    }

    @Test func aNumberIsWrittenAsFoundationWritesIt() {
        #expect(TextGaps.formatted("%06d", [42]) == String(format: "%06d", 42))
        #expect(TextGaps.formatted("%.2f", [0.125]) == String(format: "%.2f", 0.125))
        #expect(TextGaps.formatted("%02X", [UInt8(10)]) == "0A")
    }
}

/// Points, sizes and boxes of the WebAssembly build beside Foundation's own.
@Suite struct GeometryTests {
    typealias Ours = FoundationGaps.CGRect
    typealias Theirs = Foundation.CGRect

    /// Boxes apart, touching, one inside another, of no area, turned inside out and `.null`.
    static let boxes: [(Ours, Theirs)] =
        [
            (0, 0, 10, 10), (10, 0, 5, 5), (2, 3, 4, 5), (20, 20, 3, 3), (4, 4, 0, 0), (4, 4, 0, 6),
            (0.4, -1.6, 3.3, 2.2),
            (10, 10, -6, -4), (10, 10, 0, 0),
        ].map { (x: Double, y: Double, width: Double, height: Double) in
            (Ours(x: x, y: y, width: width, height: height), Theirs(x: x, y: y, width: width, height: height))
        } + [(.null, .null), (.zero, .zero)]

    /// The box's numbers; nil for no box, whose numbers mean nothing.
    static func numbers(_ box: Ours) -> [CGFloat]? {
        box.isNull ? nil : [box.minX, box.minY, box.width, box.height]
    }

    static func numbers(_ box: Theirs) -> [CGFloat]? {
        box.isNull ? nil : [box.minX, box.minY, box.width, box.height]
    }

    @Test func aBoxAnswersAsFoundations() {
        for (ours, theirs) in Self.boxes {
            #expect(Self.numbers(ours) == Self.numbers(theirs))
            #expect(ours.isEmpty == theirs.isEmpty)
            #expect(Self.numbers(ours.integral) == Self.numbers(theirs.integral), "\(theirs)")
            for inset in [1, 2.5, -1] {
                #expect(
                    Self.numbers(ours.insetBy(dx: inset, dy: inset))
                        == Self.numbers(theirs.insetBy(dx: inset, dy: inset)),
                    "\(theirs) by \(inset)")
            }
            guard !theirs.isNull else { continue }
            #expect(
                [ours.maxX, ours.maxY, ours.midX, ours.midY] == [theirs.maxX, theirs.maxY, theirs.midX, theirs.midY])
        }
    }

    @Test func twoBoxesAnswerAsFoundations() {
        for (ours, theirs) in Self.boxes {
            for (other, theirOther) in Self.boxes {
                let pair = "\(theirs) and \(theirOther)"
                #expect(Self.numbers(ours.union(other)) == Self.numbers(theirs.union(theirOther)), "\(pair)")
                #expect(
                    Self.numbers(ours.intersection(other)) == Self.numbers(theirs.intersection(theirOther)), "\(pair)")
                #if canImport(CoreGraphics)
                    #expect(ours.intersects(other) == theirs.intersects(theirOther), "\(pair)")
                #endif
                #expect(ours.contains(other) == theirs.contains(theirOther), "\(pair)")
            }
        }
    }

    /// As on macOS. Foundation on Linux says that boxes that only touch meet, so it is no reference here.
    @Test func boxesThatOnlyTouchDoNotMeet() {
        let box = Ours(x: 0, y: 0, width: 10, height: 10)
        #expect(!box.intersects(Ours(x: 10, y: 0, width: 5, height: 5)))
        #expect(!box.intersects(Ours(x: 10, y: 10, width: 0, height: 0)))
        #expect(box.intersects(Ours(x: 9, y: 9, width: 5, height: 5)))
        #expect(box.intersects(Ours(x: 4, y: 4, width: 0, height: 0)))
    }

    @Test func aBoxHoldsThePointsFoundationsHolds() {
        for (ours, theirs) in Self.boxes {
            for x in stride(from: -2.0, through: 12, by: 0.5) {
                for y in stride(from: -2.0, through: 12, by: 0.5) {
                    #expect(
                        ours.contains(FoundationGaps.CGPoint(x: x, y: y))
                            == theirs.contains(Foundation.CGPoint(x: x, y: y)))
                }
            }
        }
    }

    /// Kept files and the requests to the tablet hold boxes as JSON.
    @Test func aBoxIsStoredAsFoundationsStoresIt() throws {
        let data = try JSONEncoder().encode(Ours(x: 1.5, y: 2, width: 3, height: 4))
        #expect(data == (try JSONEncoder().encode(Theirs(x: 1.5, y: 2, width: 3, height: 4))))
        #expect(try JSONDecoder().decode(Ours.self, from: data) == Ours(x: 1.5, y: 2, width: 3, height: 4))
    }
}

import Foundation
import Testing

@testable import NoteFormat

/// The portable drawing of typed text (#976): Roboto, the tablet's font, read from the core's own copy and laid
/// out by the rule measured on the fixtures (`docs/supernote.md`, the typed text facts of #976).
@Suite struct PortableTextTests {
    static func roboto() throws -> TrueTypeFont { try #require(TrueTypeFont.roboto) }

    /// The text boxes the tablet drew in the fixtures: note, text, size, and the most of the tablet's ink pixels
    /// the portable drawing may give otherwise, each pixel counted as ink at half its grey.
    static let tabletBoxes: [(note: String, text: String, size: Double, share: Double)] = [
        ("content", "Notebook editor fixture", 40, 0.25),
        ("elements-tablet", "First text box", 40, 0.25),
        ("elements-tablet", "Second text box", 40, 0.25),
        ("realtime-text-tablet", "casa", 84, 0.10),
    ]

    /// Each box the tablet drew is drawn again where the tablet drew it: its ink starts and ends within a pixel of
    /// the tablet's, and few of its pixels differ, mostly at the letters' edges, where the tablet's greys differ.
    @Test(arguments: tabletBoxes)
    func aTabletTextBoxIsDrawnAsTheTabletDrewIt(note: String, text: String, size: Double, share: Double) throws {
        let file = try NoteFile(data: try FixtureTests.fixture("\(note).note"))
        let box = try #require(
            try file.elements(page: 0).first { element in
                if case .textBox(let found, _) = element.content { return found == text }
                return false
            })
        let frame = PageRect(
            x: Int(box.bounds.minX.rounded()), y: Int(box.bounds.minY.rounded()),
            width: Int(box.bounds.width.rounded()), height: Int(box.bounds.height.rounded()))
        let page = try file.render(page: 0, template: false)
        let tablet: [Bool] = (0..<frame.width * frame.height).map { at in
            page.pixels[(frame.y + at / frame.width) * page.width + frame.x + at % frame.width] < 128
        }
        let coverage = try PortableText.coverage(
            text, width: frame.width, height: frame.height, fontSize: size, font: try Self.roboto())
        let drawn = coverage.map { $0 >= 128 }
        let differing = zip(drawn, tablet).filter { $0 != $1 }.count
        let ink = tablet.filter { $0 }.count
        #expect(ink > 0)
        #expect(Double(differing) <= share * Double(ink), "\(text): \(differing) of \(ink) ink pixels differ")
        let (tabletBox, drawnBox) = (Self.inkBox(tablet, width: frame.width), Self.inkBox(drawn, width: frame.width))
        #expect(
            zip(tabletBox, drawnBox).allSatisfy { abs($0 - $1) <= 1 }, "\(text): tablet \(tabletBox), drawn \(drawnBox)"
        )
    }

    /// The left, top, right and bottom of the pixels that are ink.
    static func inkBox(_ ink: [Bool], width: Int) -> [Int] {
        let at = ink.indices.filter { ink[$0] }
        let columns = at.map { $0 % width }
        let rows = at.map { $0 / width }
        return [columns.min() ?? -1, rows.min() ?? -1, columns.max() ?? -1, rows.max() ?? -1]
    }

    static func string(_ scalars: [Unicode.Scalar]) -> String { String(String.UnicodeScalarView(scalars)) }

    /// The breaks the tablet made, measured on the Manta (`docs/supernote.md`, the typed text facts of #976): a box four letters
    /// of 0.55 font size and one font size wide broke «mesa» as «mes» and «a» and kept «hola» and «luna» on
    /// one line (#590); «notes» at 40 px in a box of 110 px broke as «not» and «es» (#820).
    @Test func linesBreakWhereTheTabletBrokeThem() throws {
        let font = try Self.roboto()
        let size = 40.0
        let narrow = Int((4 * 0.55 + 1) * size)
        func lines(_ text: String, _ width: Int) -> [String] {
            PortableText.lines(text, width: width, fontSize: size, font: font).map(Self.string)
        }
        #expect(lines("mesa", narrow) == ["mes", "a"])
        #expect(lines("hola", narrow) == ["hola"])
        #expect(lines("luna", narrow) == ["luna"])
        #expect(lines("notes", 110) == ["not", "es"])
    }

    /// A line breaks after the last space that fits, never inside a word that fits on the next line, and at
    /// each new line; the space it breaks at starts no line.
    @Test func linesBreakAtSpacesAndNewLines() throws {
        let font = try Self.roboto()
        func lines(_ text: String, _ width: Int) -> [String] {
            PortableText.lines(text, width: width, fontSize: 40, font: font).map(Self.string)
        }
        #expect(lines("Ink pages", 1000) == ["Ink pages"])
        #expect(lines("Ink pages", 200) == ["Ink", "pages"])
        #expect(lines("Ink\npages", 1000) == ["Ink", "pages"])
        #expect(lines("Ink\n\npages", 1000) == ["Ink", "", "pages"])
        // The count Convert to Text makes a box as tall as (#342).
        #expect(PageDrawing.lineCount(of: "Ink pages", width: 200, fontSize: 40) == 2)
        #expect(PageDrawing.lineCount(of: "Ink pages", width: 0, fontSize: 40) == nil)
        // A box as wide as the widest word, with its insets, keeps that word on one line.
        let unbroken = try #require(PageDrawing.unbrokenWidth(of: "Ink notebooks", fontSize: 40))
        #expect(lines("Ink notebooks", unbroken).last == "notebooks")
        #expect(lines("notebooks", unbroken - 2).count == 2)
    }

    /// A second line is drawn one line height under the first, inside the box when it is tall enough.
    @Test func aWrappedLineIsDrawnUnderTheFirst() throws {
        let font = try Self.roboto()
        let height = 160
        let coverage = try PortableText.coverage("Ink pages", width: 200, height: height, fontSize: 40, font: font)
        let rows = (0..<height).filter { row in (0..<200).contains { coverage[row * 200 + $0] >= 128 } }
        let line = Int(PortableText.lineHeight(fontSize: 40, font: font))
        #expect(line == 47)
        #expect(rows.contains { $0 < 45 } && rows.contains { $0 > 45 + line / 2 })
    }

    /// A box the tablet wrapped on two lines (`wrapped-text-tablet.note`, 330 px wide at 40 px, #976): each line's
    /// ink starts and ends in the rows the tablet drew it in, to 1 px, so the second line sits the tablet's line
    /// distance, 47 px, below the first. The columns are left out: without kerning, each line here is 2 px off.
    @Test func aWrappedTabletBoxKeepsTheTabletsLines() throws {
        let file = try NoteFile(data: try FixtureTests.fixture("wrapped-text-tablet.note"))
        let text = "Wrapped text box at forty"
        let box = try #require(
            try file.elements(page: 0).first { element in
                if case .textBox(let found, _) = element.content { return found == text }
                return false
            })
        let (left, top) = (Int(box.bounds.minX.rounded()), Int(box.bounds.minY.rounded()))
        let (width, height) = (Int(box.bounds.width.rounded()), Int(box.bounds.height.rounded()))
        let page = try file.render(page: 0, template: false)
        // The tablet draws a wrapped line below its frame (#590), so the rows read reach a line further down.
        let rows = height + 60
        let tablet = (0..<rows).map { row in
            (0..<width).contains { page.pixels[(top + row) * page.width + left + $0] < 128 }
        }
        let font = try Self.roboto()
        let coverage = try PortableText.coverage(text, width: width, height: rows, fontSize: 40, font: font)
        let drawn = (0..<rows).map { row in (0..<width).contains { coverage[row * width + $0] >= 128 } }
        let (tabletLines, drawnLines) = (Self.runs(tablet), Self.runs(drawn))
        #expect(tabletLines.count == 2, "tablet lines \(tabletLines)")
        #expect(
            tabletLines.count == drawnLines.count
                && zip(tabletLines, drawnLines).allSatisfy { abs($0.0 - $1.0) <= 1 && abs($0.1 - $1.1) <= 1 },
            "tablet \(tabletLines), drawn \(drawnLines)")
    }

    /// The first and last row of each run of rows that hold ink.
    static func runs(_ rows: [Bool]) -> [(Int, Int)] {
        var found: [(Int, Int)] = []
        for (row, ink) in rows.enumerated() where ink {
            if let last = found.last, last.1 == row - 1 {
                found[found.count - 1].1 = row
            } else {
                found.append((row, row))
            }
        }
        return found
    }

    /// A character the font lacks is drawn as the font's box for it, never as nothing, and is named.
    @Test func aMissingCharacterShowsTheFontsBox() throws {
        let font = try Self.roboto()
        #expect(PageDrawing.missingCharacters(in: "Ink 漢 pages 漢 🙂") == ["漢", "🙂"])
        #expect(PageDrawing.missingCharacters(in: "Ação rápida\nÜber") == [])
        let coverage = try PortableText.coverage("漢", width: 120, height: 60, fontSize: 40, font: font)
        #expect(coverage.filter { $0 >= 128 }.count > 100)
        #expect(try !font.contours(TrueTypeFont.missingGlyph).isEmpty)
    }

    /// The core's copy is the pinned font, and a damaged copy is refused by name, never read past its end.
    @Test func aDamagedFontIsRefused() throws {
        let bytes = try #require(Data(base64Encoded: FontData.roboto))
        #expect(bytes.count == FontData.length)
        let font = try Self.roboto()
        #expect(font.unitsPerEm == 2048)
        for length in [0, 11, 100, 1000, bytes.count / 2] {
            #expect(throws: NoteFormatError.self) { try TrueTypeFont(bytes: [UInt8](bytes.prefix(length))) }
        }
        // A copy with bytes changed all through it either is refused or reads each glyph without a crash.
        for step in [97, 1009, 4099] {
            var damaged = [UInt8](bytes)
            for at in stride(from: 12 + step % 7, to: damaged.count, by: step) { damaged[at] ^= 0x5a }
            guard let broken = try? TrueTypeFont(bytes: damaged) else { continue }
            for glyph in 0..<broken.glyphCount { _ = try? broken.contours(glyph) }
        }
    }

    /// The text of a box larger than the page, or of no size, is refused.
    @Test func aBoxOfNoSizeIsRefused() throws {
        let font = try Self.roboto()
        #expect(throws: NoteFormatError.self) {
            try PortableText.coverage("Ink", width: 0, height: 10, fontSize: 40, font: font)
        }
        #expect(throws: NoteFormatError.self) {
            try PortableText.coverage("Ink", width: 10, height: 10, fontSize: 0, font: font)
        }
    }
}

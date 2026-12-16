import Foundation
import InkPagesKit
import Testing

/// Cut, Copy and Paste of elements (#327): the pasteboard type, the placement at the pointer or in
/// the same place, copies gathered before a paste, and the insert the helper reads.
@Suite struct ElementClipboardTests {
    static let source = ElementClipping.Source(note: "/storage/emulated/0/Note/Tests/a.note", page: 1)
    static let stroke = ClipElement.stroke(
        points: [CGPoint(x: 100, y: 200), CGPoint(x: 300, y: 260)], penColor: .black, thickness: 400)
    static let text = ClipElement.textBox(
        text: "First text box", frame: EditRect(left: 250, top: 400, right: 400, bottom: 500), fontSize: 40)
    static let picture = ClipElement.picture(
        png: Data([0x89, 0x50, 0x4E, 0x47]), frame: EditRect(left: 500, top: 100, right: 600, bottom: 180))

    static let shapes: [ClipElement] = [
        .geometry(.line(from: CGPoint(x: 11, y: 12), to: CGPoint(x: 13, y: 14)), penColor: .black, penWidth: 300),
        .geometry(
            .polygon([CGPoint(x: 21, y: 22), CGPoint(x: 90, y: 22), CGPoint(x: 50, y: 80)]), penColor: .grey,
            penWidth: 301),
        .geometry(
            .ellipse(center: CGPoint(x: 300, y: 200), horizontal: 180, vertical: 110), penColor: .black, penWidth: 302),
    ]

    static let all = [stroke, text, picture]

    static func clipping(_ elements: [ClipElement] = ElementClipboardTests.all) throws -> ElementClipping {
        try #require(ElementClipping(elements, from: source))
    }

    @Test func theTypeIsOurOwnAndCarriesEveryKindThrough() throws {
        #expect(ElementClipping.pasteboardType == "com.martonpaulo.inktools.inkpages.elements")
        let clipping = try Self.clipping()
        let read = try ElementClipping(data: try clipping.data())
        #expect(read == clipping)
        #expect(read.sources == [Self.source])
        #expect(read.frame == EditRect(left: 100, top: 100, right: 600, bottom: 500))
    }

    @Test func dataThatIsNoClippingIsRefused() {
        #expect(throws: (any Error).self) { try ElementClipping(data: Data("{}".utf8)) }
        #expect(throws: (any Error).self) { try ElementClipping(data: Data(#"{"elements":[],"sources":[]}"#.utf8)) }
        #expect(ElementClipping([], from: Self.source) == nil)
    }

    /// Another app can write our pasteboard type too, so a number no page holds is refused before a
    /// paste adds to it: it stopped the app (#895).
    @Test(arguments: [
        ("[100,200]", "[1e300,200]"), ("[100,200]", "[100,-2000000]"), ("[[100,200],[300,260]]", "[]"),
        (#""thickness":400"#, #""thickness":\#(Int.max)"#), (#""thickness":400"#, #""thickness":-1"#),
        (#""fontSize":40"#, #""fontSize":0"#), (#""fontSize":40"#, #""fontSize":\#(Int.max)"#),
        (#""left":250"#, #""left":\#(Int.min)"#), (#""bottom":500"#, #""bottom":\#(Int.max)"#),
        (#""right":400"#, #""right":200"#), (#""bottom":180"#, #""bottom":99"#),
    ])
    func aClippingWithANumberNoPageHoldsIsRefused(stored: String, damaged: String) throws {
        let json = try #require(String(bytes: try Self.clipping().data(), encoding: .utf8))
        #expect(json.contains(stored), "\(json)")
        let changed = json.replacingOccurrences(of: stored, with: damaged)
        #expect(throws: DecodingError.self) { try ElementClipping(data: Data(changed.utf8)) }
    }

    /// A shape travels as a shape, moves with its selection, and its damaged numbers are refused (#884).
    @Test func aShapeTravelsAndMovesAsAShape() throws {
        let clipping = try Self.clipping(Self.shapes)
        #expect(try ElementClipping(data: try clipping.data()) == clipping)
        #expect(clipping.frame == EditRect(left: 11, top: 12, right: 480, bottom: 310))
        let placed = try #require(clipping.placed(at: CGPoint(x: 1000, y: 1000), width: 1920, height: 2560))
        // The frame, 469 by 298, moves to 766, 851: every shape by 755, 839.
        #expect(
            placed == [
                .geometry(
                    .line(from: CGPoint(x: 766, y: 851), to: CGPoint(x: 768, y: 853)), penColor: .black, penWidth: 300),
                .geometry(
                    .polygon([CGPoint(x: 776, y: 861), CGPoint(x: 845, y: 861), CGPoint(x: 805, y: 919)]),
                    penColor: .grey, penWidth: 301),
                .geometry(
                    .ellipse(center: CGPoint(x: 1055, y: 1039), horizontal: 180, vertical: 110), penColor: .black,
                    penWidth: 302),
            ])
    }

    @Test(arguments: [
        ("[11,12]", "[1e300,12]"), ("[11,12]", "[13,14]"), ("[21,22],", ""), ("[300,200]", "[-1e300,200]"),
        (#""horizontal":180"#, #""horizontal":0"#), (#""vertical":110"#, #""vertical":\#(Int.max)"#),
        (#""penWidth":300"#, #""penWidth":-1"#),
    ])
    func aShapeWithANumberNoPageHoldsIsRefused(stored: String, damaged: String) throws {
        let json = try #require(String(bytes: try Self.clipping(Self.shapes).data(), encoding: .utf8))
        #expect(json.contains(stored), "\(json)")
        let changed = json.replacingOccurrences(of: stored, with: damaged)
        #expect(throws: DecodingError.self) { try ElementClipping(data: Data(changed.utf8)) }
    }

    @Test func aColourThatIsNoPenToneIsRefused() throws {
        let json = try #require(String(bytes: try Self.clipping([Self.stroke]).data(), encoding: .utf8))
        let red = json.replacingOccurrences(of: #""penColor":0"#, with: #""penColor":255"#)
        #expect(red != json)
        #expect(throws: (any Error).self) { try ElementClipping(data: Data(red.utf8)) }
    }

    @Test func aPasteInTheSamePlaceKeepsEveryBox() throws {
        let clipping = try Self.clipping()
        let placed = try #require(clipping.placed(at: nil, width: 1920, height: 2560))
        #expect(placed == clipping.elements)
    }

    @Test func aPasteAtThePointerCentresTheSelectionThere() throws {
        let placed = try #require(try Self.clipping().placed(at: CGPoint(x: 1000, y: 1000), width: 1920, height: 2560))
        // The frame, 500 by 400, moves from 100, 100 to 750, 800: every element by 650, 700.
        #expect(
            placed.map(\.box) == [
                EditRect(left: 750, top: 900, right: 950, bottom: 960),
                EditRect(left: 900, top: 1100, right: 1050, bottom: 1200),
                EditRect(left: 1150, top: 800, right: 1250, bottom: 880),
            ])
    }

    @Test(arguments: [(CGPoint(x: 0, y: 0), 0, 0), (CGPoint(x: 1920, y: 2560), 1420, 2160)])
    func aPasteStaysOnThePage(pointer: CGPoint, left: Int, top: Int) throws {
        let placed = try #require(try Self.clipping().placed(at: pointer, width: 1920, height: 2560))
        let frame = placed.dropFirst().reduce(placed[0].box) { $0.union($1.box) }
        #expect(frame == EditRect(left: left, top: top, right: left + 500, bottom: top + 400))
    }

    @Test func aSelectionLargerThanThePagePastesNothing() throws {
        #expect(try Self.clipping().placed(at: nil, width: 400, height: 2560) == nil)
    }

    @Test func copiesGatheredBeforeAPasteLandTogether() throws {
        let other = ElementClipping.Source(note: "/storage/emulated/0/Note/Tests/b.note", page: 0)
        let first = try Self.clipping([Self.stroke])
        let second = try #require(ElementClipping([Self.picture], from: other))
        let gathered = first.gathering(second)
        #expect(gathered.elements == [Self.stroke, Self.picture])
        #expect(gathered.sources == [Self.source, other])
        // Pasted at the pointer, both move by the same offset, as one selection: the frame, 500 by
        // 160 at 100, 100, moves to 750, 920.
        let placed = try #require(gathered.placed(at: CGPoint(x: 1000, y: 1000), width: 1920, height: 2560))
        #expect(
            placed.map(\.box) == [
                EditRect(left: 750, top: 1020, right: 950, bottom: 1080),
                EditRect(left: 1150, top: 920, right: 1250, bottom: 1000),
            ])
    }

    @Test func aPasteIsOneInsertTheHelperReads() throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: "clipboard-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: folder) }
        let change = try ElementClipping.change(inserting: try Self.clipping().elements, picturesIn: folder)
        let operation = TabletOperation(note: Self.source.note, baseHash: "h", page: 1, change: change)
        #expect(operation.route == .tablet && operation.editedPages == [1])
        #expect(operation.bounds == EditRect(left: 100, top: 100, right: 600, bottom: 500))
        let json =
            try JSONSerialization.jsonObject(with: JSONEncoder().encode(operation.helperOperations)) as? [[String: Any]]
        #expect(json?.count == 1 && json?[0]["op"] as? String == "insertElements")
        let elements = try #require(json?[0]["elements"] as? [[String: Any]])
        #expect(elements.map { $0["kind"] as? String } == ["stroke", "text", "picture"])
        #expect(elements[0]["points"] as? [[Int]] == [[100, 200], [300, 260]])
        #expect(elements[0]["penColor"] as? Int == 0 && elements[0]["thickness"] as? Int == 400)
        #expect(elements[1]["fontSize"] as? Int == 40)
        // The picture is a PNG file the change wrote, for inkctl to copy to the tablet.
        let file = try #require(elements[2]["file"] as? String)
        #expect(file.hasSuffix(".png"))
        #expect(try Data(contentsOf: URL(filePath: file)) == Data([0x89, 0x50, 0x4E, 0x47]))
    }

    @Test func thePenTonesAreTheMantasFour() {
        #expect(PenTone.allCases.map(\.rawValue) == [0x00, 0x9D, 0xC9, 0xFE])
    }
}

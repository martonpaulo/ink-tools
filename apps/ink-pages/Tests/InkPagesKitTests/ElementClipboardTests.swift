import Foundation
import InkPagesKit
import Testing

/// Cut, Copy and Paste of elements (#327): the pasteboard type and copies gathered before a paste. Where a paste
/// lands is `InsertPlace.clipping`'s rule, tested in `InsertPlaceTests` (#1047).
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

    /// A shape travels as a shape and its damaged numbers are refused (#884).
    @Test func aShapeTravelsAsAShape() throws {
        let clipping = try Self.clipping(Self.shapes)
        #expect(try ElementClipping(data: try clipping.data()) == clipping)
        #expect(clipping.frame == EditRect(left: 11, top: 12, right: 480, bottom: 310))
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

    @Test func copiesGatheredBeforeAPasteLandTogether() throws {
        let other = ElementClipping.Source(note: "/storage/emulated/0/Note/Tests/b.note", page: 0)
        let first = try Self.clipping([Self.stroke])
        let second = try #require(ElementClipping([Self.picture], from: other))
        let gathered = first.gathering(second)
        #expect(gathered.elements == [Self.stroke, Self.picture])
        #expect(gathered.sources == [Self.source, other])
    }

    @Test func thePenTonesAreTheMantasFour() {
        #expect(PenTone.allCases.map(\.rawValue) == [0x00, 0x9D, 0xC9, 0xFE])
    }
}

import Foundation
import InkPagesKit
import Testing

/// The size of one request to the tablet's helper, asked before an edit is drawn (#884).
@Suite struct RequestSizeTests {
    static func fits(_ elements: [HelperElement]) -> Bool {
        TabletOperation(
            note: "/storage/emulated/0/Note/Tests/a.note", baseHash: "", page: 0, change: .insertElements(elements)
        ).fitsOneRequest
    }

    /// A stroke of `count` points, each on a pixel of its own and 14 bytes as inkctl writes it.
    static func stroke(_ count: Int) -> HelperElement {
        .stroke(
            points: (0..<count).map { CGPoint(x: 1000 + $0 % 2, y: 1000 + $0 % 900) }, penColor: .black, thickness: 400)
    }

    @Test func aRequestIsCountedAsInkctlWritesIt() {
        #expect(Self.fits([Self.stroke(4000)]))
        // 4600 points are 64400 bytes with inkctl's spaces, and past the limit with what is around
        // them; without the spaces they would be 55200, and seem to fit.
        #expect(!Self.fits([Self.stroke(2300), Self.stroke(2300)]))
    }

    /// A character outside ASCII takes 6 bytes in inkctl's JSON, 2 or 3 in the Mac's.
    @Test func aTextOutsideASCIICountsAsItIsWritten() {
        let rect = EditRect(left: 0, top: 0, right: 100, bottom: 100)
        func boxes(_ character: Character) -> [HelperElement] {
            Array(repeating: .text(String(repeating: character, count: 500), rect: rect, fontSize: 40), count: 25)
        }
        #expect(Self.fits(boxes("e")))
        #expect(!Self.fits(boxes("é")))
    }

    @Test func anEditTheMacWritesAlwaysFits() {
        let move = TabletOperation(note: "a.note", baseHash: "", page: 0, change: .movePage(from: 0, to: 1))
        #expect(move.fitsOneRequest)
    }

    /// An outline has many points in one pixel: each pixel is sent once, and a dot keeps two points.
    @Test func aStrokeSendsEachPixelOnce() throws {
        func points(_ path: [CGPoint]) throws -> [[Int]]? {
            let json = try JSONEncoder().encode(HelperElement.stroke(points: path, penColor: .black, thickness: 400))
            return (try JSONSerialization.jsonObject(with: json) as? [String: Any])?["points"] as? [[Int]]
        }
        let dense = [10, 10.2, 10.4, 10.6, 10.8, 10.2].map { CGPoint(x: $0, y: 5) }
        #expect(try points(dense) == [[10, 5], [11, 5], [10, 5]])
        #expect(try points([CGPoint(x: 7, y: 7), CGPoint(x: 7.1, y: 7)]) == [[7, 7], [7, 7]])
        let ring = ShapeReadingTests.outline(
            center: CGPoint(x: 900, y: 900), horizontal: 300, vertical: 100, degrees: 30)
        #expect(Self.fits([.stroke(points: ring, penColor: .black, thickness: 400)]))
    }
}

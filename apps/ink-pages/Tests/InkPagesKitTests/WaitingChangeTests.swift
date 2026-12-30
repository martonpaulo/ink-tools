import Foundation
import InkPagesKit
import Testing

/// What a waiting edit's request asks, read from the helper's own request as the write path encodes it: a
/// deletion or a move and nothing more, or nothing that can be written whole (#878).
@Suite struct WaitingChangeTests {
    static let box = EditRect(left: 300, top: 400, right: 700, bottom: 480)
    static let ink = EditRect(left: 10, top: 20, right: 110, bottom: 220)

    static func change(_ operations: [HelperOperation], on elements: [EditRect]) throws -> ElementEffect? {
        let ops = try #require(String(bytes: try JSONEncoder().encode(operations), encoding: .utf8))
        return try change(json: "{\"path\":\"/Note/Sample.note\",\"ops\":\(ops)}", on: elements)
    }

    static func change(json: String, on elements: [EditRect]) throws -> ElementEffect? {
        let waiting = try JSONDecoder().decode(WaitingChange.self, from: Data(json.utf8))
        return waiting.effect(on: EditTarget(page: "A", elements: elements))
    }

    @Test func aDeleteRemovesAndAMoveShifts() throws {
        let delete = try Self.change([.deleteElements(page: 0, nums: [3, 4])], on: [Self.box, Self.ink])
        #expect(delete == .removed)
        let moved = EditRect(left: 310, top: 380, right: 710, bottom: 460)
        #expect(
            try Self.change([.modifyElements(page: 0, num: 3, rect: moved)], on: [Self.box])
                == .mapped(PageMatrix(a: 1, b: 0, c: 0, d: 1, tx: 10, ty: -20)))
    }

    @Test func anyOtherRequestHasNoWholeEffect() throws {
        let larger = EditRect(left: 300, top: 400, right: 800, bottom: 480)
        let moved = EditRect(left: 310, top: 400, right: 710, bottom: 480)
        let delete = HelperOperation.deleteElements(page: 0, nums: [3])
        let others: [[HelperOperation]] = [
            [],
            [delete, delete],
            [.deleteElements(page: 0, nums: [3, 4])],
            [.modifyElements(page: 0, num: 3, rect: larger)],
            [.modifyElements(page: 0, num: 3, rect: Self.box)],
            [.modifyElements(page: 0, num: 3, rect: moved, file: "/picture.png")],
            [.modifyElements(page: 0, num: 3, rect: moved, text: TextChange(text: "new", fontSize: 40))],
            [.transformElements(page: 0, nums: [3], matrix: [1, 0, 0, 1, 10, 0])],
            [.insertKeyword(page: 0, text: "word")],
        ]
        for operations in others { #expect(try Self.change(operations, on: [Self.box]) == nil, "\(operations)") }
        #expect(try Self.change([delete], on: []) == nil)
        // A field this does not know is never left out of what is written.
        let unknown = "{\"ops\":[{\"op\":\"deleteElements\",\"page\":0,\"nums\":[3],\"layer\":1}]}"
        #expect(try Self.change(json: unknown, on: [Self.box]) == nil)
    }

    /// An insert of pictures, strokes and text boxes, as the browser sends a picture (#264) and a paste (#327), in one
    /// request or in several of at most 64 elements each, is the only insert written whole.
    @Test func anInsertOfPicturesStrokesAndTextBoxesGivesThem() throws {
        let rect = "{\"left\":10,\"top\":20,\"right\":110,\"bottom\":95}"
        let picture = "{\"kind\":\"picture\",\"rect\":\(rect),\"png\":\"iVBORw0KGgo=\"}"
        let stroke = "{\"kind\":\"stroke\",\"points\":[[1,2],[3,4]],\"penColor\":0,\"thickness\":300}"
        func inserted(_ requests: [String], on target: [EditRect] = []) throws -> [InsertedElement]? {
            let ops = requests.map { "{\"op\":\"insertElements\",\"page\":0,\"elements\":\($0)}" }
            let json = "{\"path\":\"/Note/Sample.note\",\"ops\":[\(ops.joined(separator: ","))]}"
            let waiting = try JSONDecoder().decode(WaitingChange.self, from: Data(json.utf8))
            #expect(waiting.effect(on: EditTarget(page: "A", elements: target.isEmpty ? [Self.box] : target)) == nil)
            return waiting.inserted(on: EditTarget(page: "A", elements: target))
        }
        func inserted(_ elements: String, on target: [EditRect] = []) throws -> [InsertedElement]? {
            try inserted([elements], on: target)
        }
        let one = try #require(try inserted("[\(picture)]"))
        let box = EditRect(left: 10, top: 20, right: 110, bottom: 95)
        #expect(one == [InsertedElement(picture: box, png: "iVBORw0KGgo=")])
        #expect(try inserted("[\(picture),\(picture)]")?.count == 2)
        let ink = InsertedElement.stroke(points: [[1, 2], [3, 4]], penColor: 0, thickness: 300)
        #expect(try inserted("[\(stroke),\(picture)]") == [ink, InsertedElement(picture: box, png: "iVBORw0KGgo=")])
        #expect(try inserted(["[\(stroke)]", "[\(stroke),\(stroke)]"]) == [ink, ink, ink])
        #expect(ink.box == EditRect(left: 1, top: 2, right: 3, bottom: 4))
        #expect(ink.moved(10, -1) == .stroke(points: [[11, 1], [13, 3]], penColor: 0, thickness: 300))
        let text = "{\"kind\":\"text\",\"text\":\"a\",\"rect\":\(rect),\"fontSize\":40}"
        let typed = InsertedElement.text(rect: box, text: "a", fontSize: 40)
        #expect(try inserted("[\(stroke),\(text)]") == [ink, typed])
        #expect(typed.box == box)
        #expect(
            typed.moved(1, 2)
                == .text(rect: EditRect(left: 11, top: 22, right: 111, bottom: 97), text: "a", fontSize: 40))
        let encoded = try JSONEncoder().encode(typed)
        #expect(try JSONDecoder().decode(InsertedElement.self, from: encoded) == typed)
        // A text box with a style or a size that is not whole, a picture named by a file, a point that is not two
        // numbers, or a field this does not know is not written whole, nor is an insert beside any other operation.
        let others = [
            "[{\"kind\":\"text\",\"text\":\"a\",\"rect\":\(rect),\"fontSize\":40,\"style\":{\"bold\":true}}]",
            "[{\"kind\":\"text\",\"text\":\"a\",\"rect\":\(rect),\"fontSize\":40.5}]",
            "[{\"kind\":\"picture\",\"rect\":\(rect),\"file\":\"/picture.png\"}]",
            "[{\"kind\":\"picture\",\"rect\":\(rect),\"png\":\"iVBORw0KGgo=\",\"layer\":1}]",
            "[\(stroke),{\"kind\":\"stroke\",\"points\":[[1,2,3]],\"penColor\":0,\"thickness\":300}]",
            "[{\"kind\":\"stroke\",\"points\":[[1,2]],\"penColor\":0,\"thickness\":300,\"shape\":1}]",
            "[]",
        ]
        for elements in others { #expect(try inserted(elements) == nil, "\(elements)") }
        #expect(try inserted(["[\(picture)]", "[]"]) == nil)
        // An insert names no element of its page.
        #expect(try inserted("[\(picture)]", on: [Self.box]) == nil)
    }
}

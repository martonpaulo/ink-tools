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

    /// An insert of pictures alone, as the browser sends it with each PNG (#264), is the only insert written whole.
    @Test func anInsertOfPicturesAloneGivesItsPictures() throws {
        let rect = "{\"left\":10,\"top\":20,\"right\":110,\"bottom\":95}"
        let picture = "{\"kind\":\"picture\",\"rect\":\(rect),\"png\":\"iVBORw0KGgo=\"}"
        func inserted(_ elements: String, on target: [EditRect] = []) throws -> [InsertedElement]? {
            let op = "{\"op\":\"insertElements\",\"page\":0,\"elements\":\(elements)}"
            let json = "{\"path\":\"/Note/Sample.note\",\"ops\":[\(op)]}"
            let waiting = try JSONDecoder().decode(WaitingChange.self, from: Data(json.utf8))
            #expect(waiting.effect(on: EditTarget(page: "A", elements: target.isEmpty ? [Self.box] : target)) == nil)
            return waiting.inserted(on: EditTarget(page: "A", elements: target))
        }
        let one = try #require(try inserted("[\(picture)]"))
        let box = EditRect(left: 10, top: 20, right: 110, bottom: 95)
        #expect(one == [InsertedElement(picture: box, png: "iVBORw0KGgo=")])
        #expect(try inserted("[\(picture),\(picture)]")?.count == 2)
        // A stroke, a text box, a picture named by a file, or a field this does not know is not written whole.
        let others = [
            "[\(picture),{\"kind\":\"stroke\",\"points\":[[1,2],[3,4]],\"penColor\":0,\"thickness\":300}]",
            "[{\"kind\":\"text\",\"text\":\"a\",\"rect\":\(rect),\"fontSize\":40}]",
            "[{\"kind\":\"picture\",\"rect\":\(rect),\"file\":\"/picture.png\"}]",
            "[{\"kind\":\"picture\",\"rect\":\(rect),\"png\":\"iVBORw0KGgo=\",\"layer\":1}]",
            "[]",
        ]
        for elements in others { #expect(try inserted(elements) == nil, "\(elements)") }
        // An insert names no element of its page.
        #expect(try inserted("[\(picture)]", on: [Self.box]) == nil)
    }
}

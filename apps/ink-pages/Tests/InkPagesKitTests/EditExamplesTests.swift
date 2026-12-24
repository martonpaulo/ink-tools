import Foundation
import InkPagesKit
import Testing

/// The core runs every example of registry/edit-requests.json, which Device Link, inkctl and the
/// extension run too (#894): it refuses those over one of its limits, with the limit in the sentence,
/// and takes every other one. note-facts runs the same examples as WebAssembly.
@Suite struct EditExamplesTests {
    struct Limit: Decodable { let most: Int }
    struct Side: Decodable { let checks: [String] }
    struct Example: Decodable {
        let name: String
        let refusedFor: String?
        let request: HelperJSON
    }
    struct Contract: Decodable {
        let limits: [String: Limit]
        let sides: [String: Side]
        let examples: [Example]
    }

    static let file = (0..<5).reduce(URL(filePath: #filePath)) { url, _ in url.deletingLastPathComponent() }
        .appending(path: "registry/edit-requests.json")

    static func contract() throws -> Contract {
        try JSONDecoder().decode(Contract.self, from: Data(contentsOf: file))
    }

    @Test func theCoreChecksTheLimitsTheFileNamesAtItsValues() throws {
        let contract = try Self.contract()
        let checks = try #require(contract.sides["ink-pages"]).checks
        #expect(EditLimit.allCases.map(\.rawValue).sorted() == checks.sorted())
        for limit in EditLimit.allCases {
            #expect(limit.most == contract.limits[limit.rawValue]?.most)
        }
    }

    @Test func everyExampleHasTheFilesVerdict() throws {
        let contract = try Self.contract()
        for example in contract.examples {
            let refusal = try RequestSize.refusal(of: example.request)
            #expect(refusal?.limit.rawValue == example.refusedFor, "\(example.name)")
            if let refusal {
                #expect(refusal.sentence.contains(String(refusal.limit.most)), "\(example.name): \(refusal.sentence)")
            }
        }
    }

    /// The core's own edit is refused before it is sent, with the limit: before #894 a text box of 501
    /// characters reached the tablet, which refused it there.
    @Test func anEditOverALimitIsRefusedBeforeItIsSent() throws {
        let rect = EditRect(left: 0, top: 0, right: 100, bottom: 100)
        func edit(_ count: Int) -> TabletOperation {
            TabletOperation(
                note: "/storage/emulated/0/Note/Tests/a.note", baseHash: "", page: 0,
                change: .insertText(String(repeating: "a", count: count), rect: rect, fontSize: 40))
        }
        #expect(try edit(EditLimit.text.most).limitRefusal() == nil)
        let refusal = try #require(try edit(EditLimit.text.most + 1).limitRefusal())
        #expect(refusal.limit == .text)
        #expect(refusal.sentence.contains("\(EditLimit.text.most)"))
        #expect(!edit(EditLimit.text.most + 1).fitsOneRequest)
    }
}

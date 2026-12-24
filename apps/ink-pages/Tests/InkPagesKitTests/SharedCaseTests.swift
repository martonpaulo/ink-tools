import Foundation
import InkPagesKit
import Testing

/// The rules written in both Swift and JavaScript, held to one table of cases (#999). The extension's
/// `shared-cases.test.mjs` reads the same file.
struct SharedCaseTests {
    struct SearchCase: Decodable, CustomTestStringConvertible {
        let name: String
        let lines: [String]
        let query: String
        let matches: Int
        var testDescription: String { name }
    }

    struct SearchTable: Decodable {
        let cases: [SearchCase]
    }

    static let search: [SearchCase] = {
        let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("SharedCases/search.json")
        guard let data = try? Data(contentsOf: file),
            let table = try? JSONDecoder().decode(SearchTable.self, from: data)
        else { return [] }
        return table.cases
    }()

    @Test func testTheTableOfSearchCasesIsRead() {
        #expect(Self.search.count >= 10)
    }

    /// One word to a box, one line to a band of its own, a page of the case's lines.
    @Test(arguments: search) func testSearchCase(_ one: SearchCase) {
        var words: [IndexedWord] = []
        for (row, line) in one.lines.enumerated() {
            for (column, text) in line.split(separator: " ").enumerated() {
                words.append(
                    IndexedWord(
                        page: 0, text: String(text),
                        box: CGRect(x: CGFloat(column) * 100, y: CGFloat(row) * 100, width: 90, height: 40),
                        source: .tablet))
            }
        }
        var found = NoteSearch()
        found.find(one.query, in: words)
        #expect(found.matches.count == one.matches)
    }
}

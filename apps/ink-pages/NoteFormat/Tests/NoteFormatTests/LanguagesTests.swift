import Foundation
import Testing

@testable import NoteFormat

/// The Swift reader over the one case table every language-registry reader runs (#500),
/// `registry/languages/cases.json` at the repository's root.
@Suite struct LanguagesTests {
    struct Cases: Decodable {
        struct Fold: Decodable {
            let language: String
            let text: String
            let grid: String?
        }
        struct Accent: Decodable {
            let text: String
            let plain: String
        }
        struct Code: Decodable {
            let language: String
            let tag: String
            let tablet: String
            let wikipedia: String
            let apertium: String
            let label: String
        }
        struct Pair: Decodable {
            let from: String
            let to: String
            let id: String
        }
        let fold: [Fold]
        let accents: [Accent]
        let codes: [Code]
        let pairs: [Pair]
    }

    /// The repository's root: six folders above this file.
    static let root = (0..<6).reduce(URL(filePath: #filePath)) { url, _ in url.deletingLastPathComponent() }

    static func cases() throws -> Cases {
        let table = root.appending(path: "registry/languages/cases.json")
        return try JSONDecoder().decode(Cases.self, from: Data(contentsOf: table))
    }

    @Test func theCaseTableIsRead() throws {
        let cases = try Self.cases()
        #expect(!cases.fold.isEmpty && !cases.accents.isEmpty && !cases.codes.isEmpty)
    }

    @Test func foldsEachWordToItsGridLetters() throws {
        for row in try Self.cases().fold {
            #expect(try Languages.foldToGrid(row.text, language: row.language) == row.grid, "\(row.text)")
        }
    }

    @Test func dropsAccentsKeepingTheCase() throws {
        for row in try Self.cases().accents {
            #expect(Languages.withoutAccents(row.text) == row.plain, "\(row.text)")
        }
        // A mark typed apart folds like the composed letter; a character with no entry stays.
        #expect(Languages.withoutAccents("na\u{0303}o") == "nao")
        #expect(Languages.withoutAccents("æ Æ") == "ae AE")
        #expect(Languages.withoutAccents("7-a 猫") == "7-a 猫")
    }

    @Test func givesEachOutsideFormOfACode() throws {
        for row in try Self.cases().codes {
            #expect(try Languages.languageTag(row.language) == row.tag)
            #expect(try Languages.tabletLocale(row.language) == row.tablet)
            #expect(Languages.wikipediaCode(row.language) == row.wikipedia)
            #expect(try Languages.apertiumCode(row.language) == row.apertium)
            #expect(Languages.languageLabel(row.language) == row.label)
        }
        for row in try Self.cases().pairs {
            #expect(try Languages.pairId(row.from, row.to) == row.id)
        }
        #expect(throws: Languages.Unknown(language: "qq")) { try Languages.languageTag("qq") }
    }
}

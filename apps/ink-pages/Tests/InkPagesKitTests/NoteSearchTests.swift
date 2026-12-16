import CoreGraphics
import InkPagesKit
import Testing

/// Find in Note over a fixture index (#322), and the reading order of Copy as Text (#323).
struct NoteSearchTests {
    static func word(_ text: String, page: Int, x: CGFloat, y: CGFloat, width: CGFloat = 100) -> IndexedWord {
        IndexedWord(page: page, text: text, box: CGRect(x: x, y: y, width: width, height: 40), source: .tablet)
    }

    /// Two pages of two lines each, stored out of order; the second line's words sit a little
    /// lower or higher, as handwriting does.
    static let index = [
        word("Café", page: 1, x: 100, y: 300),
        word("depois", page: 1, x: 250, y: 312),
        word("Primeira", page: 0, x: 100, y: 100),
        word("linha", page: 0, x: 250, y: 95),
        word("cafe", page: 0, x: 400, y: 104),
        word("segunda", page: 0, x: 100, y: 200),
        word("CAFÉ", page: 0, x: 260, y: 190),
        word("pequeno", page: 0, x: 400, y: 205),
    ]

    @Test func testTheWordsOfAPageReadInLinesTopToBottomLeftToRight() {
        #expect(
            ReadingOrder.sorted(Self.index).map(\.text) == [
                "Primeira", "linha", "cafe", "segunda", "CAFÉ", "pequeno", "Café", "depois",
            ])
        #expect(ReadingOrder.text(Self.index) == "Primeira linha cafe\nsegunda CAFÉ pequeno\n\nCafé depois")
    }

    @Test func testMatchesComeInPageAndReadingOrderWithCaseAndAccentsFolded() {
        var search = NoteSearch()
        search.find("café", in: Self.index)
        #expect(search.matches.map(\.page) == [0, 0, 1])
        #expect(search.matches.map(\.box.minX) == [400, 260, 100])
        #expect(search.current == 0)
    }

    @Test func testAQueryOfSeveralWordsMatchesTheRunAndBoxesItWhole() {
        var search = NoteSearch()
        search.find("Cafe  peq", in: Self.index)
        #expect(search.matches == [FindMatch(page: 0, box: CGRect(x: 260, y: 190, width: 240, height: 55))])
        search.find("linha segunda", in: Self.index)
        #expect(search.matches.isEmpty)
    }

    @Test func testNextAndPreviousWrap() {
        var search = NoteSearch()
        search.find("cafe", in: Self.index)
        search.previous()
        #expect(search.current == 2)
        search.next()
        #expect(search.current == 0)
        search.next()
        search.next()
        search.next()
        #expect(search.current == 0)
    }

    @Test func testNoMatchAndAnEmptyQueryHaveNoCurrent() {
        var search = NoteSearch()
        search.find("chá", in: Self.index)
        #expect(search.matches.isEmpty && search.current == nil)
        search.next()
        #expect(search.current == nil)
        search.find("   ", in: Self.index)
        #expect(search.matches.isEmpty && search.current == nil)
    }

    /// A keyword lassoed on page 1 around «Café depois», one typed on page 0, a Heading over the
    /// first line of page 0, and a star on page 1 (#359).
    static let places = FindPlaces(
        keywords: [
            FindPlaces.Keyword(page: 1, text: "Café depois", box: CGRect(x: 90, y: 290, width: 270, height: 70)),
            FindPlaces.Keyword(page: 0, text: "cafezinho", box: nil),
        ],
        headings: [FindPlaces.Heading(page: 0, box: CGRect(x: 80, y: 80, width: 440, height: 80))],
        starredPages: [1])

    @Test func testTheKeywordsScopeFindsTheKeywordsOwnTextAndMarksTheirInk() {
        var search = NoteSearch()
        search.find("CAFE", in: Self.index, scope: .keywords, places: Self.places)
        #expect(search.matches.map(\.page) == [1, 0])
        #expect(search.matches[0].box == CGRect(x: 90, y: 290, width: 270, height: 70))
        #expect(search.matches[1].box.isNull, "a typed keyword has no ink to mark")
        search.find("depois", in: Self.index, scope: .keywords, places: Self.places)
        #expect(search.matches.map(\.page) == [1])
        search.find("linha", in: Self.index, scope: .keywords, places: Self.places)
        #expect(search.matches.isEmpty && search.current == nil, "handwriting outside a keyword")
        search.find(" ", in: Self.index, scope: .keywords, places: Self.places)
        #expect(search.matches.isEmpty)
    }

    @Test func testTheHeadingsScopeKeepsOnlyTheWordsInsideAHeading() {
        var search = NoteSearch()
        search.find("café", in: Self.index, scope: .headings, places: Self.places)
        #expect(search.matches.map(\.box.minX) == [400])
        #expect(search.matches.allSatisfy { $0.page == 0 })
        search.find("segunda", in: Self.index, scope: .headings, places: Self.places)
        #expect(search.matches.isEmpty)
    }

    @Test func testTheStarredPagesScopeKeepsOnlyTheMatchesOfAStarredPage() {
        var search = NoteSearch()
        search.find("café", in: Self.index, scope: .stars, places: Self.places)
        #expect(search.matches == [FindMatch(page: 1, box: CGRect(x: 100, y: 300, width: 100, height: 40))])
        #expect(search.current == 0)
        #expect(Self.places.holds(.stars) && !FindPlaces(keywords: Self.places.keywords).holds(.stars))
        search.find("café", in: Self.index, scope: .allText, places: Self.places)
        #expect(search.matches.count == 3, "All Text finds as before")
        // An empty query finds nothing in any scope, so ending a find never moves the view.
        for scope in FindScope.allCases {
            search.find("", in: Self.index, scope: scope, places: Self.places)
            #expect(search.matches.isEmpty && search.currentMatch == nil, "\(scope)")
        }
    }
}

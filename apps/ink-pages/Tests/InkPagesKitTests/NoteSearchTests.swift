import Foundation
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

    /// Ten pages with «tea» once each, 100 pixels further down on each page.
    static let teas = (0..<10).map { word("tea", page: $0, x: 100, y: CGFloat(100 + 100 * $0)) }

    /// The same find on a newer copy of the note stays where it is (#900).
    @Test func testTheSameFindAgainStaysOnResultFive() {
        var search = NoteSearch()
        search.find("tea", in: Self.teas)
        for _ in 0..<4 { search.next() }
        #expect(search.current == 4)
        search.find("tea", in: Self.teas)
        #expect(search.current == 4)
        // An edit of page 1 adds a match before it: the place stays, its number does not.
        let edited = [Self.word("tea", page: 0, x: 500, y: 900)] + Self.teas
        search.find("tea", in: edited)
        #expect(search.current == 5 && search.currentMatch == FindMatch(page: 4, box: Self.teas[4].box))
        // The note is read again whole, so for a moment there are no words.
        search.find("tea", in: [])
        #expect(search.current == nil)
        search.find("tea", in: edited)
        #expect(search.currentMatch?.page == 4)
    }

    @Test func testTheSameFindAgainGoesToTheNearestWhenItsResultIsGone() {
        var search = NoteSearch()
        let page = [
            Self.word("tea", page: 4, x: 100, y: 100), Self.word("tea", page: 4, x: 100, y: 500),
            Self.word("tea", page: 4, x: 100, y: 1500),
        ]
        search.find("tea", in: Self.teas.filter { $0.page != 4 } + page)
        for _ in 0..<5 { search.next() }
        #expect(search.currentMatch == FindMatch(page: 4, box: page[1].box))
        // The same page first, by how near the words are.
        search.find("tea", in: Self.teas.filter { $0.page != 4 } + [page[0], page[2]])
        #expect(search.currentMatch == FindMatch(page: 4, box: page[0].box))
        // Then the page after, as reading goes on, and the page before when it is nearer.
        search.find("tea", in: Self.teas.filter { $0.page != 4 })
        #expect(search.currentMatch?.page == 5)
        let before = [Self.word("tea", page: 3, x: 100, y: 100), Self.word("tea", page: 3, x: 100, y: 900)]
        search.find("tea", in: before + Self.teas.filter { $0.page > 8 })
        #expect(search.currentMatch == FindMatch(page: 3, box: before[1].box), "its last match")
    }

    /// A page opened from the Contact Sheet makes its own first result current, and that result is
    /// the one the next reading keeps (#900).
    @Test func testAPageShowsItsFirstResultUnlessTheCurrentOneIsOnIt() {
        // The last page holds two results, the tenth and the eleventh.
        let words = Self.teas + [Self.word("tea", page: 9, x: 100, y: 2000)]
        var search = NoteSearch()
        #expect(!search.show(page: 0) && search.current == nil)
        search.find("tea", in: words)
        #expect(search.show(page: 9) && search.current == 9)
        search.find("tea", in: [])
        search.find("tea", in: words)
        #expect(search.current == 9)
        search.next()
        #expect(search.show(page: 9) && search.current == 10)
        #expect(!search.show(page: 99) && search.current == 10)
    }

    @Test func testAnotherQueryOrScopeStartsAtTheFirstResult() {
        var search = NoteSearch()
        search.find("cafe", in: Self.index)
        search.next()
        search.find("caf", in: Self.index)
        #expect(search.current == 0)
        search.next()
        search.find("caf", in: Self.index, scope: .headings, places: Self.places)
        #expect(search.current == 0)
        // The same typed keyword, which has no box, stays current too.
        search.find("cafe", in: [], scope: .keywords, places: Self.places)
        search.next()
        #expect(search.currentMatch?.box.isNull == true)
        search.find("cafe", in: [], scope: .keywords, places: Self.places)
        #expect(search.currentMatch?.box.isNull == true)
    }

    /// A changed page waits for its reading with its words gone, and a page that failed keeps what
    /// was read and still waits (#900).
    @Test func testTheIndexKnowsThePagesItHasNotRead() {
        var index = NoteIndex(languages: [], words: Self.index, pages: [0, 1], fastPages: [1])
        #expect(index.unread(of: 3) == [2])
        index = index.forgetting([1])
        #expect(index.unread(of: 3) == [1, 2] && index.fastPages.isEmpty)
        #expect(index.words == Self.index.filter { $0.page == 0 })
        index.add(page: 1, words: [Self.word("late", page: 1, x: 0, y: 0)], complete: false, fast: false)
        #expect(index.unread(of: 3) == [1, 2] && index.words.contains { $0.text == "late" })
        index.add(page: 2, words: [], complete: true, fast: true)
        #expect(index.unread(of: 3) == [1] && index.fastPages == [2])
    }
}

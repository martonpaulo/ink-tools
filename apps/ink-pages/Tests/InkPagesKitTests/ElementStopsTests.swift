import Foundation
import InkPagesKit
import NoteFormat
import Testing

/// What Tab goes to on a page (#916): one stop for each written line, picture and text box, in reading order.
@Suite struct ElementStopsTests {
    static func stroke(_ id: Int, _ x: CGFloat, _ y: CGFloat, width: CGFloat = 20, height: CGFloat = 30) -> Selectable {
        Selectable(id: id, bounds: CGRect(x: x, y: y, width: width, height: height), points: [], isArea: false)
    }

    static func word(_ text: String, _ x: CGFloat, _ y: CGFloat, width: CGFloat = 100) -> IndexedWord {
        IndexedWord(page: 0, text: text, box: CGRect(x: x, y: y, width: width, height: 40), source: .tablet)
    }

    @Test func aWrittenLineIsOneStopWithItsWordsAndEveryStroke() {
        let stops = ElementStops.of(
            [Self.stroke(3, 230, 105), Self.stroke(1, 110, 105), Self.stroke(2, 150, 102), Self.stroke(4, 110, 205)],
            words: [Self.word("line", 220, 100), Self.word("first", 100, 100), Self.word("second", 100, 200)])
        #expect(stops.map(\.ids) == [[1, 2, 3], [4]])
        #expect(stops.map(\.words) == ["first line", "second"])
        #expect(stops.allSatisfy { $0.kind == .handwriting })
        #expect(stops[0].box == CGRect(x: 110, y: 102, width: 140, height: 33))
    }

    @Test func inkWithNoWordIsGroupedByItsLineAndHasNoWords() {
        let stops = ElementStops.of(
            [Self.stroke(1, 500, 300), Self.stroke(2, 100, 305), Self.stroke(3, 100, 600)], words: [])
        #expect(stops.map(\.ids) == [[1, 2], [3]])
        #expect(stops.map(\.words) == [nil, nil])
    }

    @Test func aPictureAndATextBoxAreStopsOfTheirOwnInReadingOrder() {
        let picture = Selectable(
            id: 7, bounds: CGRect(x: 100, y: 400, width: 300, height: 300), points: [], isArea: true, isPicture: true)
        let box = Selectable(id: 8, bounds: CGRect(x: 600, y: 420, width: 200, height: 260), points: [], isArea: true)
        let stops = ElementStops.of(
            [picture, box, Self.stroke(1, 110, 105), Self.stroke(2, 110, 900)], words: [Self.word("top", 100, 100)])
        #expect(stops.map(\.kind) == [.handwriting, .picture, .textBox, .handwriting])
        #expect(stops.map(\.ids) == [[1], [7], [8], [2]])
    }

    @Test func everyElementOfAPageIsInOneStop() {
        let elements = (1...60).map { Self.stroke($0, CGFloat($0 * 37 % 900), CGFloat($0 * 53 % 1200)) }
        let stops = ElementStops.of(
            elements, words: [Self.word("some", 0, 0, width: 400), Self.word("words", 300, 500)])
        #expect(stops.flatMap(\.ids).sorted() == Array(1...60))
    }

    @Test func anEmptyPageHasNoStop() {
        #expect(ElementStops.of([], words: []).isEmpty)
    }
}

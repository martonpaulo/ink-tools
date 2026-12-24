import Foundation
import InkPagesKit
import Testing

/// What an edit is aimed at, by identifiers that do not shift (#892): a page by its `PAGEID`, an element by
/// its box. Pages added, removed and moved between the edit and the send never move the edit to another page.
@Suite struct EditTargetTests {
    static let ink = EditRect(left: 10, top: 20, right: 110, bottom: 220)
    static let text = EditRect(left: 300, top: 400, right: 700, bottom: 480)
    static let other = EditRect(left: 5, top: 5, right: 6, bottom: 6)

    /// The note the edit was made on: three pages, the middle one with a stroke and a text box.
    static let made = NoteOutline(pages: [
        .init(id: "A", boxes: [1: other]),
        .init(id: "B", boxes: [1: ink, 2: text]),
        .init(id: "C", boxes: [:]),
    ])

    static let onB = EditTarget(page: "B", elements: [text, ink])

    @Test func aTargetNamesThePageByItsIdAndEachElementByItsBox() throws {
        #expect(Self.made.target(page: 1, elements: [2, 1]) == Self.onB)
        #expect(Self.made.target(page: 2, elements: []) == EditTarget(page: "C", elements: []))
        #expect(Self.made.aim(Self.onB) == .aimed(page: 1, elements: [2, 1]))
    }

    @Test func pagesAddedRemovedAndMovedMeanwhileLeaveTheEditOnItsOwnPage() throws {
        let page = NoteOutline.Page(id: "B", boxes: [1: Self.ink, 2: Self.text])
        let added = NoteOutline(pages: [
            .init(id: "N1", boxes: [1: Self.ink]), .init(id: "N2", boxes: [:]), Self.made.pages[0], page,
            Self.made.pages[2],
        ])
        #expect(added.aim(Self.onB) == .aimed(page: 3, elements: [2, 1]))
        let removed = NoteOutline(pages: [page, Self.made.pages[2]])
        #expect(removed.aim(Self.onB) == .aimed(page: 0, elements: [2, 1]))
        let moved = NoteOutline(pages: [Self.made.pages[2], Self.made.pages[0], page])
        #expect(moved.aim(Self.onB) == .aimed(page: 2, elements: [2, 1]))
        // The tablet keeps an element's number, but a new number for the same box is still the element.
        let renumbered = NoteOutline(pages: [Self.made.pages[0], .init(id: "B", boxes: [7: Self.ink, 9: Self.text])])
        #expect(renumbered.aim(Self.onB) == .aimed(page: 1, elements: [9, 7]))
    }

    @Test func aPageThatIsGoneIsMissingAndNoOtherPageTakesTheEdit() throws {
        // Page B is gone; page A now has the same boxes, and is still not the edit's page.
        let gone = NoteOutline(pages: [.init(id: "A", boxes: [1: Self.ink, 2: Self.text]), Self.made.pages[2]])
        #expect(gone.aim(Self.onB) == .missing(.page))
        #expect(NoteOutline(pages: []).aim(Self.onB) == .missing(.page))
    }

    @Test func anElementThatIsGoneChangedOrTwiceIsMissing() throws {
        let deleted = NoteOutline(pages: [.init(id: "B", boxes: [1: Self.ink])])
        #expect(deleted.aim(Self.onB) == .missing(.element))
        let movedOnTheTablet = EditRect(left: 11, top: 20, right: 111, bottom: 220)
        let changed = NoteOutline(pages: [.init(id: "B", boxes: [1: movedOnTheTablet, 2: Self.text])])
        #expect(changed.aim(Self.onB) == .missing(.element))
        let twice = NoteOutline(pages: [.init(id: "B", boxes: [1: Self.ink, 2: Self.text, 3: Self.ink])])
        #expect(twice.aim(Self.onB) == .missing(.element))
    }

    @Test func nothingWithoutAnIdOrOutsideThePageIsATarget() throws {
        let unnamed = NoteOutline(pages: [.init(id: nil, boxes: [1: Self.ink])])
        #expect(unnamed.target(page: 0, elements: [1]) == nil)
        #expect(Self.made.target(page: 1, elements: [3]) == nil, "no element 3 on the page")
        #expect(Self.made.target(page: 4, elements: []) == nil)
        let twice = NoteOutline(pages: [.init(id: "B", boxes: [1: Self.ink, 2: Self.ink])])
        #expect(twice.target(page: 0, elements: [1]) == nil, "a box found twice names no one element")
    }

    @Test func thePlaceAfterTheLastPageStaysAtTheEnd() throws {
        let end = try #require(Self.made.target(page: 3, elements: []))
        #expect(end == EditTarget(page: nil, elements: []))
        #expect(NoteOutline(pages: [Self.made.pages[1]]).aim(end) == .aimed(page: 1, elements: []))
        #expect(Self.made.target(page: 3, elements: [1]) == nil, "no element after the last page")
    }

    @Test func theEndIsWrittenAsANullPageAndReadBack() throws {
        let end = EditTarget(page: nil, elements: [])
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(end)) as? [String: Any]
        #expect(json?.keys.sorted() == ["elements", "page"])
        #expect(json?["page"] is NSNull)
        #expect(try JSONDecoder().decode(EditTarget.self, from: JSONEncoder().encode(end)) == end)
        #expect(try JSONDecoder().decode(EditTarget.self, from: JSONEncoder().encode(Self.onB)) == Self.onB)
    }
}

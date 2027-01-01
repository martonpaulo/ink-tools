import InkPagesKit
import Testing

/// Which pages the page list selects (#920): one click one page, Shift a range from the anchor, the platform's key one
/// page more or less.
@Suite struct PageListSelectionTests {
    @Test func aClickSelectsThatPageAloneAndAnchorsThere() {
        var selection = PageListSelection(pageCount: 5, pages: [0, 1, 2], anchor: 0)
        selection.pick(.only, page: 3)
        #expect(selection.pages == [3])
        #expect(selection.anchor == 3)
        #expect(!selection.isMany)
    }

    @Test func shiftSelectsFromTheAnchorInEitherDirectionAndKeepsTheAnchor() {
        var selection = PageListSelection(pageCount: 6)
        selection.pick(.only, page: 2)
        selection.pick(.range, page: 4)
        #expect(selection.pages == [2, 3, 4])
        selection.pick(.range, page: 0)
        #expect(selection.pages == [0, 1, 2])
        #expect(selection.anchor == 2)
        #expect(selection.isMany)
    }

    @Test func shiftWithNoAnchorSelectsThePageAndAnchorsThere() {
        var selection = PageListSelection(pageCount: 3)
        selection.pick(.range, page: 1)
        #expect(selection.pages == [1])
        #expect(selection.anchor == 1)
    }

    @Test func thePlatformKeyAddsAndTakesOnePage() {
        var selection = PageListSelection(pageCount: 5)
        selection.pick(.only, page: 1)
        selection.pick(.toggle, page: 3)
        #expect(selection.pages == [1, 3])
        selection.pick(.toggle, page: 1)
        #expect(selection.pages == [3])
        #expect(selection.anchor == 1)
        selection.pick(.range, page: 2)
        #expect(selection.pages == [1, 2])
    }

    @Test func selectAllTakesEveryPageAndKeepsTheAnchor() {
        var selection = PageListSelection(pageCount: 4, pages: [2], anchor: 2)
        selection.pick(.all, page: nil)
        #expect(selection.pages == [0, 1, 2, 3])
        #expect(selection.anchor == 2)
    }

    @Test func aPageOutsideTheNoteIsNeverSelected() {
        var selection = PageListSelection(pageCount: 3, pages: [1, 7, -1, 1], anchor: 9)
        #expect(selection.pages == [1])
        #expect(selection.anchor == nil)
        selection.pick(.only, page: 3)
        selection.pick(.toggle, page: nil)
        #expect(selection.pages == [1])
        var none = PageListSelection(pageCount: 0)
        none.pick(.all, page: nil)
        #expect(none.pages.isEmpty)
    }
}

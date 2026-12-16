import Foundation
import InkPagesKit
import Testing

/// A text box typed in place (#509): a click puts the box's top-left at the point, a drag sets its
/// width, a box near an edge stays inside the page, and whitespace alone is empty.
@Suite struct TextDraftTests {
    static let page = CGSize(width: 1920, height: 2560)

    @Test func aClickPutsTheBoxTopLeftAtThePoint() {
        let draft = TextDraft.at(CGPoint(x: 300, y: 400), page: 1, pageSize: Self.page, fontSize: 40)
        #expect(draft.page == 1 && draft.origin == CGPoint(x: 300, y: 400) && draft.text.isEmpty)
        #expect(draft.width == (Self.page.width * TextBoxPlacement.widthShare).rounded())
        let box = draft.box(pageSize: Self.page, lines: 2)
        #expect(box.left == 300 && box.top == 400)
        #expect(box.bottom - box.top == Int((2 * 40 * TextBoxPlacement.lineShare).rounded()))
    }

    @Test func aDragSetsTheWidthFromItsLeftEdge() {
        let draft = TextDraft.at(
            CGPoint(x: 900, y: 500), page: 0, pageSize: Self.page, dragTo: CGPoint(x: 300, y: 520), fontSize: 40)
        #expect(draft.origin == CGPoint(x: 300, y: 500) && draft.width == 600)
        // A drag narrower than the narrowest box keeps the narrowest.
        let narrow = TextDraft.at(
            CGPoint(x: 300, y: 500), page: 0, pageSize: Self.page, dragTo: CGPoint(x: 320, y: 500), fontSize: 40)
        #expect(narrow.width == (Self.page.width * TextDraft.narrowestShare).rounded())
    }

    @Test func aBoxNearAnEdgeStaysInsideThePage() {
        let draft = TextDraft.at(CGPoint(x: 1900, y: 2550), page: 0, pageSize: Self.page, fontSize: 40)
        let box = draft.box(pageSize: Self.page, lines: 3)
        #expect(box.left >= 0 && box.right <= Int(Self.page.width))
        #expect(box.top >= 0 && box.bottom <= Int(Self.page.height))
        let corner = TextDraft.at(CGPoint(x: -20, y: -30), page: 0, pageSize: Self.page, fontSize: 40)
        #expect(corner.origin == .zero)
    }

    @Test func whitespaceAloneIsEmpty() {
        var draft = TextDraft.at(.zero, page: 0, pageSize: Self.page, fontSize: 40)
        draft.text = " \n\t "
        #expect(draft.isEmpty)
        draft.text = " a"
        #expect(!draft.isEmpty)
    }

    @Test func anOpenedBoxIsChangedOnlyByItsTextOrSize() {
        let element = MovedElement(record: 3, box: EditRect(left: 100, top: 200, right: 700, bottom: 260))
        var draft = TextDraft.editing(element, page: 0, text: "Plan", fontSize: 40)
        #expect(draft.origin == CGPoint(x: 100, y: 200) && draft.width == 600 && !draft.isChanged)
        draft.fontSize = 44
        #expect(draft.isChanged)
        draft.fontSize = 40
        draft.text = "Plans"
        #expect(draft.isChanged)
    }

    /// The draft's page is removed (#895): what was typed becomes a new box inside the nearest page.
    @Test func aDraftIsRescuedFromAPageThatIsGone() throws {
        let element = MovedElement(record: 3, box: EditRect(left: 1200, top: 2400, right: 1800, bottom: 2460))
        var draft = TextDraft.editing(element, page: 4, text: "Plan", fontSize: 40)
        // Nothing was typed, and the box left with its page.
        #expect(draft.rescued(to: 1, pageSize: Self.page) == nil)
        draft.text = "Plans"
        let small = CGSize(width: 1404, height: 1872)
        let rescued = try #require(draft.rescued(to: 1, pageSize: small))
        #expect(rescued.page == 1 && rescued.text == "Plans" && rescued.editing == nil && rescued.isChanged)
        let box = rescued.box(pageSize: small, lines: 1)
        #expect(box.left >= 0 && box.right <= 1404 && box.top >= 0 && box.bottom <= 1872)
        // A page that only moved takes the box it edits with it.
        #expect(draft.following(to: 2).editing == element && draft.following(to: 2).page == 2)
    }
}

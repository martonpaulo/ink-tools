import Foundation
import InkPagesKit
import Testing

/// Align, Distribute and snapping (#336): the exact place each command gives, and what a snap moves.
@Suite struct ElementArrangeTests {
    /// Three boxes of different sizes; their frame runs from 100 to 700 across and from 200 to 905 down.
    static let boxes = [
        EditRect(left: 100, top: 200, right: 300, bottom: 260),
        EditRect(left: 400, top: 500, right: 451, bottom: 905),
        EditRect(left: 600, top: 300, right: 700, bottom: 400),
    ]

    static func placed(_ shifts: [ElementShift]?) -> [EditRect] {
        zip(boxes, shifts ?? []).map { $1.moved($0) }
    }

    @Test func alignLeftPutsEverySideOnTheFramesLeft() {
        #expect(Self.placed(ElementArrange.align(Self.boxes, .left)).map(\.left) == [100, 100, 100])
        #expect(Self.placed(ElementArrange.align(Self.boxes, .left)).map(\.top) == Self.boxes.map(\.top))
    }

    @Test func alignRightPutsEverySideOnTheFramesRight() {
        #expect(Self.placed(ElementArrange.align(Self.boxes, .right)).map(\.right) == [700, 700, 700])
    }

    /// The frame's middle is 400; the box 51 wide has its middle between two pixels and goes to the left one.
    @Test func alignCenterPutsEveryMiddleOnTheFramesMiddle() {
        #expect(
            Self.placed(ElementArrange.align(Self.boxes, .center)).map(\.left) == [300, 374, 350])
    }

    @Test func alignTopAndBottomUseTheFramesTopAndBottom() {
        #expect(Self.placed(ElementArrange.align(Self.boxes, .top)).map(\.top) == [200, 200, 200])
        #expect(Self.placed(ElementArrange.align(Self.boxes, .bottom)).map(\.bottom) == [905, 905, 905])
        #expect(Self.placed(ElementArrange.align(Self.boxes, .bottom)).map(\.left) == Self.boxes.map(\.left))
    }

    /// The frame's middle down is 552 and a half: each middle goes to the pixel above it.
    @Test func alignMiddlePutsEveryMiddleOnTheFramesMiddle() {
        #expect(Self.placed(ElementArrange.align(Self.boxes, .middle)).map(\.top) == [522, 350, 502])
    }

    @Test func oneElementHasNothingToAlignWith() {
        for alignment in ElementAlignment.allCases {
            #expect(ElementArrange.align([Self.boxes[0]], alignment) == nil)
        }
    }

    /// Across: widths 200, 51 and 100 in 600 pixels leave 249 free, 124 and 125 between them. The first and the
    /// last stay; the middle box goes to 300 + 124.
    @Test func distributeHorizontallyLeavesEqualSpaces() {
        let placed = Self.placed(ElementArrange.distribute(Self.boxes, .horizontally))
        #expect(placed.map(\.left) == [100, 424, 600])
        #expect(placed.map(\.top) == Self.boxes.map(\.top))
        #expect(placed[1].left - placed[0].right == 124 && placed[2].left - placed[1].right == 125)
    }

    /// Down, the boxes are taken by their tops: 200, 300, 500. Heights 60, 100 and 405 in 705 leave 140, 70 each.
    @Test func distributeVerticallyOrdersByTheTop() {
        let placed = Self.placed(ElementArrange.distribute(Self.boxes, .vertically))
        #expect(placed.map(\.top) == [200, 500, 330])
        #expect(placed.map(\.left) == Self.boxes.map(\.left))
    }

    @Test func twoElementsCannotBeDistributed() {
        #expect(ElementArrange.distribute(Array(Self.boxes.prefix(2)), .horizontally) == nil)
        #expect(ElementArrange.distribute(Array(Self.boxes.prefix(2)), .vertically) == nil)
    }

    @Test func boxesThatOverlapKeepTheSameOverlap() {
        let boxes = [
            EditRect(left: 0, top: 0, right: 100, bottom: 10), EditRect(left: 10, top: 0, right: 110, bottom: 10),
            EditRect(left: 100, top: 0, right: 200, bottom: 10),
        ]
        let placed = zip(boxes, ElementArrange.distribute(boxes, .horizontally) ?? []).map { $1.moved($0) }
        #expect(placed.map(\.left) == [0, 50, 100])
    }

    @Test func aShiftIsTwoNumbersInTheExtensionsForm() throws {
        let data = try JSONEncoder().encode([ElementShift(dx: 3, dy: -4)])
        #expect(String(bytes: data, encoding: .utf8) == "[[3,-4]]")
        #expect(try JSONDecoder().decode([ElementShift].self, from: data) == [ElementShift(dx: 3, dy: -4)])
        #expect(throws: DecodingError.self) { try JSONDecoder().decode(ElementShift.self, from: Data("[1,2,3]".utf8)) }
    }

    // MARK: Snapping

    static let frame = EditRect(left: 100, top: 100, right: 200, bottom: 150)
    static let other = EditRect(left: 500, top: 800, right: 640, bottom: 900)

    /// Moved by 296, the frame's left side comes 4 pixels short of the other box's left: it snaps there.
    @Test func aSideWithinReachSnapsToAnotherElementsSide() {
        let snapped = ElementSnap.snap(
            frame: Self.frame, dx: 396, dy: 20, others: [Self.other], width: 1404, height: 1872, reach: 6)
        #expect(snapped.dx == 400 && snapped.dy == 20)
        #expect(snapped.guides == [SnapGuide(vertical: true, at: 500, from: 120, to: 900)])
    }

    @Test func aSideOutOfReachKeepsTheDistance() {
        let snapped = ElementSnap.snap(
            frame: Self.frame, dx: 390, dy: 20, others: [Self.other], width: 1404, height: 1872, reach: 6)
        #expect(snapped.dx == 390 && snapped.dy == 20 && snapped.guides.isEmpty)
    }

    /// The page's middle across is 702: the frame's middle, 150, moved by 550, is 2 short of it.
    @Test func theMiddleSnapsToThePagesMiddle() {
        let snapped = ElementSnap.snap(
            frame: Self.frame, dx: 550, dy: 0, others: [], width: 1404, height: 1872, reach: 6)
        #expect(snapped.dx == 552)
        #expect(snapped.guides.contains(SnapGuide(vertical: true, at: 702, from: 0, to: 1872)))
    }

    /// A drag with Shift moves along one axis only: the other one never snaps.
    @Test func anAxisThatDoesNotMoveNeverSnaps() {
        let snapped = ElementSnap.snap(
            frame: Self.frame, dx: 396, dy: 0, others: [EditRect(left: 500, top: 152, right: 600, bottom: 300)],
            width: 1404, height: 1872, reach: 6, down: false)
        #expect(snapped.dx == 400 && snapped.dy == 0)
        #expect(snapped.guides.allSatisfy { $0.vertical })
    }

    /// Snapping gives the dragged selection's offset alone: every other element stays where it is.
    @Test func snappingNeverMovesAnElementThatIsNotDragged() {
        let others = [Self.other]
        let elements = [MovedElement(record: 0, box: Self.frame)]
        let snapped = ElementSnap.snap(
            frame: Self.frame, dx: 396, dy: 0, others: others, width: 1404, height: 1872, reach: 6)
        let move = ElementMove(page: 0, elements: elements, dx: snapped.dx, dy: snapped.dy)
        #expect(move.placements.map(\.number) == [1])
        #expect(others == [Self.other])
    }

    @Test(arguments: [(1.0, 6), (2.0, 12), (0.1, 1)])
    func theReachIsSixPointsOfTheView(perPixel: Double, reach: Int) {
        #expect(ElementSnap.reach(perPixel: perPixel) == reach)
    }
}

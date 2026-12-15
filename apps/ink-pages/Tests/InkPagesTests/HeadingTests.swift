import CoreGraphics
import InkPagesKit
import NoteFormat
import Testing

@testable import InkPages

/// Format › Heading 1 to Heading 4 (#345): the level of the tablet's own button is the level sent,
/// the band is drawn at once, and no other element edit of the page starts before it lands.
@MainActor
extension EditSessionTests {
    @Test func headingLevelsFollowTheTabletButtons() throws {
        // The tablet's four buttons (#252): black, shadow, dark grey, light grey.
        let bands = try (1...4).map { level in try #require(NoteWriter.headingBand(level: level)) }
        #expect(bands.map(\.band) == [0, 0, 157, 201])
        #expect(bands.map(\.ink) == [254, 0, 254, 0])
        #expect(bands.map(\.hatched) == [false, true, false, false])
    }

    @Test func headingIsSentWithItsLevelAndNumbersAndDrawnAtOnce() async throws {
        let editor = try editor()
        editor.pictureFolder = { self.folder }
        tabletApplies { @Sendable in $0 }
        let items = try textBoxes()
        #expect(editor.heading(items, page: 0, level: 3))
        let ticket = try #require(editor.pending.last?.ticket)
        #expect(editor.insertImages[ticket] != nil)
        await settle(editor)
        let sent = tablet.sent.filter { $0["op"] as? String == "setHeading" }
        #expect(sent.count == 1)
        #expect(sent.first?["level"] as? Int == 3)
        #expect(sent.first?["nums"] as? [Int] == items.map { $0.record + 1 }.sorted())
    }

    @Test func noElementEditStartsWhileAHeadingIsOnItsWay() throws {
        let editor = try editor()
        let items = try textBoxes()
        #expect(editor.heading(items, page: 0, level: 1))
        editor.deleteElements(page: 0, elements: items.map(MovedElement.init))
        #expect(editor.pending.count == 1)
        #expect(editor.refusal == Copy.headingOnItsWay)
    }

    @Test func headingRefusesAPictureAndASelectionPastOneCall() throws {
        let editor = try editor()
        let picture = Selectable(id: 0, bounds: .zero, points: [], isArea: true, isPicture: true, record: 0)
        #expect(!editor.heading([picture], page: 0, level: 1))
        #expect(editor.refusal == Copy.headingHoldsPicture)
        let many = (0...ElementTransform.numbersPerCall).map {
            Selectable(id: $0, bounds: .zero, points: [], isArea: false, record: $0)
        }
        #expect(!editor.heading(many, page: 0, level: 1))
        #expect(editor.refusal == Copy.headingTooLarge(ElementTransform.numbersPerCall))
        #expect(editor.pending.isEmpty)
    }

    /// The text box of page 1 of `content.note`: its picture takes no Heading.
    private func textBoxes() throws -> [Selectable] {
        let records = try NoteFile(data: original).elements(page: 0).filter { $0.kind == .textBox }.map(\.record)
        return try selection().filter { records.contains($0.record) }.map(\.selectable)
    }
}

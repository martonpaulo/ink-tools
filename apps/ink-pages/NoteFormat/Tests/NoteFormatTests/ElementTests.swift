import Foundation
import Testing

@testable import NoteFormat

/// The element records of a page, read-only (#324), from notes the tablet wrote:
/// `landscape-tablet.note` holds one line of pen strokes on a landscape page, `content.note` a
/// text box and a picture on page 1 and nothing on the others.
@Suite struct ElementTests {
    /// How far a stroke's box may lie from its ink in the tablet's PNG, in pixels.
    static let slack: CGFloat = 2
    /// The darkest grey that counts as ink.
    static let ink: UInt8 = 128

    static func note(_ name: String) throws -> NoteFile {
        try NoteFile(data: try FixtureTests.fixture("\(name).note"))
    }

    @Test func everyStrokeOfALandscapePageHoldsItsInkOnTheTabletsPage() throws {
        let elements = try Self.note("landscape-tablet").elements(page: 0)
        #expect(elements.count == 11)
        #expect(elements.allSatisfy { $0.kind == .stroke && $0.layer == 0 })
        let tablet = try PageBitmap(imageData: try FixtureTests.fixture("landscape-tablet-p1.png"))
        #expect(tablet.width == 2560 && tablet.height == 1920)
        for (number, element) in elements.enumerated() {
            // Its path lies in its box, and its box holds ink on the page the tablet drew.
            let box = element.bounds.insetBy(dx: -Self.slack, dy: -Self.slack)
            #expect(element.points.allSatisfy(box.contains), "stroke \(number + 1)")
            #expect(Self.inkBounds(tablet, in: element.bounds) != nil, "stroke \(number + 1) holds no ink")
        }
        // Together the boxes cover exactly the ink of the page, upright as the page is drawn (#291).
        let union = elements.map(\.bounds).reduce(CGRect.null) { $0.union($1) }
        let ink = try #require(Self.inkBounds(tablet, in: CGRect(x: 0, y: 0, width: 2560, height: 1920)))
        #expect(abs(union.minX - ink.minX) <= Self.slack && abs(union.maxX - ink.maxX) <= Self.slack)
        #expect(abs(union.minY - ink.minY) <= Self.slack && abs(union.maxY - ink.maxY) <= Self.slack)
    }

    @Test func aTextBoxAndAPictureKeepTheirFrames() throws {
        let note = try Self.note("content")
        let elements = try note.elements(page: 0)
        #expect(elements.map(\.kind) == [.textBox, .picture])
        // The text box the fixture inserted at 200, 200, 1200 x 54 (its page's DISABLE area), and
        // the picture at 720, 1120, 480 x 320, where the tablet's PNG draws it.
        Self.expect(elements[0].bounds, near: CGRect(x: 200, y: 200, width: 1200, height: 54))
        Self.expect(elements[1].bounds, near: CGRect(x: 720, y: 1120, width: 480, height: 320))
        let tablet = try PageBitmap(imageData: try FixtureTests.fixture("content-p1.png"))
        let picture = try #require(Self.inkBounds(tablet, in: elements[1].bounds))
        #expect(elements[1].bounds.insetBy(dx: -Self.slack, dy: -Self.slack).contains(picture))
        for page in 1..<note.pages.count {
            #expect(try note.elements(page: page).isEmpty)
        }
    }

    /// `elements-tablet.note`, made on the tablet (#324): two lines of `inkctl ink write` (23
    /// strokes), two text boxes from `inkctl note insert-text` and a 400 x 300 picture from
    /// `inkctl note insert-picture`, stored in the order they were made.
    @Test func everyKindOfATabletNoteReadsInItsOrder() throws {
        let elements = try Self.note("elements-tablet").elements(page: 0)
        #expect(elements.map(\.kind) == Array(repeating: .stroke, count: 23) + [.textBox, .picture, .textBox])
        #expect(elements.allSatisfy { $0.layer == 0 })
        // «hello world» at 200, 300 and «erase me» at 200, 1848, each about 108 and 62 pixels tall.
        let lines = elements.prefix(23).map(\.bounds).reduce(CGRect.null) { $0.union($1) }
        Self.expect(lines, near: CGRect(x: 198, y: 298, width: 646, height: 1612))
        Self.expect(elements[23].bounds, near: CGRect(x: 200, y: 600, width: 900, height: 54))
        Self.expect(elements[24].bounds, near: CGRect(x: 760, y: 1130, width: 400, height: 300))
        Self.expect(elements[25].bounds, near: CGRect(x: 200, y: 1300, width: 900, height: 54))
    }

    /// Each element names the tablet's element number less one (#325, #471): on a page the tablet
    /// wrote in order, its place in the block, past a left-out Heading or eraser record.
    @Test func eachElementNamesItsRecord() throws {
        let elements = try Self.note("elements-tablet").elements(page: 0)
        #expect(elements.map(\.record) == Array(0..<26))
        let headed = try Self.note("headings-tablet")
        for page in headed.pages.indices {
            let records = try headed.elements(page: page).map(\.record)
            #expect(zip(records, records.dropFirst()).allSatisfy { $0 < $1 })
        }
    }

    /// An edit on the tablet moves the record it changes to the end of the block and keeps its
    /// number (#471): the element still reads its own number, never its new place.
    @Test func aRecordTheTabletMovedKeepsItsNumber() throws {
        var bytes = try Self.bytes("elements-tablet")
        let records = Self.records(bytes, from: try Self.block(bytes))
        let last = try #require(records.last)
        let end = last + 4 + NoteFile.word(bytes, at: last)
        let first = Array(bytes[records[0]..<records[1]])
        bytes.replaceSubrange(records[0]..<end, with: Array(bytes[records[1]..<end]) + first)
        let elements = try NoteFile(bytes: bytes).elements(page: 0)
        #expect(elements.map(\.record) == Array(1..<26) + [0])
    }

    /// Every stroke carries the outline the tablet fills, inside its box (#365): one ring, or two
    /// for a letter with a hole.
    @Test(arguments: ["elements-tablet", "landscape-tablet"])
    func everyStrokeHasItsOutlineInsideItsBox(name: String) throws {
        let strokes = try Self.note(name).elements(page: 0).filter { $0.kind == .stroke }
        #expect(!strokes.isEmpty)
        for (number, stroke) in strokes.enumerated() {
            let rings = try #require(stroke.outline, "stroke \(number + 1) of \(name) has no outline")
            #expect(rings.allSatisfy { $0.count >= ElementRecord.ringMinimum })
            let box = stroke.bounds.insetBy(dx: -Self.slack, dy: -Self.slack)
            #expect(rings.joined().allSatisfy(box.contains), "stroke \(number + 1) of \(name)")
        }
        #expect(try Self.note("content").elements(page: 0).allSatisfy { $0.outline == nil })
    }

    /// A record whose outline does not read where the reader looks keeps its stroke and points.
    @Test func aStrokeWhoseOutlineDoesNotReadKeepsItsPoints() throws {
        var bytes = try Self.bytes("elements-tablet")
        let start = try #require(Self.records(bytes, from: try Self.block(bytes)).first)
        let record = ElementRecord.Reader(
            bytes: Array(bytes[start..<(start + 4 + NoteFile.word(bytes, at: start))]), page: 0)
        let points = ElementRecord.disabledAreas + 4 + (try record.word(at: ElementRecord.disabledAreas)) * 24
        let trail = try record.trail(after: points + 4 + (try record.word(at: points)) * 8).at
        for index in 0..<4 { bytes[start + trail + ElementRecord.outlineAfterTrail + index] = 0xFF }
        let stroke = try #require(try NoteFile(bytes: bytes).elements(page: 0).first)
        #expect(stroke.kind == .stroke && stroke.outline == nil && !stroke.points.isEmpty)
    }

    /// Without its ink, a page draws its template alone: what a lifted selection leaves (#325).
    @Test func aPageWithoutItsInkIsItsTemplate() throws {
        let note = try Self.note("elements-tablet")
        let drawn = try note.render(page: 0)
        let template = try note.render(page: 0, ink: false)
        #expect(drawn.pixels.contains { $0 < 128 })
        #expect(!template.pixels.contains { $0 < 128 })
    }

    /// `realtime-text-tablet.note`, made on the tablet in device round 8 (#298, #324): a replayed
    /// word that Real-Time Text turned into a text box. That text box carries the stroke document
    /// name, so the kind name decides before the document name does.
    @Test func aRealTimeTextBoxReadsAsATextBox() throws {
        let note = try Self.note("realtime-text-tablet")
        let elements = try note.elements(page: 0)
        let boxes = elements.filter { $0.kind == .textBox }
        #expect(boxes.count == 1, "\(elements.map(\.kind))")
        let bytes = try Self.bytes("realtime-text-tablet")
        let block = try Self.block(bytes)
        // Its text box record carries the stroke document name, as the tablet wrote it.
        #expect(
            Self.records(bytes, from: block).contains { record in
                Self.name(bytes, at: record + ElementRecord.kindName) == Registry.NotefileFormatVersions.textBoxKind
                    && Self.name(bytes, at: record + ElementRecord.documentKind)
                        == Registry.NotefileFormatVersions.strokeDocument
            })
    }

    /// The four strokes Real-Time Text replaced stay in the block with a negative trail status;
    /// the tablet no longer draws them, so they are no elements (#362). The fifth stroke is the
    /// lasso's own rectangle, pen 4 with the ink's role, as after a lasso Delete (#911): no element.
    @Test func aStrokeTheTabletNoLongerDrawsIsNoElement() throws {
        let elements = try Self.note("realtime-text-tablet").elements(page: 0)
        #expect(elements.map(\.kind) == [.textBox], "\(elements.map(\.kind))")
        #expect(elements.map(\.record) == [5])
    }

    @Test func aTextBoxWithTheStrokeDocumentNameStaysATextBox() throws {
        var bytes = try Self.bytes("content")
        // The first record (the text box) gets the stroke document name, as Real-Time Text writes it.
        let document = try Self.block(bytes) + 4 + ElementRecord.documentKind
        let name = Array(Registry.NotefileFormatVersions.strokeDocument.utf8)
        for (index, byte) in name.enumerated() {
            bytes[document + index] = byte
        }
        bytes[document + name.count] = 0
        #expect(try NoteFile(bytes: bytes).elements(page: 0).map(\.kind) == [.textBox, .picture])
    }

    /// What each element holds, for a paste on another page or note (#327), as the fixtures were
    /// made: `inkctl ink write` strokes in black at thickness 400, `inkctl note insert-text` boxes
    /// at its default font size of 40, and the PNG files `inkctl note insert-picture` placed.
    @Test func eachElementReadsWhatItHolds() throws {
        let strokes = try Self.note("landscape-tablet").elements(page: 0)
        #expect(strokes.allSatisfy { $0.content == .stroke(penColor: 0, thickness: 400) })
        let elements = try Self.note("elements-tablet").elements(page: 0)
        #expect(elements[23].content == .textBox(text: "First text box", fontSize: 40))
        #expect(elements[25].content == .textBox(text: "Second text box", fontSize: 40))
        guard case .picture(let png) = elements[24].content else {
            Issue.record("element 25 is no picture: \(elements[24].kind)")
            return
        }
        let picture = try PageBitmap(imageData: png)
        #expect(picture.width == 400 && picture.height == 300)
        let content = try Self.note("content").elements(page: 0)
        #expect(content[0].content == .textBox(text: "Notebook editor fixture", fontSize: 40))
    }

    /// The Real-Time Text fixture: the word «casa» at font size 84, the only element left.
    @Test func aRealTimeTextBoxKeepsItsWordAndSize() throws {
        let elements = try Self.note("realtime-text-tablet").elements(page: 0)
        #expect(elements.count == 1)
        #expect(elements.last?.content == .textBox(text: "casa", fontSize: 84))
    }

    @Test func aDataFieldThatIsNotBase64Throws() throws {
        var bytes = try Self.bytes("content")
        // The text box's data starts 487 bytes into its record, as measured on this fixture.
        bytes[try Self.block(bytes) + 4 + 487] = UInt8(ascii: "!")
        #expect(throws: NoteFormatError.self) { try NoteFile(bytes: bytes).elements(page: 0) }
    }

    /// The start of each record (its length word) of the element block at `block`.
    static func records(_ bytes: [UInt8], from block: Int) -> [Int] {
        var offset = block + 4
        return (0..<NoteFile.word(bytes, at: block)).map { _ in
            defer { offset += 4 + NoteFile.word(bytes, at: offset) }
            return offset
        }
    }

    static func name(_ bytes: [UInt8], at offset: Int) -> String {
        String(decoding: bytes[offset..<(offset + ElementRecord.nameLength)].prefix { $0 != 0 }, as: UTF8.self)
    }

    /// The tablet stores a shape (its line tool, Smart Shapes, a plugin's geometry or five-star
    /// element) as a stroke record with the shape's kind name and no document name; 18 of 33 pages
    /// of a handwritten test note failed on one (#459). Each stroke of `elements-tablet.note`
    /// written so, one kind at a time, reads as the same stroke, with its shape's kind but for the
    /// star, which is the pen's own mark (#884).
    @Test(arguments: Registry.NotefileFormatVersions.shapeKinds)
    func aShapeReadsAsAStroke(kind: String) throws {
        let before = try Self.note("elements-tablet").elements(page: 0)
        var bytes = try Self.bytes("elements-tablet")
        let records = Self.records(bytes, from: try Self.block(bytes))
        for record in [records[0], records[11], records[22]] {
            Self.write(kind, into: &bytes, at: record + ElementRecord.kindName)
            Self.write("", into: &bytes, at: record + ElementRecord.documentKind)
        }
        let read = try NoteFile(bytes: bytes).readElements(page: 0)
        #expect(read.skipped.isEmpty)
        let shape = PageElement.Shape(rawValue: kind)
        #expect((shape == nil) == (kind == Registry.NotefileFormatVersions.starKind))
        #expect(read.elements.map(\.shape) == before.indices.map { [0, 11, 22].contains($0) ? shape : nil })
        #expect(read.elements.map(\.content) == before.map(\.content))
        #expect(read.elements.map(\.points) == before.map(\.points))
        #expect(read.elements.map(\.record) == before.map(\.record))
    }

    /// `shapes-tablet.note`, made on the Manta (#884): a line from 200, 300 to 700, 420, a rectangle
    /// and an ellipse of radii 180 and 110, which the tablet stores as its whole outline.
    @Test func theTabletsOwnShapesReadWithTheirKinds() throws {
        let elements = try Self.note("shapes-tablet").elements(page: 0)
        #expect(elements.map(\.shape) == [.line, .polygon, .ellipse])
        #expect(elements.map(\.points.count) == [2, 5, 6091])
        #expect(elements.map(\.content).first == .stroke(penColor: 0, thickness: 400))
    }

    /// A record of a kind the reader does not know is stepped over and named; the page's other
    /// elements read with their own record numbers (#459).
    @Test func aRecordOfAnUnknownKindSkipsOnlyItself() throws {
        let before = try Self.note("elements-tablet").elements(page: 0)
        var bytes = try Self.bytes("elements-tablet")
        let records = Self.records(bytes, from: try Self.block(bytes))
        Self.write("GEO_unknown", into: &bytes, at: records[3] + ElementRecord.kindName)
        Self.write("", into: &bytes, at: records[3] + ElementRecord.documentKind)
        let read = try NoteFile(bytes: bytes).readElements(page: 0)
        #expect(read.skipped == [SkippedElement(record: 3, kind: "GEO_unknown")])
        #expect(read.elements == before.filter { $0.record != 3 })
        // The text box of `content.note`, renamed, is stepped over too; the picture still reads.
        var content = try Self.bytes("content")
        content[try Self.block(content) + 4 + ElementRecord.kindName] = UInt8(ascii: "9")
        #expect(try NoteFile(bytes: content).elements(page: 0).map(\.kind) == [.picture])
    }

    /// An unknown kind does not excuse a record whose bytes do not hold together: its point count
    /// past the record still fails the page, with the page and the reason apart (#459).
    @Test func anUnknownKindWithBrokenBytesStillFailsThePage() throws {
        var bytes = try Self.bytes("content")
        let record = try Self.block(bytes) + 4
        bytes[record + ElementRecord.kindName] = UInt8(ascii: "9")
        for (index, byte) in [UInt8(0xFF), 0xFF, 0xFF, 0x00].enumerated() {
            bytes[record + ElementRecord.disabledAreas + 4 + index] = byte
        }
        #expect(throws: NoteFormatError.badElement(page: 0, reason: "element 1 has more points than bytes")) {
            try NoteFile(bytes: bytes).elements(page: 0)
        }
        #expect(
            NoteFormatError.badElement(page: 0, reason: "element 1 has more points than bytes").description
                == "The strokes and elements of page 1 cannot be read: element 1 has more points than bytes.")
    }

    /// The record at `start` of `bytes`, read as the reader reads it, and where its points start.
    static func recordReader(_ bytes: [UInt8], at start: Int) throws -> (ElementRecord.Reader, points: Int) {
        let record = ElementRecord.Reader(
            bytes: Array(bytes[start..<(start + 4 + NoteFile.word(bytes, at: start))]), page: 0)
        return (record, try record.pointsStart(number: 0))
    }

    /// A shape the tablet deleted keeps its record with a negative trail status. On `shapes-tablet.note`, a
    /// deleted straight line and a deleted geometry shape each leave the page's other elements to select, and
    /// nothing the page cannot read (#459).
    @Test(arguments: [0, 1]) func aDeletedShapeLeavesThePageSelectable(record index: Int) throws {
        let before = try Self.note("shapes-tablet").elements(page: 0)
        var bytes = try Self.bytes("shapes-tablet")
        let start = Self.records(bytes, from: try Self.block(bytes))[index]
        let (record, points) = try Self.recordReader(bytes, at: start)
        let trail = try record.trail(after: points + 4 + (try record.word(at: points)) * ElementRecord.pointLength)
        bytes.replaceSubrange((start + trail.at)..<(start + trail.at + 4), with: [0xFF, 0xFF, 0xFF, 0xFF])
        let note = try NoteFile(bytes: bytes)
        #expect(try note.elements(page: 0) == before.filter { $0.record != before[index].record })
        #expect(try note.unreadableRecord(page: 0) == nil)
    }

    /// A page whose elements cannot be read names the record that fails, by its place in the block and its
    /// kind, and no word of the note (#459); a page that reads names none.
    @Test func aRecordThatDoesNotReadIsNamedByItsPlaceAndKind() throws {
        #expect(try Self.note("shapes-tablet").unreadableRecord(page: 0) == nil)
        var bytes = try Self.bytes("shapes-tablet")
        let start = Self.records(bytes, from: try Self.block(bytes))[1]
        let (_, points) = try Self.recordReader(bytes, at: start)
        bytes.replaceSubrange((start + points)..<(start + points + 4), with: [0xFF, 0xFF, 0xFF, 0x00])
        let note = try NoteFile(bytes: bytes)
        #expect(throws: NoteFormatError.badElement(page: 0, reason: "element 2 has more points than bytes")) {
            try note.elements(page: 0)
        }
        #expect(try note.unreadableRecord(page: 0) == UnreadableRecord(position: 2, kind: "GEO_polygon"))
        // A kind field that holds anything but a format name is not given.
        Self.write("a word", into: &bytes, at: start + ElementRecord.kindName)
        #expect(try NoteFile(bytes: bytes).unreadableRecord(page: 0) == UnreadableRecord(position: 2, kind: nil))
        #expect(throws: NoteFormatError.badPage(9)) { try note.unreadableRecord(page: 9) }
    }

    /// Writes `name` into the 52-byte name field at `offset`, the rest of the field zero.
    static func write(_ name: String, into bytes: inout [UInt8], at offset: Int) {
        let field = Array(name.utf8) + Array(repeating: 0, count: ElementRecord.nameLength - name.utf8.count)
        bytes.replaceSubrange(offset..<(offset + ElementRecord.nameLength), with: field)
    }

    @Test func aPageOutsideTheNoteIsRefused() throws {
        #expect(throws: NoteFormatError.badPage(9)) { try Self.note("content").elements(page: 9) }
    }

    @Test func aCountPastTheBlockThrowsAndNeverReadsOn() throws {
        var bytes = try Self.bytes("content")
        bytes[try Self.block(bytes)] = 3
        #expect(throws: NoteFormatError.self) { try NoteFile(bytes: bytes).elements(page: 0) }
    }

    @Test func aPointCountPastTheRecordThrows() throws {
        var bytes = try Self.bytes("content")
        // The first record's point count: the block's count, the record's length and 212 bytes
        // of fields, then the count of its disabled areas (none).
        let points = try Self.block(bytes) + 4 + 212 + 4
        for (index, byte) in [UInt8(0xFF), 0xFF, 0xFF, 0x00].enumerated() {
            bytes[points + index] = byte
        }
        #expect(throws: NoteFormatError.self) { try NoteFile(bytes: bytes).elements(page: 0) }
    }

    static func bytes(_ name: String) throws -> [UInt8] {
        [UInt8](try FixtureTests.fixture("\(name).note"))
    }

    /// The first byte of page 1's element block, after its length.
    static func block(_ bytes: [UInt8]) throws -> Int {
        let note = try NoteFile(bytes: bytes)
        let address = try #require(note.pages[0].metadata.address(ElementRecord.key))
        return address + 4
    }

    static func expect(_ found: CGRect, near expected: CGRect, sourceLocation: SourceLocation = #_sourceLocation) {
        let close = [
            (found.minX, expected.minX), (found.minY, expected.minY), (found.maxX, expected.maxX),
            (found.maxY, expected.maxY),
        ].allSatisfy { abs($0 - $1) <= slack }
        #expect(close, "\(found) is not \(expected)", sourceLocation: sourceLocation)
    }

    /// The box of the ink inside `area` of a page, or `nil` when it holds none.
    static func inkBounds(_ page: PageBitmap, in area: CGRect) -> CGRect? {
        let clipped = area.intersection(CGRect(x: 0, y: 0, width: page.width, height: page.height))
        guard !clipped.isNull else { return nil }
        var found = CGRect.null
        for y in Int(clipped.minY)..<Int(clipped.maxY.rounded(.up)) {
            for x in Int(clipped.minX)..<Int(clipped.maxX.rounded(.up)) where page.pixels[y * page.width + x] < ink {
                found = found.union(CGRect(x: x, y: y, width: 1, height: 1))
            }
        }
        return found.isNull ? nil : found
    }
}

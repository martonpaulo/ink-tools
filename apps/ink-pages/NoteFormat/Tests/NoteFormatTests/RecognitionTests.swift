import Foundation
import Testing

@testable import NoteFormat

/// The tablet's recognition of a page (#321). The note is `content.note` with a recognition
/// block added to one page: a built block, and the block a Manta note stored
/// (`recognition-tablet-block.txt`).
@Suite struct RecognitionTests {
    /// Two words, a space with no box between them, and an element of another type.
    static let json = """
        {"type": "Raw Content", "elements": [
          {"type": "Text", "label": "Olá mundo", "words": [
            {"label": "Olá", "bounding-box": {"x": 10.0, "y": 20.0, "width": 12.7, "height": 5.08}},
            {"label": " "},
            {"label": "mundo", "bounding-box": {"x": 25.4, "y": 20.0, "width": 20.32, "height": 5.08}}
          ]},
          {"type": "Raw Content"}
        ]}
        """

    /// `content.note` with `recognition` as page `page`'s recognition block, status 1.
    static func note(recognition: [UInt8], page: Int) throws -> NoteFile {
        let file = try NoteFile(data: try FixtureTests.fixture("content.note"))
        let addresses = try NoteWriter.pageAddresses(file)
        var bytes = Array(file.bytes[..<NoteWriter.footerAddress(file)])
        let textAddress = bytes.count
        bytes += NoteWriter.lengthPrefixed(recognition)
        let raw = String(decoding: try file.block(at: addresses[page]), as: UTF8.self)
            .replacingOccurrences(of: "<RECOGNSTATUS:0>", with: "<RECOGNSTATUS:1>")
            .replacingOccurrences(of: "<RECOGNTEXT:0>", with: "<RECOGNTEXT:\(textAddress)>")
        let pageAddress = bytes.count
        bytes += NoteWriter.lengthPrefixed(Array(raw.utf8))
        let pairs = file.footer.pairs.map { pair in
            pair.key == "PAGE\(page + 1)" ? Metadata.Pair(key: pair.key, value: String(pageAddress)) : pair
        }
        return try NoteFile(bytes: try NoteWriter.withFooter(file, prefix: bytes, pairs: pairs))
    }

    @Test func testTheWordsAndTheirBoxesDecodeInPagePixels() throws {
        let note = try Self.note(recognition: Array(Data(Self.json.utf8).base64EncodedData()), page: 1)
        let words = try note.recognizedWords(page: 1)
        // 300 dpi: 25.4 mm is 300 pixels.
        #expect(
            words == [
                RecognizedWord(text: "Olá", box: PageRect(x: 118, y: 236, width: 150, height: 60)),
                RecognizedWord(text: "mundo", box: PageRect(x: 300, y: 236, width: 240, height: 60)),
            ])
    }

    /// A page whose ink the Mac rewrites keeps no recognised words, which may no longer be on it;
    /// the other pages keep their blocks (#440).
    @Test(.enabled(if: PageDrawing.isAvailable)) func testARewrittenPageKeepsNoStaleWords() throws {
        let note = try Self.note(recognition: Array(Data(Self.json.utf8).base64EncodedData()), page: 1)
        #expect(try !note.recognizedWords(page: 1).isEmpty)
        let edited = try NoteFile(
            bytes: try NoteWriter.drawText(
                note, page: 1, text: "Ink", in: PageRect(x: 100, y: 100, width: 300, height: 120), fontSize: 80))
        #expect(edited.pages[1].metadata["RECOGNSTATUS"] == "0")
        #expect(try edited.recognizedWords(page: 1).isEmpty)
        for index in [0, 2, 3] { #expect(edited.pages[index] == note.pages[index]) }
    }

    /// The recognition block the Manta stored for «o rato roeu a roupa», written with the pen in a
    /// Real-Time Recognition note (`es_ES`), as its bytes are: only the words and their boxes, never
    /// the handwriting (#321). The tablet read «roeu» as «roen».
    @Test func testTheTabletsOwnBlockDecodes() throws {
        let block = try FixtureTests.fixture("recognition-tablet-block.txt")
        let note = try Self.note(recognition: Array(block), page: 0)
        #expect(
            try note.recognizedWords(page: 0) == [
                RecognizedWord(text: "O", box: PageRect(x: 477, y: 453, width: 83, height: 70)),
                RecognizedWord(text: "rato", box: PageRect(x: 604, y: 401, width: 177, height: 127)),
                RecognizedWord(text: "roen", box: PageRect(x: 818, y: 452, width: 212, height: 69)),
                RecognizedWord(text: "a", box: PageRect(x: 1057, y: 454, width: 62, height: 64)),
                RecognizedWord(text: "roupa", box: PageRect(x: 1139, y: 451, width: 236, height: 102)),
            ])
    }

    @Test func testAPageWithoutRecognitionHasNoWords() throws {
        let note = try Self.note(recognition: Array(Data(Self.json.utf8).base64EncodedData()), page: 1)
        #expect(try note.recognizedWords(page: 0).isEmpty)
        #expect(try note.recognizedWords(page: 3).isEmpty)
    }

    @Test func testABlockThatIsNotBase64Fails() throws {
        let note = try Self.note(recognition: Array("not base64 at all!".utf8), page: 2)
        #expect(throws: NoteFormatError.badRecognition(page: 2, reason: "it is not base64")) {
            try note.recognizedWords(page: 2)
        }
    }

    @Test func testJSONOfAnotherShapeFails() throws {
        let note = try Self.note(recognition: Array(Data("{\"words\": 1}".utf8).base64EncodedData()), page: 0)
        #expect(throws: NoteFormatError.badRecognition(page: 0, reason: "its JSON does not decode")) {
            try note.recognizedWords(page: 0)
        }
    }

    @Test func testAPageOutsideTheNoteIsRefused() throws {
        let note = try NoteFile(data: try FixtureTests.fixture("content.note"))
        #expect(throws: NoteFormatError.badPage(9)) { try note.recognizedWords(page: 9) }
    }
}

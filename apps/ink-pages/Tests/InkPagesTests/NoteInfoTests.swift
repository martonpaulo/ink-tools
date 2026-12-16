import Foundation
import InkPagesTestSupport
import NoteFormat
import Testing

@testable import InkPages

/// Get Info reads each fact from the note file, and a fact the file does not hold stays unknown,
/// never an empty or zero value (#468).
struct NoteInfoTests {
    @Test func readsEachFactOfATabletNote() throws {
        let modified = Date(timeIntervalSince1970: 1_800_000_000)
        let info = NoteInfo(note: try Fixtures.note("content.note"), modified: modified)
        #expect(info.pages == 4)
        #expect(info.bytes == 377_142)
        #expect(info.pageSize == CGSize(width: 1920, height: 2560))
        #expect(info.orientation == .portrait)
        #expect(
            info.templates.map(NoteInfo.templateName) == ["White", "5mm grid", "8mm ruled line", "5mm dots"])
        #expect(info.device == "N5")
        #expect(info.firmware == nil)
        #expect(info.modified == modified)
        let created = try #require(info.created)
        let parts = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: created)
        #expect(
            [parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second] == [2026, 11, 25, 6, 40, 55])
    }

    @Test func aLandscapeNoteNamesItsTemplateAsAPortraitOneDoes() throws {
        let info = NoteInfo(note: try Fixtures.note("landscape-tablet.note"), modified: nil)
        #expect(info.orientation == .landscape)
        #expect(info.templates.map(NoteInfo.templateName) == ["White"])
    }

    @Test func aFactTheFileDoesNotHoldIsUnknown() throws {
        // custom-template.note, written on the Mac, has no FILE_ID; no note names its firmware.
        let info = NoteInfo(note: try Fixtures.note("custom-template.note"), modified: nil)
        #expect(info.created == nil)
        #expect(info.firmware == nil)
        #expect(info.modified == nil)
        #expect(NoteInfo.created(fileID: "F2026") == nil)
        #expect(NoteInfo.created(fileID: "Fabcdefghijklmn") == nil)
    }
}

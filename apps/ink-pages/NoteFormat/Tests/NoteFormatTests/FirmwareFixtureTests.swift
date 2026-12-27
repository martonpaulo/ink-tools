import Foundation
import Testing

@testable import NoteFormat

/// The probe of registry item notefile.format-versions (#293): one note written on each tablet
/// firmware the project has run, named in `Fixtures/firmware.json` by its build. Each must read
/// through every reader implementation, page by page, with a format version the reader knows. After
/// a firmware update, the device round adds a note written on the new firmware to the list.
@Suite struct FirmwareFixtureTests {
    static func firmwareNotes() throws -> [String: String] {
        let data = try FixtureTests.fixture("firmware.json")
        return try JSONDecoder().decode([String: String].self, from: data)
    }

    @Test func everyFirmwareHasANote() throws {
        #expect(!(try Self.firmwareNotes()).isEmpty)
    }

    @Test(arguments: Array(NoteReader.implementations.keys))
    func eachFirmwareNoteReadsThroughEachImplementation(name: String) throws {
        let reader = try #require(NoteReader.implementations[name])
        for (firmware, note) in try Self.firmwareNotes().sorted(by: { $0.key < $1.key }) {
            let file = try reader.read(bytes: [UInt8](try FixtureTests.fixture(note)))
            #expect(NoteFile.knownVersions.contains(file.version), "\(firmware): \(note) is version \(file.version)")
            #expect(!file.pages.isEmpty, "\(firmware): \(note) has no page")
            for page in file.pages.indices {
                #expect(throws: Never.self, "\(firmware): \(note) page \(page + 1)") {
                    _ = try file.elements(page: page)
                }
            }
        }
    }

    /// A note the shared writer erased, deleted, cut and moved in, then the tablet's own lasso Delete
    /// on firmware Chauvet.E103.2612031001 (#911): the lasso's record, pen 4 with the ink's role, is
    /// no element, and the deleted word and the writer's removals stay gone.
    @Test func theLassoRecordOfALassoDeleteIsNoElement() throws {
        let file = try NoteFile(bytes: [UInt8](try FixtureTests.fixture("lasso-delete-tablet.note")))
        let elements = try file.elements(page: 0)
        #expect(elements.count == 13)
        #expect(!elements.contains { $0.bounds.minY >= 1480 && $0.bounds.maxY <= 1720 && $0.bounds.minX < 600 })
        #expect(elements.filter { $0.kind == .textBox }.map { Int($0.bounds.minY) } == [500])
    }
}

import Testing

@testable import NoteFormat

/// The generated registry reader loads and agrees with the reader's version list (#294).
struct RegistryTests {
    @Test func everyItemHasALevelAndAProbeOrAReason() {
        #expect(!Registry.items.isEmpty)
        #expect(Set(Registry.items.map(\.id)).count == Registry.items.count)
        for item in Registry.items {
            #expect((1...5).contains(item.level), "\(item.id)")
            #expect((item.probe == nil) != (item.unprobed == nil), "\(item.id)")
        }
    }

    /// The Mac's byte edits read their kill switch (#294): on, no failure; off, the writer's own
    /// sentence and a log naming the item, the method and the switch's reason.
    @Test func theWriterIsTurnedOffOnlyByItsOwnItem() throws {
        #expect(NoteWriter.turnedOff() == nil)
        #expect(NoteWriter.turnedOff(items: NoteReadingTests.turnedOff(NoteReader.itemId)) == nil)
        let failure = try #require(NoteWriter.turnedOff(items: NoteReadingTests.turnedOff(NoteWriter.itemId)))
        #expect(failure.description == InternalFailure.copy["writerTurnedOff"])
        let log = failure.agentLog.split(separator: "\n")
        #expect(log[0].contains("registry=notefile.writer-byte-edit") && log[0].contains("method=writeNote"))
        #expect(log[1] == "cause ModuleOff: turned off until 2026-12-31: the format moved")
    }

    @Test func theReaderTakesItsVersionsFromTheRegistry() {
        #expect(NoteFile.knownVersions == Set(Registry.NotefileFormatVersions.knownVersions))
        #expect(NoteFile.knownVersions.contains(NoteFile.firstGreyscaleVersion))
        #expect(NoteWriter.pageKeyPrefixes.allSatisfy { $0.hasSuffix("_") })
    }

    /// The layer colour codes come from the registry (#512): each list is whole pairs, no code is
    /// listed twice, and the encoder's first code for each palette grey is the one the tables
    /// listed by hand before the move (black, transparent, the two greys, white, the compat greys).
    @Test func theLayerCodesComeFromTheRegistryAsPairs() {
        let lists = [
            Registry.NotefileGreyscaleCodes.inkCodes, Registry.NotefileGreyscaleCodes.greyscaleInkCodes,
            Registry.NotefileGreyscaleCodes.pictureCodeSwaps,
        ]
        for list in lists {
            #expect(list.count.isMultiple(of: 2) && list.allSatisfy { (0...255).contains($0) })
        }
        #expect(RattaRLE.codes.count == RattaRLE.codePairs.count)
        #expect(RattaRLE.greyscaleCodes.count == RattaRLE.greyscaleCodePairs.count)
        #expect(RattaRLE.pictureCodes.count == 2 * RattaRLE.pairs(lists[2]).count)
        #expect(
            [0x00, 0xff, 0x9d, 0xc9, 0xfe].map { RattaRLE.code(for: $0, greyscale: false) }
                == [0x61, 0x62, 0x63, 0x64, 0x65])
        #expect(
            [0x00, 0xff, 0x9d, 0xc9, 0xfe, 0x30, 0x50].map { RattaRLE.code(for: $0, greyscale: true) }
                == [0x61, 0x62, 0x9d, 0xc9, 0x65, 0x63, 0x64])
    }
}

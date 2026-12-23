import Foundation
import Testing

@testable import InkPagesKit

/// Names and dates the rules make without the calls WebAssembly lacks, beside Foundation's own (#969).
@Suite struct FileNameTests {
    static let paths = [
        "", "/", "a", "a.note", "/Note/a.note", "/Note/a.b.note", "/Note/a.note/", ".note", "/Note.d/a",
        "Note/Ação.NOTE", "a..note",
    ]
    /// Names Foundation on Linux takes apart another way than on macOS, which the rules follow.
    static let macOSPaths = ["..note", "a.", "a. b", "a.no te"]

    @Test func thePartsOfAPathAreFoundations() {
        #if canImport(CoreGraphics)
            let paths = Self.paths + Self.macOSPaths
        #else
            let paths = Self.paths
        #endif
        for path in paths {
            let theirs = path as NSString
            #expect(FileName.last(path) == theirs.lastPathComponent, "\(path)")
            #expect(FileName.pathExtension(path) == theirs.pathExtension, "\(path)")
            let name = theirs.lastPathComponent
            #expect(FileName.withoutExtension(name) == (name as NSString).deletingPathExtension, "\(path)")
        }
    }

    @Test func aNameWithNoRealExtensionKeepsItsDot() {
        for name in Self.macOSPaths {
            #expect(FileName.pathExtension(name).isEmpty, "\(name)")
            #expect(FileName.withoutExtension(name) == name, "\(name)")
        }
    }

    @Test func aConflictIsNamedByTheFormattersTime() throws {
        for zone in ["UTC", "America/Sao_Paulo", "Asia/Kolkata"] {
            let timeZone = try #require(TimeZone(identifier: zone))
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.timeZone = timeZone
            formatter.dateFormat = "yyyy-MM-dd HH.mm.ss"
            for seconds in [0, 951_782_400.9, 1_700_000_000, 1_735_689_599.999] {
                let date = Date(timeIntervalSince1970: seconds)
                let name = ConflictName.path(for: "Note/a.note", at: date, timeZone: timeZone)
                #expect(name == "Note/a conflict \(formatter.string(from: date)).note")
            }
        }
    }
}

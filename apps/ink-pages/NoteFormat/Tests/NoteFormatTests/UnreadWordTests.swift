import Foundation
import Testing

@testable import NoteFormat

/// A failure log's word for a version it could not read is inkctl's (#295): `cli/inkctl/src/inkctl`
/// owns `UNREAD`, and this test reads it there, the golden of its `dry-check.json` twins row, so an
/// agent reading both logs finds one word.
struct UnreadWordTests {
    @Test func theUnreadWordIsInkctls() throws {
        let inkctl = URL(filePath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appending(path: "../../../cli/inkctl/src/inkctl")
            .standardizedFileURL
        let text = try String(contentsOf: inkctl, encoding: .utf8)
        let match = try #require(text.firstMatch(of: /(?m)^UNREAD = "([^"]+)"/))
        #expect(String(match.1) == InternalFailure.unread)
    }
}

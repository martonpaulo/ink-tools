import Foundation
import InkPagesKit
import SwiftUI
import Testing

@testable import InkPages

// The refusal bar's renders, beside RenderTests.swift to keep that file under SwiftLint's length;
// `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    /// A refused edit's bar (#313, #317, #470, #475, #512). A refused edit is taken back, so each
    /// state draws an editor with nothing on its way: never «Edits on their way to the tablet: 1»
    /// beside the bar (#470). Nothing reaches a tablet: the watch never starts.
    @Test func refusalStates() async throws {
        let (_, refused, _) = try await tabletNote("Garden")
        #expect(refused.sending == 0)
        let unmoved = await Self.drawn(refused.shown, page: 2)
        // The line under the pages reads the last sync, 3 s before a fixed time, as after a refusal.
        let now = Date()
        var watch = NoteWatch()
        watch.pulled(NoteStamp(bytes: 377_142, modified: "2026-11-26T09:10:01+01:00"), at: now.addingTimeInterval(-3))
        let live = LiveNote(
            tabletPath: refused.tabletPath, local: refused.copy, inkctl: Inkctl(executable: nil, environment: [:]),
            watch: watch)
        live.watches = false
        let window = { NotebookView(pages: unmoved, page: 2, live: live, editor: refused).environment(\.syncNow, now) }
        refused.refusal = WriteFailure.openOnTablet.message
        try await render("edit-refused", Self.sizes, content: window)
        // An edit the tablet's newer note could not take goes to a conflict note beside it (#317).
        // Its bar opens that note (#475); any other refusal's bar holds Dismiss only.
        let conflict = "Note/Garden conflict 2026-11-27 08.30.00.note"
        refused.refuse(WriteFailure.conflict(conflict).message, conflict: conflict)
        try await render("edit-conflict", Self.sizes, content: window)
        refused.refuse(WriteFailure.restoreConflict(conflict).message, conflict: conflict)
        try await render("edit-conflict-restore", Self.sizes, content: window)
        // An edit that is done while the tablet changed a page it does not touch names both (#512, #888).
        refused.refuse(SendNotice.otherPages([12], edit: .insertPage(template: "style_white")).message)
        try await render("edit-other-pages", Self.sizes, content: window)
        // The tablet never said whether the edit arrived (#888).
        refused.refuse(WriteFailure.unknown(edit: .insertPage(template: "style_white"), readBack: true).message)
        try await render("edit-unknown", Self.sizes, content: window)
        // A refusal after the tablet wrote part of the request names what it kept (#470).
        let partly = InkctlFailure.refused(
            EditRefusal(name: "tablet-refused", written: 3),
            "tablet-refused: operation 4 (insertElements): insert: code 802; operations 1 to 3 were written")
        refused.refuse(WriteFailure.partlyWritten(partly, edit: .insertElements([]), readBack: true).message)
        try await render("edit-partly-written", Self.sizes, content: window)
        // The copy could not be read again after a refusal, so the page may not be the tablet's.
        refused.refuse(WriteFailure.copyUnreadable)
        try await render("edit-copy-unreadable", Self.sizes, content: window)
    }
}

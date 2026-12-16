import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

@testable import InkPages
@testable import NoteFormat

/// The kill switch of the Mac's note writer (#294): while the registry turns
/// `notefile.writer-byte-edit` off, the edits whose bytes the Mac writes are refused and the
/// window says why, and every edit the tablet applies goes on.
extension EditSessionTests {
    /// The writer's failure as a registry with its item turned off gives it.
    static var writerOff: InternalFailure? {
        NoteWriter.turnedOff(
            items: Registry.items.map { item in
                guard item.id == NoteWriter.itemId else { return item }
                return Registry.Item(
                    id: item.id, level: item.level, impact: item.impact, owner: item.owner, probe: item.probe,
                    unprobed: item.unprobed, active: item.active, off: "until 2026-12-31: the format moved")
            })
    }

    func editorWithWriterOff() throws -> EditSession {
        EditSession(
            tabletPath: FakeTablet.note, copy: copy, base: try NoteFile(data: original), tablet: tablet,
            backups: NoteBackups(folder: folder.appending(path: "Backups")), macWriter: Self.writerOff)
    }

    @Test func theWriterIsOnInThisVersion() throws {
        let editor = try editor()
        #expect(editor.macWritesOff == nil && editor.canWriteOnMac)
    }

    @Test func aWriterTurnedOffRefusesPageMovesAndTemplateChangesAndSaysWhy() throws {
        let editor = try editorWithWriterOff()
        #expect(editor.macWritesOff == InternalFailure.copy["writerTurnedOff"])
        #expect(editor.canEdit && !editor.canWriteOnMac)
        #expect(!editor.movePage(from: 0, to: 2))
        #expect(!editor.askTemplateChange(pages: [0], template: "style_5mm_grid"))
        #expect(!editor.record(.changeTemplate(pages: [0], template: "style_5mm_grid")))
        #expect(editor.pending.isEmpty && editor.history.undoKind == nil)
    }

    @Test func aWriterTurnedOffKeepsTheEditsTheTabletApplies() throws {
        let editor = try editorWithWriterOff()
        #expect(editor.insertPage(at: 1, template: "style_white"))
        #expect(editor.removePages(at: [0]))
        #expect(editor.pending.map(\.edit) == [.insertPage(at: 1, template: "style_white"), .removePages(at: [0])])
    }

    @Test func onlyPageMovesAndTemplateChangesAreWrittenOnTheMac() {
        #expect(EditSession.writesOnMac(.movePage(from: 0, to: 1)))
        #expect(EditSession.writesOnMac(.changeTemplate(pages: [0], template: "style_white")))
        #expect(!EditSession.writesOnMac(.insertPage(at: 0, template: "style_white")))
        #expect(!EditSession.writesOnMac(.restorePages(at: [0])))
        #expect(!EditSession.writesOnMac(.restoreTemplates(pages: [0])))
    }
}

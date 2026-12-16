import CoreGraphics
import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

@testable import InkPages
@testable import NoteFormat

/// Where a note lives and what the window says about it (#896): the subtitle of every kind of note,
/// what an edit attempt is told, and the note that left the tablet with its window open.
@MainActor
@Suite(.serialized) struct NotePlaceTests {
    let note: FixtureNote

    init() throws {
        note = try FixtureNote("note-place-tests")
    }

    @Test func thePlaceComesFromTheWatchAndTheEditor() {
        #expect(NotePlace(watch: nil, hasEditor: false) == .mac)
        #expect(NotePlace(watch: .synced(.now), hasEditor: true) == .tablet)
        // A tablet that does not answer says nothing about where the note lives.
        #expect(NotePlace(watch: .notConnected("no tablet"), hasEditor: true) == .tablet)
        #expect(NotePlace(watch: .syncing, hasEditor: false) == .tabletReadOnly)
        #expect(NotePlace(watch: .gone, hasEditor: true) == .gone)
    }

    /// Acceptance 1: the subtitle of every kind of note, the place first, so a narrow window cuts
    /// the page and not the place.
    @Test(arguments: [
        (NotePlace.tablet, "On Tablet"), (.tabletReadOnly, "On Tablet · Read-Only"),
        (.gone, "Not on Tablet · Read-Only"), (.mac, "On This Mac · Read-Only"),
    ])
    func theSubtitleSaysWhereTheNoteLives(place: NotePlace, words: String) {
        #expect(place.subtitle(page: nil, count: 0, selected: 0) == words)
        #expect(place.subtitle(page: 1, count: 4, selected: 0) == "\(words) · \(Copy.pageOf(2, 4))")
        #expect(place.subtitle(page: 1, count: 4, selected: 3) == "\(words) · \(Copy.pageOfSelected(2, 4, 3))")
        #expect(place.editable != words.hasSuffix("Read-Only"))
    }

    /// A read-only note says why an edit did not start; an empty list never offers what it cannot do.
    @Test func aReadOnlyNoteSaysWhyAndNamesItsNextStep() {
        #expect(NotePlace.tablet.refusal == nil && NotePlace.gone.refusal == nil)
        #expect(NotePlace.mac.refusal == Copy.readOnlyOnMac)
        #expect(NotePlace.tabletReadOnly.refusal == Copy.readOnlyNoBackup)
        #expect(NotePlace.tablet.noKeywordsNext == Copy.noKeywordsNext)
        #expect(NotePlace.tablet.noHeadingsNext == Copy.noHeadingsNext)
        for place in [NotePlace.mac, .tabletReadOnly, .gone] {
            #expect(![Copy.noKeywordsNext, Copy.noHeadingsNext].contains(place.noKeywordsNext))
            #expect(![Copy.noKeywordsNext, Copy.noHeadingsNext].contains(place.noHeadingsNext))
        }
    }

    /// Every tool and menu that is off gives the true reason: never «open it from the tablet» for a
    /// note that came from there, nor «keeps at least one page» for a note that is gone.
    @Test func everyToolThatIsOffGivesTheTrueReason() throws {
        let none: EditSession? = nil
        #expect(none.whyOff(at: .mac) == Copy.editOnlyFromTablet)
        #expect(none.whyOff(at: .tabletReadOnly) == Copy.readOnlyNoBackup)
        #expect(none.whyOff(at: .gone) == Copy.notOnTablet)
        let editor = try note.editor()
        #expect(Optional(editor).whyOff(at: .tablet) == nil)
        editor.noteGone = true
        #expect(Optional(editor).whyOff(at: .gone) == Copy.notOnTablet)
        #expect(RevertCommands.help(editor, at: .gone) == Copy.notOnTablet)
        #expect(RevertCommands.help(nil, at: .tabletReadOnly) == Copy.readOnlyNoBackup)
    }

    /// Delete or an arrow key with a selection on a read-only note: nothing changes, and the bar
    /// says why.
    @Test func aChangeOnAReadOnlyNoteShowsItsNotice() {
        let viewer = PageViewer()
        viewer.selection.selectAll([0, 1], page: 0)
        viewer.refuseChange(at: .tablet)
        #expect(!viewer.readOnlyNotice, "a note on the tablet takes the change")
        viewer.refuseChange(at: .mac)
        #expect(viewer.readOnlyNotice)
        // Each new try counts, so the bar that already stands is said aloud again.
        let tries = viewer.readOnlyAttempts
        viewer.refuseChange(at: .mac)
        #expect(viewer.readOnlyAttempts == tries + 1)
        viewer.readOnlyNotice = false
        viewer.selection.clear()
        viewer.refuseChange(at: .mac)
        #expect(!viewer.readOnlyNotice, "with nothing selected there is no change to refuse")
    }

    /// A note that left the tablet takes no edit, and the waiting ones stay drawn. The notice counts
    /// the edits the saved copy does not hold: a text box is only drawn over the page, a page move
    /// is in the bytes (#887).
    @Test func aNoteThatLeftTheTabletKeepsItsWaitingEditsAndSaysWhatTheCopyLacks() throws {
        let editor = try note.editor()
        editor.movePage(from: 0, to: 2)
        #expect(editor.leftOutOfCopy == 0)
        #expect(!Copy.noteGone("Garden", leftOut: editor.leftOutOfCopy).contains("not include"))
        let box = EditRect(left: 100, top: 100, right: 500, bottom: 220)
        #expect(editor.insertText(page: 1, text: "Water the beans", rect: box, fontSize: TextBoxSizes.defaultSize))
        editor.noteGone = true
        #expect(!editor.canEdit && !editor.canRevert && editor.pending.count == 2)
        #expect(editor.leftOutOfCopy == 1)
        #expect(Copy.noteGone("Garden", leftOut: editor.leftOutOfCopy).hasSuffix(Copy.leftOutOfCopy(1)))
        #expect(try NoteFile(data: editor.heldCopy).pages.count == 4)
        #expect(Optional(editor).whyOff(at: .gone) == Copy.notOnTablet)
    }

    /// Acceptance 2: each failure of an image import has its own sentence; a file that has the right
    /// extension and broken content is named with the kinds that work.
    @Test func aFailedImageImportSaysItsOwnReason() throws {
        let broken = note.folder.appending(path: "garden.png")
        try Data("not an image".utf8).write(to: broken)
        let failure = #expect(throws: PictureImport.Failure.self) { try PictureImport.image(at: broken) }
        let words = Copy.imageFailed(try #require(failure))
        #expect(words.contains("garden.png") && words.contains("PNG, JPEG or PDF"))
        let sentences = [words, Copy.imageFailed(.notConverted), Copy.imageFailed(.notWritten)]
        #expect(Set(sentences).count == 3)
        #expect(sentences.allSatisfy { $0 != Copy.pictureNotSent })
        // The kinds the sentence names are the kinds the app reads.
        #expect(["photo.png", "photo.jpg", "page.pdf"].allSatisfy { PictureImport.reads(URL(filePath: $0)) })
        #expect(!PictureImport.reads(URL(filePath: "movie.mov")))
    }

    /// A connection lists what it does now apart from what is still to build.
    @Test func settingsNameWhatAConnectionDoesNotDoYet() {
        let words = Copy.allows([.read], notYet: [.create])
        #expect(words.contains("Not yet:") && words.hasPrefix(Copy.allows([.read], notYet: [])))
        #expect(!Copy.allows([.read], notYet: []).contains("Not yet"))
    }
}

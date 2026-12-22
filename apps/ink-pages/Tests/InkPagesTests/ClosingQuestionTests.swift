import AppKit
import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages
@testable import NoteFormat

/// The question before a window closes or the app quits with work the tablet does not have (#886): a
/// real window that is never on the screen, closed as its close button closes it, with the edits on a
/// fake tablet. The question and the save panel are answered by the test, never shown.
@MainActor
@Suite struct ClosingQuestionTests {
    /// What SwiftUI's window delegate would be: it hears each call the guard passes on.
    @MainActor private final class Owner: NSObject, NSWindowDelegate {
        var closed = 0
        var resized = 0
        func windowWillClose(_ notification: Notification) { closed += 1 }
        func windowDidResize(_ notification: Notification) { resized += 1 }
    }

    /// One open note: its window, the guard in it, and what was asked and saved.
    @MainActor private final class Note {
        let window = KeyedOffscreenWindow(size: CGSize(width: 800, height: 600), dark: false)
        let owner = Owner()
        let viewer = PageViewer()
        let editor: EditSession
        let tablet: FakeTablet
        var answer = ClosingQuestion.Answer.cancel
        var asked: [UnsentWork] = []
        var saved: [Data] = []
        var saves = true
        /// Nobody answers: the question stands until nothing is left to ask about.
        var waits = false

        private let folder: URL

        /// `whole` opens the app's own note window, over a second of drawing; else only what asks is in it.
        init(_ name: String = "Garden", whole: Bool = false) throws {
            let (folder, copy, original) = try FakeTablet.fixtureCopy("ink-pages-closing")
            self.folder = folder
            tablet = FakeTablet(note: original)
            editor = EditSession(
                tabletPath: FakeTablet.note, copy: copy, base: try NoteFile(data: original), tablet: tablet,
                backups: NoteBackups(folder: folder.appending(path: "Backups")))
            window.delegate = owner
            if whole {
                window.show(
                    NotebookWindow(
                        document: NoteDocument(data: original), viewer: viewer, name: name, editor: editor))
            } else {
                window.show(ClosingGuard(editor: editor, viewer: viewer, name: name))
            }
        }

        deinit {
            try? FileManager.default.removeItem(at: folder)
        }

        /// The guard the window itself put in place.
        func closing() async throws -> ClosingQuestion.Guard {
            #expect(try await window.until { (self.window.delegate as? ClosingQuestion.Guard)?.viewer != nil })
            let closing = try #require(window.delegate as? ClosingQuestion.Guard)
            closing.ask = { work, _, isDone in
                self.asked.append(work)
                guard self.waits else { return self.answer }
                return await ClosingQuestion.until(isDone) ? .nothingLeft : .cancel
            }
            closing.save = { editor in
                if self.saves { self.saved.append(editor.heldCopy) }
                return self.saves
            }
            return closing
        }

        /// The close button, then the turns an answer needs.
        func close() async throws {
            _ = try await closing()
            let before = asked.count
            window.performClose(nil)
            _ = try await window.until { self.owner.closed > 0 || self.asked.count > before }
            for _ in 0..<20 { await Task.yield() }
        }

        /// Pages moved while the tablet is away, so each waits.
        func movePages(_ count: Int) async throws {
            tablet.away = true
            for _ in 0..<count { #expect(editor.movePage(from: 0, to: 1)) }
            #expect(try await window.until { self.editor.hold != nil && self.editor.pending.count == count })
            await editor.handOver?.value
        }

        func type(_ text: String) {
            viewer.startText(page: 0, editor: editor)
            viewer.textDraft?.text = text
        }

        func place() throws {
            let image = try #require(
                CGContext(
                    data: nil, width: 8, height: 4, bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)?.makeImage())
            viewer.placePicture(
                PictureImport(image: image, file: URL(filePath: "/dev/null")), page: 0, centre: nil, editor: editor)
        }
    }

    @Test func aWindowWithNothingWaitingClosesWithNoQuestion() async throws {
        let note = try Note()
        note.viewer.startText(page: 0, editor: note.editor)
        try await note.close()
        #expect(note.asked.isEmpty && note.owner.closed == 1)
    }

    @Test func cancelKeepsTheWindowAndTheWaitingEdits() async throws {
        let note = try Note(whole: true)
        try await note.movePages(3)
        try await note.close()
        #expect(note.asked.map(\.count) == [3])
        #expect(note.owner.closed == 0 && note.editor.pending.count == 3)
        // The tablet comes back: every edit is still sent.
        note.tablet.away = false
        note.editor.tabletBack()
        #expect(try await note.window.until { note.tablet.calls.contains("swap") })
    }

    @Test func cancelKeepsAnOpenTextBox() async throws {
        let note = try Note(whole: true)
        note.type("Tomatoes")
        try await note.close()
        #expect(note.asked.map(\.textBoxes) == [1])
        #expect(note.owner.closed == 0 && note.viewer.textDraft?.text == "Tomatoes")
    }

    @Test func cancelKeepsAPictureNotInsertedYet() async throws {
        let note = try Note()
        try note.place()
        try await note.close()
        #expect(note.asked.map(\.pictures) == [1])
        #expect(note.owner.closed == 0 && note.viewer.pictureDraft != nil)
    }

    /// A picture moved or resized just before: its new file is still being made, so no edit waits yet.
    @Test func aChangeStillBeingMadeIsAskedAbout() async throws {
        let note = try Note()
        let (made, finish) = AsyncStream.makeStream(of: Never.self)
        let change = Task {
            await note.editor.prepare {
                for await _ in made {}
                return false
            }
        }
        #expect(try await note.window.until { note.editor.preparing == 1 })
        #expect(note.editor.pending.isEmpty)
        try await note.close()
        #expect(note.asked.map(\.edits) == [1] && note.asked.map(\.leftOutOfCopy) == [1])
        #expect(note.owner.closed == 0)
        let quit = ClosingQuestion.Quit()
        quit.windows = { [note.window] }
        quit.ask = { _, _, _ in .cancel }
        #expect(!quit.mayQuit())
        finish.finish()
        _ = await change.value
        try await note.close()
        #expect(note.asked.count == 1 && note.owner.closed == 1)
    }

    @Test func anEditInDoubtIsAskedAbout() async throws {
        let note = try Note()
        note.tablet.losesEdit = .done
        note.tablet.unplugs = true
        #expect(note.editor.insertPage(at: 1, template: try #require(note.editor.noteTemplates.first?.value)))
        #expect(try await note.window.until { note.editor.doubt != nil })
        try await note.close()
        #expect(note.asked.map(\.inDoubt) == [1] && note.owner.closed == 0)
        #expect(Copy.unsentTitle(try #require(note.asked.first)) == "1 edit is not known to have reached the tablet")
    }

    /// Closed on the first Discard, and not one edit reaches the tablet afterwards.
    @Test func discardClosesTheWindowAndSendsNothingMore() async throws {
        let note = try Note()
        try await note.movePages(2)
        note.answer = .discard
        try await note.close()
        #expect(note.asked.count == 1 && note.owner.closed == 1)
        let calls = note.tablet.calls.count
        note.tablet.away = false
        note.editor.tabletBack()
        for _ in 0..<50 { await Task.yield() }
        #expect(note.tablet.calls.count == calls)
    }

    /// Discard with an edit still being handed over, the tablet there: not one of them is sent.
    @Test func discardStopsTheEditsBeingHandedOver() async throws {
        let note = try Note()
        #expect(note.editor.movePage(from: 0, to: 1) && note.editor.movePage(from: 1, to: 2))
        note.editor.stopSending()
        await note.editor.handOver?.value
        #expect(note.tablet.calls.isEmpty)
    }

    /// Discard while an image change is still being made: the change is not sent once it is ready.
    @Test func discardStopsAChangeStillBeingMade() async throws {
        let note = try Note()
        #expect(
            await note.editor.prepare {
                note.editor.stopSending()
                return note.editor.movePage(from: 0, to: 1)
            })
        await note.editor.handOver?.value
        #expect(note.tablet.calls.isEmpty)
    }

    /// Discard with an edit in doubt: it is not sent again, whatever the tablet says of it later.
    @Test(arguments: [FakeTablet.Lost.done, .notDone])
    func discardNeverSendsTheEditInDoubtAgain(lost: FakeTablet.Lost) async throws {
        let note = try Note()
        note.tablet.losesEdit = lost
        note.tablet.unplugs = true
        #expect(note.editor.insertPage(at: 1, template: try #require(note.editor.noteTemplates.first?.value)))
        #expect(try await note.window.until { note.editor.doubt != nil && note.editor.hold != nil })
        let calls = note.tablet.calls.count
        note.editor.stopSending()
        note.tablet.away = false
        note.editor.tabletBack()
        let asked = try await note.window.until(within: .milliseconds(300)) { note.tablet.calls.count > calls }
        #expect(!asked)
    }

    /// The edit arrives while the question stands: it goes away, and the window closes as was asked. One
    /// the tablet refuses instead keeps the window, with the bar that says why.
    @Test(arguments: [false, true])
    func theQuestionGoesAwayOnceNothingIsLeft(refused: Bool) async throws {
        let note = try Note()
        note.tablet.away = true
        let template = try #require(note.editor.noteTemplates.first?.value)
        #expect(refused ? note.editor.insertPage(at: 1, template: template) : note.editor.movePage(from: 0, to: 1))
        #expect(try await note.window.until { note.editor.hold != nil })
        note.waits = true
        try await note.close()
        #expect(note.asked.count == 1 && note.owner.closed == 0)
        note.tablet.away = false
        if refused { note.tablet.failEdit = .refused(EditRefusal(name: "bad-request"), "bad-request") }
        note.editor.tabletBack()
        #expect(try await note.window.until { note.editor.pending.isEmpty && (refused || note.owner.closed == 1) })
        for _ in 0..<50 { await Task.yield() }
        #expect(note.owner.closed == (refused ? 0 : 1) && (note.editor.refusal != nil) == refused)
    }

    /// The page moves are in the copy, so the window closes once it is written; with no file written it stays.
    @Test(arguments: [true, false])
    func aSavedCopyThatHoldsEveryEditClosesTheWindow(written: Bool) async throws {
        let note = try Note()
        try await note.movePages(1)
        (note.answer, note.saves) = (.saveCopy, written)
        let shown = note.editor.heldCopy
        try await note.close()
        #expect(note.saved == (written ? [shown] : []) && note.owner.closed == (written ? 1 : 0))
    }

    /// The copy does not hold the open text box yet (#887), so closing would lose it.
    @Test func aSavedCopyThatLeavesWorkOutKeepsTheWindow() async throws {
        let note = try Note()
        note.type("Tomatoes")
        note.answer = .saveCopy
        try await note.close()
        #expect(note.saved.count == 1 && note.owner.closed == 0 && note.viewer.textDraft?.text == "Tomatoes")
    }

    /// The question said that the window stays, so it stays, even when the rest is gone by the answer.
    @Test func aCopyKeepsWhatTheQuestionSaid() async throws {
        let note = try Note()
        note.type("Tomatoes")
        try await note.closing().ask = { _, _, _ in
            note.viewer.textDraft = nil
            return .saveCopy
        }
        note.window.performClose(nil)
        #expect(try await note.window.until { note.saved.count == 1 })
        for _ in 0..<20 { await Task.yield() }
        #expect(note.owner.closed == 0)
    }

    /// SwiftUI's own window delegate keeps hearing what it answers, and gets its window back.
    @Test func everyOtherCallStillReachesTheWindowsOwnDelegate() async throws {
        let note = try Note()
        _ = try await note.closing()
        let before = note.owner.resized
        note.window.setContentSize(CGSize(width: 900, height: 700))
        #expect(note.owner.resized > before)
        note.window.contentView = nil
        #expect(note.window.delegate === note.owner)
    }

    private func quit(_ notes: [Note], _ answer: ClosingQuestion.Answer = .cancel) -> (
        may: Bool, asked: [(work: UnsentWork, notes: UnsentNotes)]
    ) {
        let quit = ClosingQuestion.Quit()
        var asked: [(work: UnsentWork, notes: UnsentNotes)] = []
        quit.windows = { notes.map(\.window) }
        quit.ask = { work, notes, _ in
            asked.append((work, notes))
            return answer
        }
        return (quit.mayQuit(), asked)
    }

    @Test func quittingAsksOnceForEveryNoteTogether() async throws {
        let (garden, recipes, done) = (try Note("Garden"), try Note("Recipes"), try Note("Done"))
        for note in [garden, recipes, done] { _ = try await note.closing() }
        #expect(quit([garden, recipes, done]).asked.isEmpty && quit([garden, recipes, done]).may)

        try await garden.movePages(2)
        recipes.type("Bread")
        let cancelled = quit([garden, recipes, done])
        #expect(!cancelled.may && cancelled.asked.map(\.work.count) == [3])
        #expect(cancelled.asked.first?.notes == UnsentNotes(names: ["Garden", "Recipes"]))
        #expect(garden.editor.pending.count == 2 && recipes.viewer.textDraft?.text == "Bread")
        #expect(garden.asked.isEmpty && recipes.asked.isEmpty)

        #expect(quit([garden, recipes, done], .discard).may)
    }

    /// Every note's copy is offered; the app quits only when each was written and holds everything.
    @Test func quittingWithCopiesStaysWhileOneLeavesWorkOut() async throws {
        let (garden, recipes) = (try Note("Garden"), try Note("Recipes"))
        for note in [garden, recipes] { _ = try await note.closing() }
        try await garden.movePages(1)
        #expect(quit([garden, recipes], .saveCopy).may && garden.saved.count == 1 && recipes.saved.isEmpty)
        recipes.type("Bread")
        #expect(!quit([garden, recipes], .saveCopy).may && recipes.saved.count == 1)
        garden.saves = false
        #expect(!quit([garden, recipes], .saveCopy).may && recipes.saved.count == 1)
    }

    /// A closed window stays in the app's list for a while; its edits were already answered for.
    @Test func aClosedWindowNoLongerCounts() async throws {
        let note = try Note()
        try await note.movePages(1)
        note.answer = .discard
        try await note.close()
        #expect(quit([note]).may)
    }

    /// Return and Escape both pick Cancel, and only Discard is marked destructive.
    @Test(arguments: ["\r", "\u{1B}"])
    func returnAndEscapePickCancel(key: String) throws {
        let alert = ClosingQuestion.alert(UnsentWork(edits: 3))
        #expect(alert.buttons.map(\.title) == ["Cancel", "Save a Copy…", "Discard 3 Edits"])
        #expect(alert.buttons.map(\.hasDestructiveAction) == [false, false, true])
        let pressed = Pressed()
        for button in alert.buttons {
            (button.target, button.action) = (pressed, #selector(Pressed.press))
        }
        let event = try #require(
            NSEvent.keyEvent(
                with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0,
                windowNumber: alert.window.windowNumber, context: nil, characters: key,
                charactersIgnoringModifiers: key, isARepeat: false, keyCode: key == "\r" ? 36 : 53))
        #expect(alert.window.performKeyEquivalent(with: event))
        #expect(pressed.titles == ["Cancel"])
    }

    @MainActor private final class Pressed: NSObject {
        var titles: [String] = []
        @objc func press(_ sender: NSButton) { titles.append(sender.title) }
    }

    /// The message never claims that a copy holds what it leaves out (#887), nor that one can be sent (#504).
    @Test func theMessageSaysWhatACopyHolds() {
        let whole = Copy.unsentMessage(UnsentWork(edits: 3), notes: nil)
        #expect(
            whole == "A saved copy keeps the edits, but you cannot send the copy to the tablet later. "
                + "Discarding cannot be undone.")
        let part = Copy.unsentMessage(UnsentWork(edits: 3, leftOutOfCopy: 1), notes: nil)
        #expect(part.hasPrefix("A saved copy does not include 1 of them"))
        let two = UnsentNotes(names: ["Garden", "Recipes"])
        let none = Copy.unsentMessage(UnsentWork(edits: 2, leftOutOfCopy: 2), notes: two)
        #expect(
            none == "They are in 2 notes: “Garden” and “Recipes”.\n\nInk Pages asks where to save a copy of each "
                + "note. The copies do not include the edits. Ink Pages stays open after you save the copies. "
                + "Discarding cannot be undone.")
        // «them» would name the edits as well as the copies, so the sentence names the copies.
        let some = Copy.unsentMessage(UnsentWork(edits: 3, leftOutOfCopy: 1), notes: two)
        #expect(some.contains("1 of the edits, and you cannot send the copies to the tablet later."))
        let all = Copy.unsentMessage(UnsentWork(edits: 3), notes: two)
        #expect(all.contains("The copies keep the edits, but you cannot send the copies to the tablet later."))
    }

    /// One draft alone is named as the one edit it is, not as a part of it.
    @Test func theMessageNamesALoneDraft() {
        let typed = TextDraft(page: 0, origin: .zero, width: 400, text: "Tomatoes", fontSize: 40)
        #expect(
            Copy.unsentMessage(UnsentWork(edits: 0, textBox: typed), notes: nil).hasPrefix("It is an open text box."))
        #expect(
            Copy.unsentMessage(UnsentWork(edits: 0, picture: true), notes: nil)
                .hasPrefix("It is an image that is not inserted yet."))
        #expect(
            Copy.unsentMessage(UnsentWork(edits: 2, textBox: typed), notes: nil).hasPrefix("One is an open text box."))
    }

    /// However many notes are open, the question names three; it says which one to check on the tablet.
    @Test func theMessageNamesThreeNotesAndTheOneToCheck() {
        let notes = UnsentNotes(names: ["Garden", "Recipes", "Travel", "Books", "Music"], inDoubt: ["Books"])
        let message = Copy.unsentMessage(UnsentWork(edits: 5, inDoubt: 1), notes: notes)
        #expect(message.hasPrefix("They are in 5 notes: “Garden”, “Recipes”, “Travel”, and 2 more."))
        #expect(message.contains("The tablet may already have one edit. Check “Books” there."))
    }
}

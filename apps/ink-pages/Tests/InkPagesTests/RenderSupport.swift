import AppKit
import Foundation
import InkPagesKit
import Testing

@testable import InkPages
@testable import NoteFormat

/// A stand-in tablet no render writes a whole note to: the three steps of `NoteDestination` fail with
/// its one `failure`.
protocol UnwrittenTablet: TabletWriting {
    var failure: InkctlFailure { get }
}

extension UnwrittenTablet {
    func stage(_ local: URL, for note: String) async throws(InkctlFailure) -> String { throw failure }
    func swap(_ note: String, part: String, replacing: String?) async throws(InkctlFailure) -> Bool { throw failure }
    func discard(for note: String) async throws(InkctlFailure) { throw failure }
}

// The stand-in tablets and the alert drawing of the render tests, kept apart so RenderTests.swift
// holds the tests that `make renders` lists.
extension RenderTests {
    /// The note's thumbnails and page `page` drawn, as a window that shows that page draws them.
    static func drawn(_ note: NoteFile, page: Int) async -> PageImages {
        let pages = PageImages(note: note)
        for index in pages.note.pages.indices {
            await pages.loadThumbnail(index, scale: 1)
        }
        await pages.loadPage(page)
        return pages
    }

    /// A tablet's template list as `inkctl note templates` gives it: system templates and a custom one.
    static let tabletTemplates: [PageTemplateChoice] = [
        .system("style_white"), .system("style_5mm_grid"), .system("style_8mm_ruled_line"), .system("style_5mm_dots"),
        .custom(name: "Week plan", path: "/storage/emulated/0/MyStyle/Week plan.png"),
    ]

    /// A tablet that never answers in a render's time, so an edit stays on its way. A sending state
    /// passes `pullWaits`: the first send reads the tablet's note first (#317), and a pull that fails
    /// at once takes the edit back before the render, which then shows the refusal (#476).
    final class SlowTablet: UnwrittenTablet {
        let failure = InkctlFailure.cancelled
        /// A pull that waits too, so an edit stays on its way while a render waits for its drawing.
        let pullWaits: Bool

        init(pullWaits: Bool = false) { self.pullWaits = pullWaits }

        func openNote(waking: Bool) async throws(InkctlFailure) -> OpenNote { .noNote }

        func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer {
            // timing-independent: a stand-in for a tablet that has not answered yet; no result waits on it.
            try? await Task.sleep(for: .seconds(3600))
            throw .cancelled
        }
        func result(of edit: EditKey) async throws(InkctlFailure) -> EditState { throw .cancelled }
        func pull(_ note: String, to destination: URL) async throws(InkctlFailure) {
            // timing-independent: a stand-in for a tablet that has not answered yet; no result waits on it.
            if pullWaits { try? await Task.sleep(for: .seconds(3600)) }
            throw .cancelled
        }
        func templates() async throws(InkctlFailure) -> [PageTemplateChoice] { [] }
    }

    /// A tablet that cannot be reached, as with the cable out: every call fails at once (#520).
    final class AwayTablet: UnwrittenTablet {
        let failure = InkctlFailure.notConnected("no tablet answers on USB or Wi-Fi")
        func openNote(waking: Bool) async throws(InkctlFailure) -> OpenNote { throw failure }
        func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer { throw failure }
        func result(of edit: EditKey) async throws(InkctlFailure) -> EditState { throw failure }
        func pull(_ note: String, to destination: URL) async throws(InkctlFailure) { throw failure }
        func templates() async throws(InkctlFailure) -> [PageTemplateChoice] { throw failure }
    }

    /// A tablet with Import & Export turned off: the note is read, every edit is refused (#695).
    final class HelperOffTablet: UnwrittenTablet {
        let failure = InkctlFailure.helperOff
        let note: URL
        init(note: URL) { self.note = note }
        func openNote(waking: Bool) async throws(InkctlFailure) -> OpenNote { throw .helperOff }
        func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer { throw .helperOff }
        func result(of edit: EditKey) async throws(InkctlFailure) -> EditState { throw .helperOff }
        func pull(_ note: String, to destination: URL) async throws(InkctlFailure) {
            do {
                try FileManager.default.copyItem(at: self.note, to: destination)
            } catch {
                throw .failed(error.localizedDescription)
            }
        }
        func templates() async throws(InkctlFailure) -> [PageTemplateChoice] { throw .helperOff }
    }

    /// A tablet with the note open on it: the note is read, and a page move waits until the note is
    /// closed there; `asleep`, the tablet sleeps with it on screen (#316).
    final class NoteOpenTablet: UnwrittenTablet {
        let failure = InkctlFailure.cancelled
        let note: URL
        let open: String
        let asleep: Bool
        init(note: URL, open: String, asleep: Bool = false) {
            self.note = note
            self.open = open
            self.asleep = asleep
        }
        func openNote(waking: Bool) async throws(InkctlFailure) -> OpenNote { asleep ? .asleep : .note(open) }
        func edit(note: String, operations: URL) async throws(InkctlFailure) -> EditAnswer {
            EditAnswer(openNote: open)
        }
        func result(of edit: EditKey) async throws(InkctlFailure) -> EditState { .neverStarted }
        func pull(_ note: String, to destination: URL) async throws(InkctlFailure) {
            do {
                try FileManager.default.copyItem(at: self.note, to: destination)
            } catch {
                throw .failed(error.localizedDescription)
            }
        }
        func templates() async throws(InkctlFailure) -> [PageTemplateChoice] { [] }
    }

    /// Asks a sleeping `NoteOpenTablet` again, as the watch does, until the notice says it sleeps.
    static func askAsleep(_ editor: EditSession) async throws {
        editor.tabletBack()
        for _ in 0..<6000 where editor.hold != .tabletAsleep {
            // timing-independent: a poll on the editor's state with a deadline; the expectation below fails a hang.
            try await Task.sleep(for: .milliseconds(10))
        }
        #expect(editor.hold == .tabletAsleep)
    }

    /// The system's alert with the confirmation's words, as SwiftUI's `alert` shows them, drawn off
    /// screen: the panel is laid out and cached, never ordered in. The test process has no app
    /// icon, so the alert shows the system's generic one.
    static func alertImage(title: String, message: String, buttons: [String], dark: Bool) throws -> NSImage {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        for button in buttons { alert.addButton(withTitle: button) }
        alert.buttons.first?.hasDestructiveAction = true
        return try image(of: alert, dark: dark)
    }

    /// `alert` as it is drawn; its window never opens.
    static func image(of alert: NSAlert, dark: Bool) throws -> NSImage {
        alert.window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        alert.layout()
        guard let view = alert.window.contentView?.superview ?? alert.window.contentView,
            let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)
        else { throw CocoaError(.fileWriteUnknown) }
        view.cacheDisplay(in: view.bounds, to: bitmap)
        let image = NSImage(size: view.bounds.size)
        image.addRepresentation(bitmap)
        return image
    }
}

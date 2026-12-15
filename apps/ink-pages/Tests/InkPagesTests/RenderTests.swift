import AppKit
import Foundation
import InkPagesKit
import SwiftUI
import Testing

@testable import InkPages
@testable import NoteFormat

/// Renders every window state, light and dark, at the smallest, default and a large window size,
/// into $RENDER_EVIDENCE (`make renders`). Off screen: the window is never ordered in, keys nothing
/// and draws at backing scale 1 (swift-apps.md › Snapshot goldens). Skipped without the variable.
@MainActor
@Suite(.enabled(if: ProcessInfo.processInfo.environment["RENDER_EVIDENCE"] != nil))
final class RenderTests {
    static let sizes: [(name: String, size: CGSize)] = [
        ("small", CGSize(width: 640, height: 420)),
        ("default", CGSize(width: 1000, height: 720)),
        ("large", CGSize(width: 1600, height: 1100)),
    ]
    static let tabletSizes: [(name: String, size: CGSize)] = [
        ("small", CGSize(width: 480, height: 360)),
        ("default", CGSize(width: 560, height: 440)),
        ("large", CGSize(width: 900, height: 700)),
    ]

    /// The fake inkctl scripts and the copies a render makes, removed when the suite ends.
    let scratch = FileManager.default.temporaryDirectory.appending(path: "render-tests-\(UUID().uuidString)")

    init() { PageImages.rendering = true }

    deinit {
        PageImages.rendering = false
        try? FileManager.default.removeItem(at: scratch)
    }

    let folder = URL(
        filePath: ProcessInfo.processInfo.environment["RENDER_EVIDENCE"] ?? "/dev/null", directoryHint: .isDirectory)

    @Test func notebookStates() async throws {
        let note = try Fixtures.note("content.note")
        let drawn = PageImages(note: note)
        for index in note.pages.indices {
            await drawn.loadThumbnail(index, scale: 1)
        }
        await drawn.loadPage(1)
        // With its file, so the toolbar's Share stands enabled, as in a window opened from a file (#467).
        let file = Fixtures.folder.appending(path: "content.note")
        // With the note's words, as a window opened from a file has them, so the toolbar holds its find
        // field (#698).
        try await render("notebook", Self.sizes) {
            NotebookView(pages: drawn, page: 1, file: file).environment(NoteText(indexer: NoteIndexer()))
        }
        // Zoomed in, every page in one scroll at Zoom to Width and at the smallest step, and the
        // grid of every page with the current one selected (#319).
        for index in note.pages.indices {
            await drawn.loadPage(index)
            await drawn.loadThumbnail(index, .grid, scale: 1)
        }
        try await render("notebook-zoomed", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: PageViewer(zoom: .magnification(2)))
        }
        try await render("notebook-width", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: PageViewer(zoom: .fitWidth))
        }
        // The page list hidden: the zoom pop-up shows the whole percentage at every width (#694).
        try await render("notebook-width-no-pages", Self.sizes) {
            NotebookView(pages: drawn, page: 1, columns: .detailOnly, viewer: PageViewer(zoom: .fitWidth))
        }
        try await render("notebook-scroll", Self.sizes) {
            NotebookView(pages: drawn, viewer: PageViewer(zoom: .magnification(PageZoom.steps[0])))
        }
        try await render("notebook-grid", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: PageViewer(layout: .grid))
        }
        // A selection: every element of page 1, a text box and a picture, framed with handles; and
        // strokes of a landscape page selected under the pointer (#324).
        await drawn.loadElements(0)
        let all = PageViewer()
        all.selection.selectAll(Set((drawn.selectable(0) ?? []).map(\.id)), page: 0)
        try await render("selection", Self.sizes) { NotebookView(pages: drawn, viewer: all) }
        let strokes = PageImages(note: try Fixtures.note("landscape-tablet.note"))
        await strokes.loadPage(0)
        await strokes.loadThumbnail(0, scale: 1)
        await strokes.loadElements(0)
        let some = PageViewer()
        let found = HitTest.rectangle(
            CGRect(x: 290, y: 290, width: 300, height: 130), in: strokes.selectable(0) ?? [])
        some.selection.take(found, page: 0, adding: false)
        try await render("selection-landscape", Self.sizes) { NotebookView(pages: strokes, viewer: some) }
        // A note opened from the tablet carries its sync line in each state (#315); the renders
        // never start the watch, so nothing reaches the tablet.
        let stamp = NoteStamp(bytes: 377_142, modified: "2026-11-26T09:10:01+01:00")
        var offline = NoteWatch()
        offline.failed(.notConnected("no tablet answers on USB or Wi-Fi"))
        var gone = NoteWatch()
        gone.failed(.notFound("Note/Garden.note is not on the tablet."))
        for (state, watch) in [
            ("syncing", NoteWatch()), ("synced", NoteWatch()), ("offline", offline), ("failed", gone),
        ] {
            try await render("sync-\(state)", Self.sizes) {
                // Synced 3 s before a fixed time, which the line counts from: «3 s», however long the renders took.
                var shown = watch
                let now = Date()
                if state == "synced" { shown.pulled(stamp, at: now.addingTimeInterval(-3)) }
                let live = LiveNote(
                    tabletPath: "Note/Garden.note", local: scratch.appending(path: "Garden.note"),
                    inkctl: Inkctl(executable: nil, environment: [:]), watch: shown)
                live.watches = false
                return NotebookView(pages: drawn, live: live).environment(\.syncNow, now)
            }
        }
        // A landscape page draws wide and upright, its thumbnail too (#291).
        let landscape = try Fixtures.note("landscape.note")
        let wide = PageImages(note: landscape)
        for index in landscape.pages.indices {
            await wide.loadThumbnail(index, scale: 1)
        }
        await wide.loadPage(0)
        try await render("notebook-landscape", Self.sizes) { NotebookView(pages: wide) }
        // A landscape note's window opens wide, and its page fills it with no blank band (#291).
        let landscapeWindow = NotebookWindow(document: NoteDocument(data: try Fixtures.data("landscape.note")))
        try await render("notebook-landscape-window", [("opening", landscapeWindow.idealSize)]) {
            NotebookView(pages: wide)
        }
        // A page's template draws dark enough to see at every size, and one the reader cannot
        // draw carries its marker (#308).
        let templates = PageImages(note: try Fixtures.note("templates.note"))
        for index in templates.note.pages.indices {
            await templates.loadThumbnail(index, scale: 1)
        }
        await templates.loadPage(1)
        try await render("notebook-template", Self.sizes) { NotebookView(pages: templates, page: 1) }
        let damaged = PageImages(note: try Fixtures.damagedTemplateNote())
        await damaged.loadThumbnail(0, scale: 1)
        await damaged.loadPage(0)
        try await render("notebook-template-missing", Self.sizes) { NotebookView(pages: damaged) }
        // A page whose elements cannot be read names why, with its Copy Report button (#459).
        let unselectable = PageImages(note: try Fixtures.damagedElementsNote())
        await unselectable.loadThumbnail(0, scale: 1)
        await unselectable.loadPage(0)
        await unselectable.loadElements(0)
        try await render("notebook-elements-unreadable", Self.sizes) { NotebookView(pages: unselectable) }
        let loading = PageImages(note: note)
        loading.holdsDraws = true
        try await render("notebook-loading", Self.sizes) { NotebookView(pages: loading) }
        try await render("unreadable", Self.sizes) {
            NotebookWindow(document: NoteDocument(data: Data("not a note".utf8)))
        }
        try await render("turned-off", Self.sizes) {
            NotebookWindow(
                document: NoteDocument(data: Data()) { _ in
                    throw InternalFailure(
                        item: Registry.items[0], method: "readNote", copyKey: "turnedOff",
                        cause: ModuleOff(reason: "until 2026-12-31"))
                })
        }
        try await render("page-failed", Self.sizes) { StateView(.pageFailed("page 2: the layer bitmap ends early")) }
    }

    /// The notice while the tablet is away (#520), while Send & Insert is off (#695) and while the
    /// note is open on the tablet (#316): three edits drawn and waiting, with Save a Copy… and Drop Edits…. Nothing reaches a tablet.
    @Test func heldStates() async throws {
        try FileManager.default.createDirectory(at: scratch, withIntermediateDirectories: true)
        let copy = scratch.appending(path: "Held.note")
        try Fixtures.data("content.note").write(to: copy)
        let live = LiveNote(
            tabletPath: "Note/Held.note", local: copy, inkctl: Inkctl(executable: nil, environment: [:]))
        live.watches = false
        let onTablet = scratch.appending(path: "OnTablet.note")
        try Fixtures.data("content.note").write(to: onTablet)
        let tablets: [(String, any TabletWriting)] = [
            ("edit-held", AwayTablet()), ("edit-helper-off", HelperOffTablet(note: onTablet)),
            ("edit-note-open", NoteOpenTablet(note: onTablet, open: live.tabletPath)),
            ("edit-tablet-asleep", NoteOpenTablet(note: onTablet, open: live.tabletPath, asleep: true)),
        ]
        for (name, tablet) in tablets {
            try Fixtures.data("content.note").write(to: copy)
            let editor = EditSession(
                tabletPath: live.tabletPath, copy: copy, base: try Fixtures.note("content.note"), tablet: tablet,
                backups: NoteBackups(folder: scratch.appending(path: "\(name)-backups")))
            for _ in 0..<3 { editor.movePage(from: 0, to: 2) }
            for _ in 0..<6000 where !(editor.hold != nil && editor.pending.count == 3) {
                // timing-independent: a poll on the editor's state with a deadline; the expectation below fails a hang.
                try await Task.sleep(for: .milliseconds(10))
            }
            #expect(editor.hold != nil && editor.pending.count == 3)
            if (tablet as? NoteOpenTablet)?.asleep == true { try await Self.askAsleep(editor) }
            let pages = await Self.drawn(editor.shown, page: 2)
            try await render(name, Self.sizes) {
                NotebookView(pages: pages, page: 2, live: live, editor: editor)
            }
        }
    }

    /// The edits of a note from the tablet (#313, #314, #330): a page move drawn at once while it
    /// is on its way and the status line counting it; a refused edit's bar is in `refusalStates`.
    /// Nothing reaches a tablet: the watch never starts, and the tablet is a stand-in that never answers.
    @Test func editStates() async throws {
        try FileManager.default.createDirectory(at: scratch, withIntermediateDirectories: true)
        let copy = scratch.appending(path: "Garden.note")
        try Fixtures.data("content.note").write(to: copy)
        let live = LiveNote(
            tabletPath: "Note/Garden.note", local: copy, inkctl: Inkctl(executable: nil, environment: [:]))
        live.watches = false
        let editor = EditSession(
            tabletPath: live.tabletPath, copy: copy, base: try Fixtures.note("content.note"),
            tablet: SlowTablet(pullWaits: true), backups: NoteBackups(folder: scratch.appending(path: "Backups")))
        editor.movePage(from: 0, to: 2)
        let moved = await Self.drawn(editor.shown, page: 2)
        try await render("edit-sending", Self.sizes) {
            NotebookView(pages: moved, page: 2, live: live, editor: editor)
        }
        // Insert Page… and Delete Page… (#329): the sheet under the toolbar and the confirmation in
        // the middle of the window, each over the window they open from. A sheet and an alert are
        // windows of their own, so each is drawn on its own and set over the window's render.
        // The sheet while the tablet's list loads, with the tablet's list (system and custom), and
        // with the note's own templates when the tablet did not answer (#451).
        let front = editor.shown.pages[2].style
        let lists: [(String, EditSession.TemplateList)] = [
            ("insert-page-loading", .loading),
            ("insert-page", .tablet(TabletTemplates.ordered(Self.tabletTemplates, first: front))),
            (
                "insert-page-note-only",
                .noteOnly(
                    TabletTemplates.ordered(editor.noteTemplates, first: front),
                    reason: Copy.templatesCause(.notConnected("No tablet answered over USB or Wi-Fi.")))
            ),
            (
                "insert-page-no-template",
                .noteOnly([], reason: Copy.templatesCause(.notConnected("No tablet answered over USB or Wi-Fi.")))
            ),
        ]
        // Insert pressed while the list loads: its own progress (#531).
        for (name, list, waiting) in lists.map({ ($0.0, $0.1, false) }) + [("insert-page-waiting", .loading, true)] {
            editor.templateList = list
            try await render(name, Self.sizes) {
                ZStack(alignment: .top) {
                    NotebookView(pages: moved, page: 2, live: live, editor: editor)
                    InsertPageSheet(editor: editor, page: 2, loads: false, waiting: waiting) { _ in }
                        .background(.background, in: .rect(cornerRadius: 12))
                        .shadow(radius: 12)
                        .padding(.top, 52)
                }
            }
        }
        // One page, and two pages selected in the page list with Command-click.
        for (name, pages) in [("delete-page", [2]), ("delete-pages", [1, 2])] {
            for dark in [false, true] {
                let alert = try Self.alertImage(
                    title: Copy.deletePagesTitle(pages), message: Copy.deletePagesMessage(pages),
                    buttons: [Copy.delete, Copy.cancel], dark: dark)
                for (sizeName, size) in Self.sizes {
                    let png = try await OffscreenWindow.png(
                        of: AnyView(
                            ZStack {
                                NotebookView(pages: moved, page: 2, live: live, editor: editor, picked: Set(pages))
                                // The alert's panel draws its material behind it on screen only.
                                Image(nsImage: alert)
                                    .background(.regularMaterial, in: .rect(cornerRadius: 16))
                                    .shadow(radius: 12)
                            }), size: size, dark: dark)
                    try png.write(to: folder.appending(path: "\(name)-\(dark ? "dark" : "light")-\(sizeName).png"))
                }
            }
        }
    }

    /// A copy of `content.note` opened as if from the tablet, named `name`: its edits never reach a
    /// tablet, as the watch never starts and the tablet never answers; every thumbnail drawn.
    func tabletNote(
        _ name: String, pullWaits: Bool = false, fixture: String = "content.note", macWriter: InternalFailure? = nil
    ) async throws -> (LiveNote, EditSession, PageImages) {
        try FileManager.default.createDirectory(at: scratch, withIntermediateDirectories: true)
        let copy = scratch.appending(path: "\(name).note")
        try Fixtures.data(fixture).write(to: copy)
        let note = try Fixtures.note(fixture)
        let live = LiveNote(
            tabletPath: "Note/\(name).note", local: copy, inkctl: Inkctl(executable: nil, environment: [:]))
        live.watches = false
        let editor = EditSession(
            tabletPath: live.tabletPath, copy: copy, base: note, tablet: SlowTablet(pullWaits: pullWaits),
            backups: NoteBackups(folder: scratch.appending(path: "\(name)Backups")), macWriter: macWriter)
        let drawn = PageImages(note: note)
        for index in note.pages.indices {
            await drawn.loadThumbnail(index, scale: 1)
        }
        return (live, editor, drawn)
    }

    /// Edit Text Box (#264, #509): a text box made on the tablet opened in place, with its text and
    /// font size, and the edit on its way, drawn at once as the template and the new text.
    @Test func editTextStates() async throws {
        let (live, editor, drawn) = try await tabletNote("EditedText", pullWaits: true)
        await drawn.loadPage(0)
        await drawn.loadElements(0)
        let item = try #require(drawn.selectable(0)?.first { $0.isArea && !$0.isPicture })
        let draft = try #require(editor.textDraft([item], page: 0))
        let viewer = PageViewer()
        viewer.textDraft = draft
        try await render("edit-text", Self.sizes) {
            NotebookView(pages: drawn, page: 0, viewer: viewer, live: live, editor: editor)
        }
        let element = try #require(draft.editing)
        editor.editText(page: 0, element: element, text: "Edited on the Mac\nSecond line", fontSize: 48)
        // The lift draws the whole page twice off the main actor: over 5 s on a loaded Mac, so the
        // deadline is a minute, as the move's (#649).
        for _ in 0..<6000 where editor.deletions(on: 0).isEmpty {
            // timing-independent: a poll on the lift with a deadline; the expectation fails a hang.
            try? await Task.sleep(for: .milliseconds(10))
        }
        #expect(editor.deletions(on: 0).count == 1)
        try await render("edit-text-sending", Self.sizes) {
            NotebookView(pages: drawn, page: 0, live: live, editor: editor)
        }
    }

    /// Insert › Shape (#350): the bar while a shape waits for its drag, and every shape on its way to
    /// the tablet, drawn at once in black over the page.
    @Test func shapeStates() async throws {
        let (live, editor, drawn) = try await tabletNote("Shapes", pullWaits: true)
        await drawn.loadPage(0)
        let viewer = PageViewer()
        viewer.shapeTool = .rectangle
        try await render("insert-shape-armed", Self.sizes) {
            NotebookView(pages: drawn, page: 0, viewer: viewer, live: live, editor: editor)
        }
        viewer.shapeTool = nil
        let size = editor.pageSize(0)
        let page = CGSize(width: size.width, height: size.height)
        // Four to a row above the fixture's ink, so each shape shows whole.
        for (step, kind) in ShapeKind.allCases.enumerated() {
            let left = CGFloat(80 + step % 4 * 320)
            let top = CGFloat(280 + step / 4 * 280)
            editor.insertShape(
                page: 0,
                shape: ShapeDrawing.shape(
                    kind, from: CGPoint(x: left, y: top), to: CGPoint(x: left + 260, y: top + 220), constrained: false,
                    page: page))
        }
        try await render("insert-shape-sending", Self.sizes) {
            NotebookView(pages: drawn, page: 0, viewer: viewer, live: live, editor: editor)
        }
    }

    /// A selection moved on a note from the tablet (#325): drawn at once at its new place from its
    /// lifted ink, its frame with it, and the template where it was, while the move is on its way.
    @Test func moveStates() async throws {
        let (live, editor, drawn, items) = try await tabletPage("Moved")
        let note = drawn.note
        let copy = editor.copy
        let viewer = PageViewer()
        viewer.selection.selectAll(Set(items.map(\.id)), page: 0)
        let move = ElementMove(page: 0, elements: items.map(MovedElement.init), dx: -300, dy: 500)
        let lifted = await LiftedInk.make(note, page: 0, items: items)
        // The selection holds a picture: it moves as a new file, made before the move is drawn (#326).
        editor.pictureFolder = { self.scratch }
        editor.moveElements(move, lifted: lifted)
        for _ in 0..<6000 where editor.liftedChanges(on: 0).isEmpty {
            // timing-independent: a poll on the picture's file with a deadline; the render is checked by eye.
            try? await Task.sleep(for: .milliseconds(10))
        }
        try await render("move-sending", Self.sizes) {
            NotebookView(pages: drawn, viewer: viewer, live: live, editor: editor)
        }
        // An editor of the same note on a tablet that never answers, its pictures in the scratch.
        let slowEditor = { (backups: String) -> EditSession in
            let made = EditSession(
                tabletPath: live.tabletPath, copy: copy, base: note, tablet: SlowTablet(pullWaits: true),
                backups: NoteBackups(folder: self.scratch.appending(path: backups)))
            made.pictureFolder = { self.scratch }
            return made
        }
        // A deleted selection on its way (#327): the template where it was, nothing selected.
        let deleting = slowEditor("DeleteBackups")
        deleting.deleteElements(page: 0, elements: items.map(MovedElement.init))
        for _ in 0..<500 where deleting.deletions(on: 0).isEmpty {
            // timing-independent: a poll on the lift with a deadline; the render is checked by eye.
            try? await Task.sleep(for: .milliseconds(10))
        }
        try await render("delete-sending", Self.sizes) {
            NotebookView(pages: drawn, live: live, editor: deleting)
        }
        // A picture turned right on its way (#326): drawn turned at once, framed with its resize
        // handles and the rotation knob.
        let turning = slowEditor("TurnBackups")
        let pictures = items.filter(\.isPicture)
        let picked = PageViewer()
        picked.selection.selectAll(Set(pictures.map(\.id)), page: 0)
        await turning.transform(pictures, page: 0) { .quarterTurn(page: 0, elements: $0, clockwise: true) }
        for _ in 0..<500 where turning.liftedChanges(on: 0).isEmpty {
            // timing-independent: a poll on the lift with a deadline; the render is checked by eye.
            try? await Task.sleep(for: .milliseconds(10))
        }
        try await render("rotate-sending", Self.sizes) {
            NotebookView(pages: drawn, viewer: picked, live: live, editor: turning)
        }
        // Crop mode on the picture (#355): the cut part dimmed, the kept box with its eight
        // handles, and the bar naming the size kept with Cancel and Crop.
        let cropping = PageViewer()
        cropping.selection.selectAll(Set(pictures.map(\.id)), page: 0)
        let cropEditor = slowEditor("CropBackups")
        let firstPicture = try #require(pictures.first)
        var crop = try #require(cropEditor.cropStart(firstPicture, page: 0))
        crop.drag(.topLeft, to: CGPoint(x: crop.box.minX + crop.box.width / 4, y: crop.box.minY + crop.box.height / 5))
        crop.drag(.right, to: CGPoint(x: crop.box.maxX - crop.box.width / 6, y: crop.box.midY))
        cropping.crop = crop
        try await render("crop-mode", Self.sizes) {
            NotebookView(pages: drawn, viewer: cropping, live: live, editor: cropEditor)
        }
        // Crop mode opened on a zoomed page (#651): the page scrolls, as little as needed, so the
        // picture, its handles and the bar are in the window; the bar first on a short window.
        let zoomed = PageViewer(zoom: .magnification(2))
        zoomed.selection.selectAll(Set(pictures.map(\.id)), page: 0)
        zoomed.crop = crop
        try await render("crop-mode-zoomed", Self.sizes) {
            NotebookView(pages: drawn, viewer: zoomed, live: live, editor: cropEditor)
        }
        // The picture inverted on its way: drawn at once as its new file, in Manta greys.
        let inverting = slowEditor("InvertBackups")
        await inverting.edit(pictures, page: 0, .invert)
        try await render("invert-sending", Self.sizes) {
            NotebookView(pages: drawn, viewer: picked, live: live, editor: inverting)
        }
        // The picture cropped on its way: its kept part at its place, the template where the rest was.
        let cropped = slowEditor("CroppedBackups")
        await cropped.edit(pictures, page: 0, .crop(crop.kept))
        try await render("crop-sending", Self.sizes) {
            NotebookView(pages: drawn, live: live, editor: cropped)
        }
    }

    /// Inserting a picture (#264, #511): placed on the page with its handles and its bar, at its
    /// default, smallest and largest width, and a picture and a text box drawn at once while on their
    /// way.
    @Test func insertStates() async throws {
        let (live, editor, drawn) = try await tabletNote("Inserted", pullWaits: true)
        await drawn.loadPage(1)
        // A colour gradient, shown in the tablet's greys.
        let context = try #require(
            CGContext(
                data: nil, width: 480, height: 320, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        for band in 0..<6 {
            context.setFillColor(red: CGFloat(band) / 5, green: 0.3, blue: 1 - CGFloat(band) / 5, alpha: 1)
            context.fill(CGRect(x: band * 80, y: 0, width: 80, height: 320))
        }
        let picture = try PictureImport.make(try #require(context.makeImage()), folder: scratch)
        let viewer = PageViewer()
        viewer.placePicture(picture, page: 1, centre: CGPoint(x: 960, y: 900), editor: editor)
        try await render("insert-picture", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
        let placed = CGSize(width: editor.pageSize(1).width, height: editor.pageSize(1).height)
        // Read, then written: one statement doing both is an overlapping access to the viewer.
        let smallest = try #require(viewer.pictureDraft?.draft).resized(.bottomRight, to: .zero, pageSize: placed)
        viewer.pictureDraft?.draft = smallest
        try await render("insert-picture-smallest", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
        // Moved to the page's top left first, so the largest size spans the page's width.
        let largest = try #require(viewer.pictureDraft?.draft)
            .moved(dx: -placed.width, dy: -placed.height, pageSize: placed)
            .resized(.bottomRight, to: CGPoint(x: placed.width, y: placed.height), pageSize: placed)
        viewer.pictureDraft?.draft = largest
        try await render("insert-picture-largest", Self.sizes) {
            NotebookView(pages: drawn, page: 1, viewer: viewer, live: live, editor: editor)
        }
        viewer.cancelPicture()
        let size = editor.pageSize(1)
        let page = CGSize(width: size.width, height: size.height)
        editor.insertPicture(
            page: 1, file: picture.file,
            rect: PicturePlacement.box(
                pixels: CGSize(width: 480, height: 320), centredOn: CGPoint(x: 960, y: 700), page: page),
            image: picture.image)
        editor.insertText(
            page: 1, text: "Shopping\nPaper, ink, tea",
            rect: TextBoxPlacement.box(lines: 2, fontSize: 60, centredOn: CGPoint(x: 960, y: 1500), page: page),
            fontSize: 60)
        try await render("insert-sending", Self.sizes) {
            NotebookView(pages: drawn, page: 1, live: live, editor: editor)
        }
    }

    /// Find in Note with matches, with none, narrowed to the Headings and to absent Stars (#359),
    /// and while the handwriting is read (#322), and the Headings sidebar with its outline and empty
    /// (#331). The note is `content.note` with typed words drawn in and two Headings added; Vision
    /// reads the words, as in the app.
    @Test func textStates() async throws {
        let note = try Self.noteWithText()
        // The Headings read, so the «headings» render shows the outline, not the failure state.
        #expect(try note.headings().map(\.level) == [1, 2])
        let drawn = PageImages(note: note)
        for index in note.pages.indices {
            await drawn.loadThumbnail(index, scale: 1)
            await drawn.loadPage(index)
        }
        let store = scratch.appending(path: "Index")
        let read = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: store), recognizer: VisionRecognizer(preferred: ["en-US"]))
        )
        await read.indexer.run(note: note)
        read.showFind()
        read.query = "harvest"
        try await render("find-matches", Self.sizes) { NotebookView(pages: drawn).environment(read) }
        let none = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: store), recognizer: VisionRecognizer(preferred: ["en-US"]))
        )
        await none.indexer.run(note: note)
        none.showFind()
        none.query = "orchard"
        try await render("find-none", Self.sizes) { NotebookView(pages: drawn).environment(none) }
        // Narrowed to the Headings: only the «Harvest plan» Heading's word of the three (#359).
        let scoped = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: store), recognizer: VisionRecognizer(preferred: ["en-US"]))
        )
        await scoped.run(note: note)
        scoped.showFind()
        scoped.query = "harvest"
        scoped.scope = .headings
        try await render("find-headings", Self.sizes) { NotebookView(pages: drawn).environment(scoped) }
        // A scope the note holds nothing of says so: this note has no five-star mark.
        scoped.scope = .stars
        try await render("find-stars-none", Self.sizes) { NotebookView(pages: drawn).environment(scoped) }
        let reading = NoteText(indexer: NoteIndexer(store: NoteIndexStore(root: store)))
        reading.showFind()
        reading.query = "harvest"
        try await render("find-reading", Self.sizes) { NotebookView(pages: drawn).environment(reading) }
        let outline = NoteText(
            indexer: NoteIndexer(store: NoteIndexStore(root: store), recognizer: VisionRecognizer(preferred: ["en-US"]))
        )
        await outline.indexer.run(note: note)
        try await render("headings", Self.sizes) {
            NotebookView(pages: drawn, sidebar: .headings).environment(outline)
        }
        let plain = PageImages(note: try Fixtures.note("content.note"))
        await plain.loadPage(0)
        try await render("headings-empty", Self.sizes) {
            NotebookView(pages: plain, sidebar: .headings).environment(none)
        }
    }

    /// `content.note` with typed words on pages 1 and 3, and two Headings: one over the words on
    /// page 1, at level 1, and one on page 4 with only its handwriting, at level 2.
    static func noteWithText() throws -> NoteFile {
        var note = try Fixtures.note("content.note")
        let title = PageRect(x: 200, y: 300, width: 1300, height: 160)
        note = try NoteFile(
            bytes: try NoteWriter.drawText(note, page: 0, text: "Harvest plan", in: title, fontSize: 110))
        note = try NoteFile(
            bytes: try NoteWriter.drawText(
                note, page: 0, text: "Spring harvest notes", in: PageRect(x: 200, y: 700, width: 1500, height: 140),
                fontSize: 90))
        note = try NoteFile(
            bytes: try NoteWriter.drawText(
                note, page: 2, text: "Harvest day", in: PageRect(x: 200, y: 500, width: 1300, height: 140), fontSize: 90
            ))
        var bytes = Array(note.bytes[..<NoteWriter.footerAddress(note)])
        var pairs = note.footer.pairs
        let seeds = PageRect(x: 200, y: 200, width: 700, height: 120)
        for (page, level, rect, words) in [(0, 1, title, "Harvest plan"), (3, 2, seeds, "Seed list")] {
            let coverage = NoteWriter.textCoverage(words, width: rect.width, height: rect.height, fontSize: 90)
            let pixels = coverage.map {
                $0 >= NoteWriter.halfCoverage ? RattaRLE.Grey.black : RattaRLE.Grey.transparent
            }
            let bitmap = bytes.count
            bytes += NoteWriter.lengthPrefixed(RattaRLE.encode(pixels, greyscale: note.storesGreyscale))
            let box = "\(rect.x),\(rect.y),\(rect.width),\(rect.height)"
            let block = bytes.count
            bytes += NoteWriter.lengthPrefixed(
                NoteWriter.text([
                    .init(key: "TITLELEVEL", value: String(level)),
                    // The level is the style's place: a block without one reads as a failure (#359).
                    .init(key: "TITLESTYLE", value: Registry.NotefileFormatVersions.headingStyles[level - 1]),
                    .init(key: "TITLERECTORI", value: box),
                    .init(key: "TITLEBITMAP", value: String(bitmap)), .init(key: "TITLEPROTOCOL", value: "RATTA_RLE"),
                ]))
            pairs.append(
                .init(key: String(format: "TITLE_%04d%04d%04d", page + 1, rect.y, rect.x), value: String(block)))
        }
        return try NoteFile(bytes: try NoteWriter.withFooter(note, prefix: bytes, pairs: pairs))
    }

    @Test func tabletStates() async throws {
        let listing = """
            {"path": "/storage/emulated/0/Note", "entries": [
              {"name": "Meetings", "type": "dir", "bytes": 3452, "modified": "2026-11-10T00:13:47+01:00"},
              {"name": "Sample notebook.note", "type": "file", "bytes": 482113, "modified": "2026-11-10T00:13:47+01:00"},
              {"name": "Shopping list.note", "type": "file", "bytes": 91022, "modified": "2026-11-10T00:13:47+01:00"}
            ]}
            """
        let cases: [(String, String)] = [
            ("tablet-list", "echo '\(listing)'"),
            ("tablet-empty", #"echo '{"path": "/storage/emulated/0/Note", "entries": []}'"#),
            (
                "tablet-not-connected",
                #"echo '{"error": "unreachable", "message": "no tablet answers on USB or Wi-Fi"}'; exit 3"#
            ),
            ("tablet-failed", #"echo '{"error": "device_error", "message": "adb is not installed"}'; exit 1"#),
        ]
        for (name, script) in cases {
            let browser = TabletBrowser(inkctl: try fakeInkctl(script), copies: TabletCopyLocation(root: scratch))
            await browser.load()
            try await render(name, Self.tabletSizes) { tabletWindow(browser) }
        }
        let missing = TabletBrowser(
            inkctl: Inkctl(executable: nil, environment: [:]), copies: TabletCopyLocation(root: scratch))
        await missing.load()
        try await render("tablet-missing", Self.tabletSizes) { tabletWindow(missing) }
        // A folder gone from the tablet offers its enclosing folder; a failed copy names the copy.
        let tablet = try fakeInkctl(
            """
            case "$5" in
              Note) echo '\(listing)' ;;
              Note/Meetings) echo '{"error": "not_found", "message": "not found: Note/Meetings"}'; exit 4 ;;
              *) echo '{"error": "device_error", "message": "the cable was pulled during the copy"}'; exit 1 ;;
            esac
            """)
        let gone = TabletBrowser(inkctl: tablet, copies: TabletCopyLocation(root: scratch))
        await gone.load()
        if case .listed(let entries) = gone.phase, let meetings = entries.entries.first(where: \.isFolder) {
            _ = await gone.choose(meetings)
        }
        try await render("tablet-not-found", Self.tabletSizes) { tabletWindow(gone) }
        let failedCopy = TabletBrowser(inkctl: tablet, copies: TabletCopyLocation(root: scratch))
        await failedCopy.load()
        if case .listed(let entries) = failedCopy.phase, let note = entries.entries.first(where: { !$0.isFolder }) {
            _ = await failedCopy.choose(note)
        }
        try await render("tablet-copy-failed", Self.tabletSizes) { tabletWindow(failedCopy) }
        let copying = TabletBrowser(inkctl: tablet, copies: TabletCopyLocation(root: scratch))
        copying.phase = .copying("Sample notebook.note")
        try await render("tablet-copying", Self.tabletSizes) { tabletWindow(copying) }
        let loading = TabletBrowser(
            inkctl: Inkctl(executable: nil, environment: [:]), copies: TabletCopyLocation(root: scratch))
        try await render("tablet-loading", Self.tabletSizes) { tabletWindow(loading) }
    }

    private func fakeInkctl(_ script: String) throws -> Inkctl {
        let scripts = scratch.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: scripts, withIntermediateDirectories: true)
        let executable = scripts.appending(path: "inkctl")
        try "#!/bin/sh\n\(script)\n".write(to: executable, atomically: true, encoding: .utf8)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: executable.path())
        return Inkctl(executable: executable, environment: ["PATH": "/usr/bin:/bin"])
    }

    /// Draws `content` in both appearances at each size, as `<name>-<light|dark>-<size>.png`. A
    /// capture is kept once two fresh windows in a row draw the same (`OffscreenWindow.settled`, #472).
    func render(_ name: String, _ sizes: [(name: String, size: CGSize)], content: () -> some View) async throws {
        for (sizeName, size) in sizes {
            for dark in [false, true] {
                let label = "\(name)-\(dark ? "dark" : "light")-\(sizeName)"
                let capture = try await OffscreenWindow.settled(of: { AnyView(content()) }, size: size, dark: dark)
                try capture.png.write(to: folder.appending(path: "\(label).png"))
                if !capture.agreed {
                    unsettled.append(label)
                    try unsettled.joined(separator: "\n").appending("\n")
                        .write(to: folder.appending(path: "unsettled.txt"), atomically: true, encoding: .utf8)
                }
            }
        }
    }

    /// The renders whose two last captures never matched: `unsettled.txt` beside them names each.
    private var unsettled: [String] = []
}

/// A titled window that is never ordered in and draws at one pixel per point. Its capture leaves
/// out what the window server composites: a layer's compositing filter (SwiftUI's vibrant text on
/// the sidebar's glass, drawn dark on dark until `Tokens.sidebarText`, #420) and the scroll edge
/// effect under the toolbar. A selected sidebar row draws black in light mode for the same
/// reason; its number follows `Tokens.sidebarText(on:)` on screen. `AppearanceTests` checks the
/// page list's numbers in both appearances.
///
/// The scroll edge effect of the pages' `NSScrollView` (`PageScrollView`) is drawn as a flat white
/// band across the toolbar in both appearances, past the page's sides where only the window's
/// background lies under it, so a dark render of the continuous scroll hides the subtitle «Page 2 of
/// 4» (white on white). The grid, a SwiftUI scroll, draws the band dark with the subtitle legible.
/// Judge the subtitle of a dark notebook by a grid render, never by a scroll one (#652). The band is
/// the capture's alone: on screen, a dark 1000 x 720 window with a white page scrolled under the
/// toolbar keeps the band dark and «Page 2 of 4» legible (2026-12-02, #652, #472).
///
/// For the same reason the find bar's field under the toolbar of a narrow window, in the pages'
/// `safeAreaBar` with the vibrant dark appearance, draws as a blank white capsule in a dark capture
/// (`find-*-dark-small`). On screen, a dark 640 x 520 window during a find shows its query, magnifier,
/// clear button and «1 of 1» (2026-12-02, #482). Judge that field by a light render.
///
/// The Style inspector's column of a notebook window draws its cards white, with black text and dark
/// section titles, in a dark capture (`style-empty-dark-*` and the other `style-*` notebook renders),
/// and setting the app's appearance as well as the window's changed nothing: the column's material is
/// composited too. The panel drawn alone (`style-panel-*-dark-*`) shows dark cards with light titles,
/// and on screen a dark 1000 x 720 window with View › Show Style showed the same (2026-12-02, #696).
/// Judge the inspector's colours by a `style-panel` render. Likewise the page list, scrolled to a later
/// page, shows a thumbnail behind the Pages, Headings and Keywords picker in a capture
/// (`notebook-dark-small`, `edit-held-light-default`); on screen a dark 640-point window at page 4 of 4
/// ends the list's rows at the picker's lower edge, with nothing behind it (2026-12-02, #696).
///
/// Two runs of the renders differed in a loading wait that ended, a page caught before its resample, a
/// sync line's seconds and the toolbar's glass ([#472](https://github.com/martonpaulo/ink-tools/issues/472)),
/// so a render holds only what repeats: 326 renders, 30 differing before, 4 after, all in the toolbar.
/// A wait is drawn held (`PageImages.holdsDraws`), a page is caught once this window's draws, resamples
/// and decodes have ended (`PageImages.running`, at most 5 s, a draw an earlier window left running included,
/// #725), and the sync line reads «3 s» for a second.
///
/// A render's cost is its windows: each takes about 0.8 s to lay out and draw, and a window with a
/// toolbar is drawn at least twice (`settled`). A page one window drew stays drawn for the next
/// (`PageImages.keepsPages`), so a fresh window waits for no draw: `make renders` ran 926 s with the
/// pages dropped and 506-666 s with them kept, and the first windows of the process are three
/// throwaway ones (`warmUps`), as they draw a grey scroll edge band behind the toolbar.
///
/// What cannot be fixed here, the toolbar's Liquid Glass: it samples what the window server composites,
/// so about one window in 15 draws a capsule or the overflow button blank, whatever the wait. A state
/// can repeat in two fresh windows in a row, so `settled` (a capture of a window with a toolbar is kept
/// once a fresh window draws it again) lowers the chance and does not remove it. A render that never
/// repeats, or was still drawing after 5 s, is named in `unsettled.txt` beside the renders. Judge the
/// toolbar band (the top 52 points beside the sidebar) of no render by one run alone. The marks of
/// «find-matches» moved by a pixel between runs: a word's box is now on whole page pixels
/// (`VisionRecognizer.onPixelGrid`) and a mark on whole points (`FindMarks.mark`), and the sync line counts
/// from a fixed time (`syncNow`). A toolbar band that two fresh windows drew alike is not drawn twice again
/// (`verifiedBands`). Two full runs on one commit: 326 renders, none differing (one run 2 of 326 unsettled).
@MainActor
final class OffscreenWindow: NSWindow {
    override var backingScaleFactor: CGFloat { 1 }
    /// Controls draw their accent only with key appearance, and the test process is never active.
    /// shortcut: AppKit's unpublished `hasKeyAppearance` (Panoram's OffscreenWindow, macOS 27); if it
    /// is renamed the renders show grey controls, so look for its successor then.
    @objc func hasKeyAppearance() -> Bool { true }

    /// No view takes focus, so a focus ring never differs between renders.
    override func makeFirstResponder(_ responder: NSResponder?) -> Bool {
        responder == nil || responder === self ? super.makeFirstResponder(responder) : false
    }

    /// One window's capture: whether it carries a toolbar of glass items, and whether nothing was
    /// still drawing, resampling or decoding when it was made.
    struct Capture {
        let png: Data
        let toolbar: Bool
        let quiet: Bool
        /// The window's top `bandPoints` rows, where the toolbar's glass is drawn.
        let band: Data
    }

    /// The height of the toolbar's band in points, with its scroll edge (the top 52 points, #472).
    private static let bandPoints = 52

    static func png(of view: AnyView, size: CGSize, dark: Bool) async throws -> Data {
        try await capture(of: view, size: size, dark: dark).png
    }

    /// Whether a window is being captured: one at a time, so the wait for `PageImages.running`
    /// counts this window's draws and no other test's (`PageImages.captureScope`).
    private static var capturing = false
    private static var warmedUp = false
    private static let warmUps = 3

    /// Runs `body` as the only capture in progress, so it may set `PageImages.captureScope`.
    static func exclusive<Result>(_ body: () async throws -> Result) async throws -> Result {
        while capturing {
            // timing-independent: a turn of the main actor for the capture in progress to end.
            try await Task.sleep(for: .milliseconds(10))
        }
        capturing = true
        defer { capturing = false }
        return try await body()
    }

    static func capture(of view: AnyView, size: CGSize, dark: Bool) async throws -> Capture {
        try await exclusive {
            if !warmedUp {
                // The first windows of a process draw a grey band behind the toolbar that later ones do
                // not: three throwaway windows of the first view go first, so no kept render is one of
                // them (#472).
                warmedUp = true
                for _ in 0..<warmUps {
                    PageImages.captureScope += 1
                    _ = try await captureNow(of: view, size: size, dark: dark)
                }
            }
            PageImages.captureScope += 1
            return try await captureNow(of: view, size: size, dark: dark)
        }
    }

    private static func captureNow(of view: AnyView, size: CGSize, dark: Bool) async throws -> Capture {
        let window = OffscreenWindow(
            contentRect: NSRect(origin: .zero, size: size),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        let hosting = NSHostingView(
            rootView: view.frame(width: size.width, height: size.height).environment(\.progressDelay, .zero)
        )
        hosting.sceneBridgingOptions = [.toolbars, .title]
        window.contentView = hosting
        window.setContentSize(size)
        let frame = window.contentView?.superview ?? hosting
        for _ in 0..<5 {
            frame.layoutSubtreeIfNeeded()
            // timing-independent: turns of the main actor for SwiftUI to lay out; the renders are checked by eye.
            try await Task.sleep(for: .milliseconds(20))
        }
        // Draws, resamples and decodes run off the main actor and land when they land, so a page was
        // caught half drawn under load (#472): wait until none of this window's runs, for five quiet turns in a row.
        var quiet = 0
        for _ in 0..<250 where quiet < 5 {
            // timing-independent: a turn of the main actor per check; the wait ends on PageImages.running, bounded at 5 s.
            try await Task.sleep(for: .milliseconds(20))
            quiet = PageImages.running(in: PageImages.captureScope) == 0 ? quiet + 1 : 0
        }
        guard let bitmap = frame.bitmapImageRepForCachingDisplay(in: frame.bounds) else {
            throw CocoaError(.fileWriteUnknown)
        }
        frame.cacheDisplay(in: frame.bounds, to: bitmap)
        guard let png = bitmap.representation(using: .png, properties: [:]) else { throw CocoaError(.fileWriteUnknown) }
        let toolbar = window.toolbar?.items.isEmpty == false
        let rows = min(bandPoints, bitmap.pixelsHigh)
        let band = bitmap.bitmapData.map { Data(bytes: $0, count: rows * bitmap.bytesPerRow) } ?? Data()
        window.close()
        return Capture(png: png, toolbar: toolbar, quiet: quiet >= 5, band: band)
    }

    /// The toolbar bands two fresh windows in a row drew alike, by size and appearance.
    private static var verifiedBands: [String: Set<Data>] = [:]

    /// Captures tried before a render is named unsettled.
    private static let attempts = 6

    /// The capture of a window with a toolbar that a fresh window draws again, with whether two in a
    /// row matched; a window with no toolbar is drawn once.
    static func settled(of make: () -> AnyView, size: CGSize, dark: Bool) async throws -> (png: Data, agreed: Bool) {
        var last = try await capture(of: make(), size: size, dark: dark)
        guard last.toolbar else { return (last.png, last.quiet) }
        // A band two fresh windows drew alike at this size and appearance is drawn right: a later
        // window with the same band needs no second window, which is where the time went (#472).
        let key = "\(size.width)x\(size.height)-\(dark)"
        if verifiedBands[key]?.contains(last.band) == true { return (last.png, last.quiet) }
        for _ in 1..<attempts {
            let next = try await capture(of: make(), size: size, dark: dark)
            if next.png == last.png {
                verifiedBands[key, default: []].insert(next.band)
                return (next.png, next.quiet)
            }
            last = next
        }
        return (last.png, false)
    }
}

extension RenderTests {
    /// A Revert to Backup on its way (#530): the status line counts it as a send, where it read the
    /// last sync until the watch's next look. Nothing reaches a tablet: the stand-in never answers.
    @Test func revertStates() async throws {
        try FileManager.default.createDirectory(at: scratch, withIntermediateDirectories: true)
        let copy = scratch.appending(path: "Revert.note")
        try Fixtures.data("content.note").write(to: copy)
        let backups = NoteBackups(folder: scratch.appending(path: "RevertBackups"))
        let backup = try backups.keep(copy, for: "Note/Revert.note")
        let live = LiveNote(
            tabletPath: "Note/Revert.note", local: copy, inkctl: Inkctl(executable: nil, environment: [:]))
        live.watches = false
        let editor = EditSession(
            tabletPath: live.tabletPath, copy: copy, base: try Fixtures.note("content.note"),
            tablet: SlowTablet(pullWaits: true), backups: backups)
        let reverting = Task { await editor.revert(to: backup) }
        defer { reverting.cancel() }
        for _ in 0..<6000 where !editor.restoring {
            // timing-independent: a poll on the editor's state with a deadline; the expectation below fails a hang.
            try await Task.sleep(for: .milliseconds(10))
        }
        #expect(editor.restoring && editor.sending == 1)
        let pages = await Self.drawn(editor.shown, page: 0)
        try await render("revert-sending", Self.sizes) {
            NotebookView(pages: pages, page: 0, live: live, editor: editor)
        }
    }
}

/// The image edits' previews (#357), beside the class for its length.
extension RenderTests {
    /// Remove Image Background and Straighten Image's preview over the window (#357): a tilted page
    /// on a dark ground, straightened, and a round subject on a ground of stripes, its ground removed.
    @Test func imageChangeStates() async throws {
        let (live, editor, drawn) = try await tabletNote("ImageChange")
        await drawn.loadPage(1)
        let (photo, corners) = try ImageVisionTests.tiltedPage(width: 800, height: 600)
        let page = try PictureImport.greys(of: photo)
        let straight = try #require(page.straightened(corners: corners))
        let size = 240
        let ground = PictureEdit(
            width: size, height: size,
            pixels: (0..<(size * size)).map { MantaGreys.levels[($0 % size / 12) % 2 == 0 ? 6 : 10] })
        let centre = Double(size) / 2
        let mask = (0..<(size * size)).map { index in
            hypot(Double(index % size) - centre, Double(index / size) - centre) < centre * 0.6
        }
        let subject = PictureEdit(
            width: size, height: size,
            pixels: zip(ground.pixels, mask).map { $1 ? MantaGreys.levels[2] : $0 })
        let cut = try #require(subject.masked(by: mask))
        let sheet = { (request: ImageChangeRequest) in
            ZStack(alignment: .top) {
                NotebookView(pages: drawn, page: 1, live: live, editor: editor)
                ImageChangePreview(editor: editor, request: request)
                    .background(.background, in: .rect(cornerRadius: 12))
                    .shadow(radius: 12)
                    .padding(.top, 52)
            }
        }
        let image = { (pixels: PictureEdit) in try #require(PictureImport.image(of: pixels)) }
        let straighten = ImageChangeRequest(
            page: 1, items: [], change: .straighten(corners: corners), before: try image(page),
            after: try image(straight))
        try await render("image-straighten-preview", Self.sizes) { sheet(straighten) }
        let background = ImageChangeRequest(
            page: 1, items: [], change: .removeBackground(mask: mask), before: try image(subject), after: try image(cut)
        )
        try await render("image-background-preview", Self.sizes) { sheet(background) }
        // While Vision looks, before the preview opens, the sync line names the wait.
        editor.imageFinding = .page
        try await render("image-finding", Self.sizes) {
            NotebookView(pages: drawn, page: 1, live: live, editor: editor)
        }
        editor.imageFinding = nil
    }

    /// Edit › Change Template… (#337): the sheet while the tablet's list loads and with it, over two
    /// pages selected in the page list, and the confirmation of a change that hides content and
    /// drops a PDF background, each over the window it opens from.
    @Test func templateChangeStates() async throws {
        let (live, editor, drawn) = try await tabletNote("Retemplated")
        await drawn.loadPage(1)
        let selected = [1, 2]
        let lists: [(String, EditSession.TemplateList)] = [
            ("change-template-loading", .loading),
            (
                "change-template",
                .tablet(TabletTemplates.ordered(Self.tabletTemplates, first: editor.shown.pages[1].style))
            ),
        ]
        for (name, list) in lists {
            editor.templateList = list
            try await render(name, Self.sizes) {
                ZStack(alignment: .top) {
                    NotebookView(pages: drawn, page: 1, live: live, editor: editor, picked: Set(selected))
                    ChangeTemplateSheet(editor: editor, selected: selected, loads: false)
                        .background(.background, in: .rect(cornerRadius: 12))
                        .shadow(radius: 12)
                        .padding(.top, 52)
                }
            }
        }
        for dark in [false, true] {
            let alert = try Self.alertImage(
                title: Copy.changeTemplateAskTitle(selected),
                message: Copy.changeTemplateWarning(hidden: [1], pdf: [2]),
                buttons: [Copy.changePages(selected), Copy.cancel], dark: dark)
            for (sizeName, size) in Self.sizes {
                let png = try await OffscreenWindow.png(
                    of: AnyView(
                        ZStack {
                            NotebookView(pages: drawn, page: 1, live: live, editor: editor, picked: Set(selected))
                            // The alert's panel draws its material behind it on screen only.
                            Image(nsImage: alert)
                                .background(.regularMaterial, in: .rect(cornerRadius: 16))
                                .shadow(radius: 12)
                        }), size: size, dark: dark)
                try png.write(
                    to: folder.appending(path: "change-template-ask-\(dark ? "dark" : "light")-\(sizeName).png"))
            }
        }
    }

    /// The Keywords sidebar (#346): a tablet-made note's keywords by page with an added keyword on
    /// its way, and a note from a file with none.
    @Test func keywordStates() async throws {
        let (live, editor, drawn) = try await tabletNote("Tagged", pullWaits: true, fixture: "keywords-tablet.note")
        await drawn.loadPage(1)
        #expect(editor.insertKeyword(page: 1, text: "garden"))
        try await render("keywords-adding", Self.sizes) {
            NotebookView(pages: drawn, page: 1, sidebar: .keywords, live: live, editor: editor)
        }
        let plain = PageImages(note: try Fixtures.note("content.note"))
        await plain.loadPage(0)
        try await render("keywords-empty", Self.sizes) { NotebookView(pages: plain, sidebar: .keywords) }
    }

    /// A selection copied and pasted under the pointer, on its way (#327): drawn at once where it
    /// lands, beside the elements it was copied from.
    @Test func pasteStates() async throws {
        let (live, editor, drawn, items) = try await tabletPage("Pasted")
        editor.pictureFolder = { self.scratch }
        let clipping = try #require(editor.clipping(records: Set(items.map(\.record)), page: 0))
        #expect(try editor.paste(clipping, page: 0, at: CGPoint(x: 1300, y: 2000)))
        try await render("paste-sending", Self.sizes) {
            NotebookView(pages: drawn, live: live, editor: editor)
        }
    }

    /// A selection made a Heading, on its way (#345): its band and ink drawn at once over it.
    @Test func headingStates() async throws {
        let (live, editor, drawn, items) = try await tabletPage("Titled")
        editor.pictureFolder = { self.scratch }
        #expect(editor.heading(items.filter { !$0.isPicture }, page: 0, level: 1))
        try await render("heading-sending", Self.sizes) {
            NotebookView(pages: drawn, live: live, editor: editor)
        }
    }
}

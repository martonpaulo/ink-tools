import AppKit
import InkPagesKit
import NoteFormat
import SwiftUI

/// The window of one open `.note`: its state, else the notebook (#262).
struct NotebookWindow: View {
    let document: NoteDocument
    /// Whether the page list shows when the window opens.
    var columns: NavigationSplitViewVisibility = .automatic
    /// How the window shows its pages: at Zoom to Width when it opens (#458).
    @State var viewer = PageViewer()
    /// The file's name without its extension, for the files a copy or a drag makes (#323).
    var name = ""
    @Environment(\.openDocument) private var openDocument
    @State private var dropFailure: String?
    /// The note's words, read in the background for Find in Note and Copy as Text (#321).
    @State private var text = NoteText(indexer: NoteIndexer())
    /// The watch of a note opened from the tablet (#315); nil for any other file.
    @State private var live: LiveNote?
    /// The edits of a note opened from the tablet (#313, #314); nil for any other file.
    @State var editor: EditSession?
    @Environment(\.documentConfiguration) private var configuration

    var body: some View {
        Group {
            switch document.content {
            case .unreadable(let reason):
                StateView(.unreadable(reason)) { OpenAnotherButton() }
            case .turnedOff(let sentence):
                StateView(.turnedOff(sentence)) { EmptyView() }
            case .note(let note) where note.pages.isEmpty:
                StateView(.noPages) { OpenAnotherButton() }
            case .note(let note):
                NotebookView(
                    pages: PageImages(note: note), columns: columns, viewer: viewer, live: live,
                    editor: editor, file: configuration?.fileURL)
            }
        }
        .environment(text)
        .background { ClosingGuard(editor: editor, viewer: viewer, name: name) }
        .onAppear {
            live = live ?? LiveNote.of(configuration?.fileURL)
            if editor == nil, case .note(let note) = document.content { editor = EditSession.of(live, note: note) }
        }
        .task {
            text.name = name
            if case .note(let note) = document.content { await text.run(note: note) }
        }
        .frame(
            minWidth: Self.minimum.width, idealWidth: idealSize.width,
            minHeight: Self.minimum.height, idealHeight: idealSize.height
        )
        // A `.note` dropped on the window opens in its own window, as on the Dock icon.
        .dropDestination(for: URL.self) { urls, _ in
            let notes = urls.filter { TabletListing.isNote($0.lastPathComponent) }
            for url in notes {
                Task {
                    do {
                        try await openDocument(at: url)
                    } catch {
                        dropFailure = Copy.cannotOpen(url.lastPathComponent, error.localizedDescription)
                    }
                }
            }
            return !notes.isEmpty
        }
        .alert(Copy.openFailedTitle, isPresented: .constant(dropFailure != nil), presenting: dropFailure) { _ in
            Button(Copy.ok) { dropFailure = nil }
        } message: { failure in
            Text(failure)
        }
    }
}

extension NotebookWindow {
    /// The smallest window, in points.
    static let minimum = CGSize(width: 640, height: 420)
    /// The smallest window that shows the page list, the pages and the Style inspector together: the
    /// inspector's column beside the smallest window's (#653). A window held narrower than what its
    /// page list, pages and inspector need traps in AppKit's layout on macOS 27.0.1 (one Update
    /// Constraints pass after another, until AppKit raises), so a narrower one folds the page list
    /// while Style shows and keeps its frame (`StyleRoom`, #655).
    static let minimumWithStyle = CGSize(width: minimum.width + StyleInspector.idealWidth, height: minimum.height)
    /// The window a portrait notebook, or a window with no page, opens at, in points.
    static let portrait = CGSize(width: 1000, height: 720)

    /// The size the window opens at: wide for a landscape first page, so the page fits with no
    /// blank band, as Preview opens a landscape PDF (#291). The app's window placement keeps it on
    /// the screen.
    var idealSize: CGSize {
        guard case .note(let note) = document.content, !note.pages.isEmpty else { return Self.portrait }
        return PageFit.window(
            firstPage: PageImages(note: note).size(of: 0), sidebar: NotebookView.sidebarWidth,
            margin: PageView.margin, portrait: Self.portrait)
    }
}

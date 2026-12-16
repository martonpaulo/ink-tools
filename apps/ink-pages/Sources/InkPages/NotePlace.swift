import InkPagesKit
import SwiftUI

/// Where the note of a window lives (#896): the window's subtitle says it, and it decides what an
/// edit attempt is told.
nonisolated enum NotePlace: Equatable {
    /// On the tablet: edits are sent to it.
    case tablet
    /// On the tablet, but no backup can be kept on this Mac, so no edit may start.
    case tabletReadOnly
    /// Moved or deleted on the tablet while its window was open.
    case gone
    /// A file on this Mac, which the app does not write yet.
    case mac

    /// - Parameter watch: the watch of a note opened from the tablet; nil for any other file.
    init(watch: SyncState?, hasEditor: Bool) {
        self =
            switch watch {
            case nil: .mac
            case .gone: .gone
            default: hasEditor ? .tablet : .tabletReadOnly
            }
    }

    var editable: Bool { self == .tablet }

    /// The window's subtitle: the place, then the page in view and the number of selected elements.
    func subtitle(page index: Int?, count: Int, selected: Int) -> String {
        guard let index else { return Copy.place(self) }
        let page = selected > 0 ? Copy.pageOfSelected(index + 1, count, selected) : Copy.pageOf(index + 1, count)
        return Copy.placeAndPage(Copy.place(self), page)
    }

    /// What an edit attempt on a note that takes none is told; nil when it takes edits. The gone
    /// note's own bar stands in the window already.
    var refusal: String? {
        switch self {
        case .tablet, .gone: nil
        case .mac: Copy.readOnlyOnMac
        case .tabletReadOnly: Copy.readOnlyNoBackup
        }
    }

    /// What the empty Headings list offers here.
    var noHeadingsNext: String { editable ? Copy.noHeadingsNext : next(onMac: Copy.noHeadingsReadOnly) }

    /// What the empty Keywords list offers here.
    var noKeywordsNext: String { editable ? Copy.noKeywordsNext : next(onMac: Copy.noKeywordsReadOnly) }

    private func next(onMac: String) -> String {
        switch self {
        case .tablet, .mac: onMac
        case .gone: Copy.notOnTablet
        case .tabletReadOnly: Copy.readOnlyNoBackup
        }
    }
}

extension EditSession? {
    /// Why the window's tools are off: no session takes edits of a file on this Mac, a backup is
    /// being put back, or the note is gone (#896). nil while edits can start.
    var whyOff: String? {
        guard let editor = self else { return Copy.editOnlyFromTablet }
        if editor.noteGone { return Copy.notOnTablet }
        return editor.canEdit ? nil : Copy.waitForRestore
    }
}

/// The bars about where the note lives (#896): the note is gone from the tablet, or an edit was
/// tried on a note that takes none.
struct NotePlaceBar: View {
    let place: NotePlace
    let pages: PageImages
    let live: LiveNote?
    let editor: EditSession?
    let viewer: PageViewer
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        if place == .gone, let live {
            // It stays until the window closes: the copy is the one way to keep the note.
            RefusalBar(
                message: Copy.noteGone(
                    live.local.deletingPathExtension().lastPathComponent, leftOut: editor?.leftOutOfCopy ?? 0),
                button: Copy.saveHeldCopy
            ) {
                ExportCommands.save(name: live.local.lastPathComponent, types: [.inkNote]) {
                    editor?.heldCopy ?? Data(pages.note.bytes)
                }
            }
        } else if viewer.readOnlyNotice, let refusal = place.refusal {
            RefusalBar(
                message: refusal, systemImage: "lock.fill",
                action: place == .mac
                    ? (Copy.openFromTablet, { openWindow(id: OpenFromTabletView.windowID) }) : nil
            ) { viewer.readOnlyNotice = false }
        }
    }
}

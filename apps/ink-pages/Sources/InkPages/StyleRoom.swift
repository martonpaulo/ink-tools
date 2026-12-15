import SwiftUI

/// The room View › Show Style takes inside the notebook window (#653, #655). Style never moves the
/// window's frame, as a tiled or full-screen window cannot grow: a window narrower than
/// `NotebookWindow.minimumWithStyle` folds the page list in the same update that shows the
/// inspector, since on macOS 27.0.1 the page list, the pages and the inspector held in a narrower
/// window trap in AppKit's layout. Hide Style leaves the list folded: AppKit widens a window by the
/// list's width when its sidebar opens, which would move the window after all; the list's button
/// opens it. Opening the list while Style folds it hides Style, since a window that cannot grow
/// would hold all three columns again. Only a window that shows both the list and the inspector
/// from the start keeps the Style minimum.
struct StyleRoom: Equatable {
    /// The window's width before Style showed: Style's own minimum widens the content, which must
    /// not unfold the list.
    var widthBeforeStyle: CGFloat = 0
    /// Whether the person opened the page list while Style folded it, which hid Style.
    var listOverStyle = false

    /// Whether Style found the window narrower than the three columns need, and the person has not
    /// opened the list since.
    var folds: Bool { !listOverStyle && widthBeforeStyle < NotebookWindow.minimumWithStyle.width }
}

extension Binding where Value == StyleRoom {
    /// The columns the person asks for, by the toolbar or the View menu, shown with the page list
    /// folded while Style takes its room. A request to show the list while folded wins: Style hides.
    func asked(
        _ columns: Binding<NavigationSplitViewVisibility>, viewer: PageViewer
    ) -> Binding<NavigationSplitViewVisibility> {
        Binding<NavigationSplitViewVisibility>(
            get: { viewer.styleShown && wrappedValue.folds ? .detailOnly : columns.wrappedValue },
            set: { visibility in
                if viewer.styleShown, wrappedValue.folds, visibility != .detailOnly {
                    wrappedValue.listOverStyle = true
                    viewer.styleShown = false
                }
                columns.wrappedValue = visibility
            })
    }

    /// The split view's columns: what it reports while Style folds the list is the fold, never the
    /// person's choice, so it is dropped.
    func split(
        _ columns: Binding<NavigationSplitViewVisibility>, viewer: PageViewer
    ) -> Binding<NavigationSplitViewVisibility> {
        Binding<NavigationSplitViewVisibility>(
            get: { viewer.styleShown && wrappedValue.folds ? .detailOnly : columns.wrappedValue },
            set: { visibility in
                if !(viewer.styleShown && wrappedValue.folds) { columns.wrappedValue = visibility }
            })
    }
}

extension View {
    /// Keeps `room` for the window this view fills, and the Style minimum while the page list and
    /// the inspector both show.
    func styleRoom(
        _ room: Binding<StyleRoom>, viewer: PageViewer, columns: Binding<NavigationSplitViewVisibility>
    ) -> some View {
        let both = viewer.styleShown && room.asked(columns, viewer: viewer).wrappedValue != .detailOnly
        return
            self
            .frame(minWidth: both ? NotebookWindow.minimumWithStyle.width : nil)
            .onGeometryChange(for: CGFloat.self, of: { $0.size.width }) { width in
                // A window that opens with Style shown takes its first width.
                if !viewer.styleShown || room.wrappedValue.widthBeforeStyle == 0 {
                    room.wrappedValue.widthBeforeStyle = width
                }
            }
            .onChange(of: viewer.styleShown) { wasShown, _ in
                // Hide Style leaves a folded list folded, as the person's own choice from now on.
                if wasShown, room.wrappedValue.folds { columns.wrappedValue = .detailOnly }
                room.wrappedValue.listOverStyle = false
            }
    }
}

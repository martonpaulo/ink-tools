import AppKit
import Foundation
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages

/// View › Show Style in a narrow window (#653, #655). On macOS 27.0.1 a window held narrower than its
/// page list, pages and inspector need traps in AppKit's layout: one Update Constraints pass after
/// another, until AppKit raises and the process stops with signal 5; macOS 27.2 squeezes the
/// columns instead. Style makes its room inside the window: a window narrower than
/// `NotebookWindow.minimumWithStyle` folds the page list and keeps its frame, as a tiled or
/// full-screen one must. The windows are the test's own and never ordered in; the columns are read
/// from AppKit's split views, the inspector's around the page list's.
@MainActor
@Suite(.serialized) struct StyleWindowTests {
    /// The window's two split views once laid out: the inspector's, and the page list's inside it.
    @MainActor struct Columns {
        let inspector: NSSplitView
        let list: NSSplitView

        var inspectorShown: Bool { Self.shown(1, of: inspector) }
        var listShown: Bool { Self.shown(0, of: list) }

        static func shown(_ index: Int, of split: NSSplitView) -> Bool {
            let pane = split.arrangedSubviews[index]
            return !split.isSubviewCollapsed(pane) && !pane.isHidden && pane.frame.width > 0
        }
    }

    static func splits(in view: NSView) -> [NSSplitView] {
        ((view as? NSSplitView).map { [$0] } ?? []) + view.subviews.flatMap(splits)
    }

    static func columns(of window: NSWindow) -> Columns? {
        guard let root = window.contentView?.superview ?? window.contentView else { return nil }
        let all = splits(in: root).filter { $0.isVertical && $0.arrangedSubviews.count == 2 }
        guard let inspector = all.first(where: { !splits(in: $0.arrangedSubviews[0]).isEmpty }),
            let list = splits(in: inspector.arrangedSubviews[0]).first(where: { $0.arrangedSubviews.count == 2 })
        else { return nil }
        return Columns(inspector: inspector, list: list)
    }

    /// A notebook window of `width` points with its page list shown and laid out.
    static func window(width: CGFloat, canGrow: Bool, viewer: PageViewer) async throws -> KeyedOffscreenWindow {
        let document = NoteDocument(data: try Fixtures.data("content.note"))
        let size = CGSize(width: width, height: 600)
        let window = KeyedOffscreenWindow(size: size, dark: false)
        // A tiled or full-screen window cannot grow; AppKit keeps a window inside its maximum.
        if !canGrow { window.contentMaxSize = size }
        window.show(NotebookWindow(document: document, columns: .all, viewer: viewer))
        #expect(try await window.until { window.toolbar?.items.isEmpty == false && columns(of: window) != nil })
        return window
    }

    /// Show Style in a window narrower than the Style minimum shows the inspector, folds the page
    /// list and keeps the frame, whether the window can grow or not; Hide Style puts the inspector
    /// away and the frame is still the one the person left (#655).
    @Test(arguments: [(700.0, false), (640.0, true), (640.0, false)])
    func showStyleInANarrowWindowKeepsTheFrame(width: Double, canGrow: Bool) async throws {
        let viewer = PageViewer()
        let window = try await Self.window(width: width, canGrow: canGrow, viewer: viewer)
        defer { window.close() }
        let before = window.frame
        #expect(Self.columns(of: window)?.listShown == true)
        viewer.styleShown = true
        #expect(try await window.until { Self.columns(of: window)?.inspectorShown == true })
        // A few turns more: a window that grows does so after the inspector appears.
        #expect(try await window.until(minimumTurns: 20) { false } == false)
        #expect(window.frame == before, "\(window.frame) after Show Style, from \(before)")
        #expect(Self.columns(of: window)?.inspectorShown == true)
        #expect(Self.columns(of: window)?.listShown == false)
        viewer.styleShown = false
        #expect(try await window.until { Self.columns(of: window)?.inspectorShown == false })
        #expect(try await window.until(minimumTurns: 20) { false } == false)
        #expect(window.frame == before, "\(window.frame) after Hide Style, from \(before)")
        #expect(window.toolbar?.items.isEmpty == false)
    }

    /// Opening the page list while Style folds it hides Style, so a window that cannot grow never
    /// holds the page list, the pages and the inspector together; the list then shows (#655).
    @Test func openingTheListWhileStyleFoldsItHidesStyle() {
        let viewer = PageViewer()
        viewer.styleShown = true
        var room = StyleRoom(widthBeforeStyle: NotebookWindow.minimum.width)
        var columns = NavigationSplitViewVisibility.all
        let roomBinding = Binding(get: { room }, set: { room = $0 })
        let columnsBinding = Binding(get: { columns }, set: { columns = $0 })
        let asked = roomBinding.asked(columnsBinding, viewer: viewer)
        let split = roomBinding.split(columnsBinding, viewer: viewer)
        #expect(asked.wrappedValue == .detailOnly)
        // The split view reports the fold back: the person's columns stay as they were.
        split.wrappedValue = .detailOnly
        #expect(columns == .all)
        asked.wrappedValue = .all
        #expect(!viewer.styleShown)
        #expect(columns == .all)
        #expect(asked.wrappedValue == .all)
    }

    /// The inspector at its widest, beside the page list in a window at the Style minimum that cannot
    /// grow, keeps drawing (#656): the condition under which macOS 27.0.1 trapped (#653), so CI's
    /// 27.0 runner is the check that counts. A drag widens the column through AppKit's divider, which
    /// a test cannot reach: `NSSplitView.setPosition` left it at its ideal width on macOS 27.2.1, and
    /// a test sends no mouse events. The column opens at its widest instead, through the ideal width
    /// SwiftUI lays out, which ends in the same three columns.
    @Test func theWidestInspectorAtTheStyleMinimumKeepsDrawing() async throws {
        let viewer = PageViewer()
        let document = NoteDocument(data: try Fixtures.data("content.note"))
        let size = CGSize(width: NotebookWindow.minimumWithStyle.width, height: 600)
        let window = KeyedOffscreenWindow(size: size, dark: false)
        defer { window.close() }
        window.contentMaxSize = size
        window.show(
            NotebookWindow(document: document, columns: .all, viewer: viewer)
                .environment(\.styleInspectorWidth, StyleInspector.maxWidth))
        #expect(try await window.until { window.toolbar?.items.isEmpty == false && Self.columns(of: window) != nil })
        viewer.styleShown = true
        #expect(try await window.until { Self.columns(of: window)?.inspectorShown == true })
        #expect(try await window.until(minimumTurns: 20) { false } == false)
        let columns = try #require(Self.columns(of: window))
        let inspector = columns.inspector.arrangedSubviews[1].frame.width
        #expect(abs(inspector - StyleInspector.maxWidth) <= 1, "the inspector is \(inspector) points wide")
        #expect(columns.listShown)
        #expect(window.frame.width == size.width)
    }

    /// A window as wide as the Style minimum keeps its page list beside the inspector, and its frame.
    @Test func aWindowWideEnoughKeepsItsListBesideStyle() async throws {
        let viewer = PageViewer()
        let window = try await Self.window(
            width: NotebookWindow.minimumWithStyle.width, canGrow: true, viewer: viewer)
        defer { window.close() }
        let before = window.frame
        viewer.styleShown = true
        #expect(try await window.until { Self.columns(of: window)?.inspectorShown == true })
        #expect(try await window.until(minimumTurns: 20) { false } == false)
        #expect(window.frame == before)
        #expect(Self.columns(of: window)?.listShown == true)
    }
}

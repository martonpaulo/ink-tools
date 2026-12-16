import AppKit
import Foundation
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages

/// The notebook window's toolbar (#460): customizable, in Preview's order, and the same in two
/// windows open at once. AppKit keeps the toolbars of one identifier in step, and an item each
/// window adds on its own, such as the split view's own sidebar button, made it stop the app. The
/// windows are the test's own and never ordered in.
@MainActor
@Suite(.serialized) struct ToolbarTests {
    /// The toolbar's items by default, in Preview's order; Insert Shape, Insert Text Box and Get Info
    /// are added with View › Customize Toolbar, so the find field fits a window of the default width
    /// (#698). The zoom pop-up is an item of its own: inside the zoom group a narrow window squeezed
    /// it to «3» for good (#694).
    static let order = ["toggleSidebar", "layout", "zoom", "zoomLevel", "selection", "share", "search"]
    /// The items View › Customize Toolbar offers that the default set leaves out.
    static let hidden = ["shape", "textBox", "info"]

    @Test func twoNotebookWindowsShowTheSameCustomizableToolbar() async throws {
        let document = NoteDocument(data: try Fixtures.data("content.note"))
        let first = KeyedOffscreenWindow(size: NotebookWindow.portrait, dark: false)
        let second = KeyedOffscreenWindow(size: NotebookWindow.portrait, dark: true)
        defer {
            first.close()
            second.close()
        }
        first.show(NotebookWindow(document: document))
        #expect(try await first.until { first.toolbar?.items.isEmpty == false })
        second.show(NotebookWindow(document: document))
        #expect(try await second.until { second.toolbar?.items.isEmpty == false })
        for window in [first, second] {
            window.contentView?.superview?.layoutSubtreeIfNeeded()
            let toolbar = try #require(window.toolbar)
            #expect(toolbar.allowsUserCustomization)
            let names = toolbar.items.map(\.itemIdentifier.rawValue)
            #expect(Set(names).count == names.count, "an item shows twice: \(names)")
            let order = Self.order.compactMap { id in names.firstIndex { $0.hasSuffix(id) } }
            #expect(order == order.sorted() && order.count == Self.order.count, "\(names)")
            #expect(!names.contains { name in Self.hidden.contains { name.hasSuffix($0) } }, "\(names)")
        }
        // A window opened after another closed, as a note opened after one was closed.
        first.close()
        let third = KeyedOffscreenWindow(size: NotebookWindow.portrait, dark: false)
        defer { third.close() }
        third.show(NotebookWindow(document: document))
        #expect(try await third.until { third.toolbar?.items.isEmpty == false })
        third.contentView?.superview?.layoutSubtreeIfNeeded()
        #expect(third.toolbar?.items.count == second.toolbar?.items.count)
    }

    /// The find field shows in the toolbar at the window's default size and a large one (#460): a
    /// search field with room for a word, inside the window, never left under the overflow button.
    @Test(arguments: [CGSize(width: 1000, height: 720), CGSize(width: 1600, height: 1100)])
    func theFindFieldShowsInTheToolbar(size: CGSize) async throws {
        let window = KeyedOffscreenWindow(size: size, dark: false)
        defer { window.close() }
        window.show(NotebookWindow(document: NoteDocument(data: try Fixtures.data("content.note"))))
        #expect(try await window.until { Self.field(in: window) != nil })
        window.contentView?.superview?.layoutSubtreeIfNeeded()
        let field = try #require(Self.field(in: window))
        let frame = field.convert(field.bounds, to: nil)
        #expect(frame.width >= 120 && window.contentLayoutRect.union(frame).width <= window.frame.width, "\(frame)")
        // Share stands beside it, in the toolbar, not under the overflow button (#467).
        let visible = window.toolbar?.visibleItems?.map(\.itemIdentifier.rawValue) ?? []
        #expect(["share", "search"].allSatisfy { id in visible.contains { $0.hasSuffix(id) } }, "\(visible)")
    }

    /// Tools › Show Inspector opens Get Info from the window's top right, as the default toolbar has
    /// no Get Info button (#698); the button, once added, opens it at itself. Either place closes it.
    @Test func showInspectorOpensGetInfoWithoutItsButton() {
        let viewer = PageViewer()
        viewer.infoShown.toggle()  // Tools › Show Inspector
        #expect(viewer.infoPopover(fromButton: false).wrappedValue)
        #expect(!viewer.infoPopover(fromButton: true).wrappedValue)
        viewer.infoPopover(fromButton: false).wrappedValue = false  // a click outside the popover
        #expect(!viewer.infoShown)
        viewer.toggleInfoFromButton()
        #expect(viewer.infoPopover(fromButton: true).wrappedValue)
        #expect(!viewer.infoPopover(fromButton: false).wrappedValue)
        viewer.infoShown.toggle()  // Tools › Hide Inspector
        viewer.infoShown.toggle()  // Tools › Show Inspector again: from the window, not the button
        #expect(viewer.infoPopover(fromButton: false).wrappedValue)
    }

    /// A find under way shows exactly one find field: the toolbar's in a window of the default
    /// width, the bar's in the narrowest one, where the toolbar's is under the overflow button.
    @Test(arguments: [CGSize(width: 640, height: 420), CGSize(width: 1000, height: 720)])
    func aFindShowsOneField(size: CGSize) async throws {
        let note = try Fixtures.note("content.note")
        let text = NoteText(indexer: NoteIndexer())
        text.showFind()
        text.query = "harvest"
        let window = KeyedOffscreenWindow(size: size, dark: false)
        defer { window.close() }
        window.show(NotebookView(pages: PageImages(note: note)).environment(text))
        #expect(try await window.until { Self.fields(in: window).count == 1 })
        // timing-independent: turns of the main actor for the toolbar to settle; the count is checked after.
        try await Task.sleep(for: .milliseconds(300))
        #expect(Self.fields(in: window).count == 1, "\(size)")
        // The bar's field is small as its buttons, and narrows within the toolbar field's widths,
        // leaving room for the status; the toolbar's keeps the size AppKit gives a toolbar.
        if size.width < 1000 {
            let field = try #require(Self.fields(in: window).first)
            #expect(field.controlSize == .small, "\(field.controlSize)")
            #expect(field.frame.width >= FindField.toolbarMinWidth && field.frame.width <= FindField.toolbarWidth)
        }
    }

    /// Every search field in `window`'s frame view.
    static func fields(in window: NSWindow) -> [NSSearchField] {
        var found: [NSSearchField] = []
        var views = [window.contentView?.superview].compactMap(\.self)
        while let view = views.popLast() {
            if let field = view as? NSSearchField { found.append(field) }
            views += view.subviews
        }
        return found
    }

    /// The search field anywhere in `window`'s frame view, the toolbar included.
    static func field(in window: NSWindow) -> NSSearchField? {
        var views = [window.contentView?.superview].compactMap(\.self)
        while let view = views.popLast() {
            if let field = view as? NSSearchField { return field }
            views += view.subviews
        }
        return nil
    }
}

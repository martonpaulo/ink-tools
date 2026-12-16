import AppKit
import Foundation
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages
@testable import NoteFormat

/// Two renders of one state match ([#472](https://github.com/martonpaulo/ink-tools/issues/472)): the
/// renders are what an interface check is made from, so a toolbar or a spinner that draws differently
/// from window to window must not reach them. The windows are off screen and never ordered in.
@MainActor
@Suite(.serialized) struct RenderDeterminismTests {
    private static let size = CGSize(width: 640, height: 420)
    /// The page column's left edge, and the first row under the toolbar's band, in points. The
    /// toolbar's and the sidebar's Liquid Glass draw differently from window to window and stay out
    /// of the comparison (`OffscreenWindow`'s comment).
    private static let pageColumn = (x: 200, y: 60)

    /// The bytes of the page column under the toolbar, row by row.
    private static func pageColumn(of png: Data) throws -> [UInt8] {
        let bitmap = try #require(NSBitmapImageRep(data: png))
        let data = try #require(bitmap.bitmapData)
        let pixel = bitmap.bitsPerPixel / 8
        var bytes: [UInt8] = []
        for row in pageColumn.y..<bitmap.pixelsHigh {
            let start = row * bitmap.bytesPerRow + pageColumn.x * pixel
            bytes += UnsafeBufferPointer(start: data + start, count: (bitmap.pixelsWide - pageColumn.x) * pixel)
        }
        return bytes
    }

    /// The captures `settledColumns` makes at most.
    private static let tries = 4

    /// The page columns of the first two captures that settled, of at most `tries` (#725). A capture
    /// `settled` marks unsettled was still drawing when its wait for the window's draws ended at its
    /// bound, which a loaded runner reaches: the hosted runner once compared such a capture with a
    /// settled one, after the test had waited 773 s on the other suites. Only settled captures are
    /// compared, so two settled windows that draw differently still fail.
    static func settledColumns(capture: () async throws -> (png: Data, agreed: Bool)) async throws -> [[UInt8]] {
        var columns: [[UInt8]] = []
        for _ in 0..<tries where columns.count < 2 {
            let made = try await capture()
            if made.agreed { columns.append(try pageColumn(of: made.png)) }
        }
        return columns
    }

    @Test func aPageAndItsToolbarWindowDrawTheSameTwice() async throws {
        let note = try Fixtures.note("content.note")
        let pages = PageImages(note: note)
        for index in note.pages.indices { await pages.loadThumbnail(index, scale: 1) }
        await pages.loadPage(1)
        let columns = try await Self.settledColumns {
            try await OffscreenWindow.settled(
                of: { AnyView(NotebookView(pages: pages, page: 1)) }, size: Self.size, dark: false)
        }
        try #require(columns.count == 2, "the page window settled \(columns.count) times in \(Self.tries)")
        #expect(columns[0] == columns[1], "the page drew differently")
    }

    /// A page or a thumbnail that an earlier window left drawing counts for the next window that asks
    /// for it, so that window's capture waits for it (#725): on a loaded runner, the first capture here
    /// caught the page as «Drawing the page…» and called it settled.
    @Test func aDrawAnEarlierWindowLeftRunningCountsForTheNext() async throws {
        for thumbnail in [false, true] {
            let pages = try Self.fourPages()
            let hold = DrawHold()
            pages.beforeDraw = { _ in await hold.wait() }
            func load() async {
                if thumbnail { await pages.loadThumbnail(0, scale: 1) } else { await pages.loadPage(0) }
            }
            let (draw, earlier) = try await OffscreenWindow.exclusive {
                PageImages.captureScope += 1
                let draw = Task { await load() }
                await hold.reached()
                return (draw, PageImages.captureScope)
            }
            try await OffscreenWindow.exclusive {
                PageImages.captureScope += 1
                let next = PageImages.captureScope
                await load()
                #expect(pages.drawsRunning(in: earlier) == 1)
                #expect(pages.drawsRunning(in: next) == 1, "the next window does not wait for the draw")
                hold.release()
                await draw.value
                #expect(pages.drawsRunning(in: earlier) == 0 && pages.drawsRunning(in: next) == 0)
            }
        }
    }

    /// A blank capture of `size` in grey `level`.
    private static func png(_ level: UInt8) throws -> Data {
        let bitmap = try #require(
            NSBitmapImageRep(
                bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height), bitsPerSample: 8,
                samplesPerPixel: 1, hasAlpha: false, isPlanar: false, colorSpaceName: .deviceWhite, bytesPerRow: 0,
                bitsPerPixel: 8))
        let data = try #require(bitmap.bitmapData)
        data.initialize(repeating: level, count: bitmap.bytesPerRow * bitmap.pixelsHigh)
        return try #require(bitmap.representation(using: .png, properties: [:]))
    }

    /// An unsettled capture is never compared, and two settled captures that differ still differ (#725).
    @Test func onlySettledCapturesAreCompared() async throws {
        let cases: [(captures: [(level: UInt8, agreed: Bool)], same: Bool)] = [
            ([(0, false), (255, true), (255, true)], true),
            ([(0, true), (255, true)], false),
        ]
        for (captures, same) in cases {
            var queue = try captures.map { (png: try Self.png($0.level), agreed: $0.agreed) }
            let columns = try await Self.settledColumns { queue.removeFirst() }
            #expect(columns.count == 2)
            #expect((columns.first == columns.last) == same)
        }
    }

    /// A wait the renders show is held: a page that draws in time must never replace it.
    @Test func aHeldWaitStaysAWait() async throws {
        let pages = PageImages(note: try Fixtures.note("content.note"))
        pages.holdsDraws = true
        for _ in 0..<2 {
            _ = try await OffscreenWindow.png(of: AnyView(NotebookView(pages: pages)), size: Self.size, dark: false)
            // timing-independent: gives a draw that was not held the time to land.
            try await Task.sleep(for: .milliseconds(150))
        }
        guard case .loading = pages.page(0) else {
            Issue.record("the held page drew")
            return
        }
    }

    /// The fixture note's pages, none drawn.
    private static func fourPages() throws -> PageImages {
        let note = try Fixtures.note("content.note")
        #expect(note.pages.count >= 4)
        return PageImages(note: note)
    }

    /// A zoom moves the visible pages through others before it ends on its page: the pages of the last
    /// few `show` calls stay drawn, so the page it ends on is never a grey placeholder (#564); a page
    /// far from the view for longer is dropped (#319).
    @Test func aZoomKeepsThePageItCameFromDrawn() async throws {
        let pages = try Self.fourPages()
        await pages.show([0])
        await pages.show([3])
        guard case .ready = pages.page(0) else {
            Issue.record("page 0 was dropped on the first show away from it")
            return
        }
        for _ in 0..<PageImages.retainedShows {
            await pages.show([3])
        }
        if case .ready = pages.page(0) { Issue.record("page 0 stayed drawn after it left the last shows") }
    }

    /// The memory the last shows hold beyond the current window is counted, as the app tells it
    /// (#564): the pages of the earlier shows, one gray byte per pixel, and nothing once they leave.
    @Test func theRetainedPagesAreCountedInBytes() async throws {
        let note = try Fixtures.note("content.note")
        #expect(note.pages.count >= 4)
        let pages = PageImages(note: note)
        func bytes(_ index: Int) -> Int {
            guard case .ready(let image) = pages.page(index) else { return 0 }
            return image.width * image.height
        }
        await pages.show([0])
        #expect(pages.retainedExtraBytes == 0)
        await pages.show([3])
        // The first show's window, pages 0 and 1, is held; the current window is pages 2 and 3.
        #expect(bytes(0) > 0)
        #expect(pages.retainedExtraBytes == bytes(0) + bytes(1))
        #expect(pages.rasterBytes == (0...3).map(bytes).reduce(0, +))
        for _ in 0..<PageImages.retainedShows { await pages.show([3]) }
        #expect(pages.retainedExtraBytes == 0)
        #expect(pages.rasterBytes == bytes(2) + bytes(3))
    }

    /// A page one render window drew stays drawn for the next window of the same note, so a fresh
    /// window waits for no draw.
    @Test func aRenderKeepsTheDrawnPagesTheAppWouldDrop() async throws {
        for keeps in [true, false] {
            let pages = try Self.fourPages()
            pages.keepsPages = keeps
            await pages.show([0])
            for _ in 0...PageImages.retainedShows { await pages.show([3]) }
            guard case .ready = pages.page(0) else {
                #expect(!keeps, "page 0 was dropped though the renders keep pages")
                continue
            }
            #expect(keeps, "page 0 stayed drawn though the app drops it")
        }
    }
}

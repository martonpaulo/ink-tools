import Accelerate
import CoreGraphics
import InkPagesKit
import NoteFormat
import Observation
import os

/// The drawn pages of one open notebook. Pages decode off the main actor; the window keeps a
/// thumbnail of every page it has shown, per thumbnail size, and the full raster of only the pages
/// in view and their neighbours, since one full page is several megabytes.
@Observable
final class PageImages {
    enum State {
        case loading
        case ready(CGImage)
        case failed(String)
    }

    /// The two places a page shows small: the page list and the grid of every page (#319).
    enum ThumbnailSize: CaseIterable {
        case sidebar, grid

        /// The page list's thumbnail box, and the grid's, in points.
        static let sidebarBox = CGSize(width: 112, height: 150)
        static let gridBox = CGSize(width: 180, height: 240)

        /// The box the thumbnail fits in, in points.
        var box: CGSize {
            switch self {
            case .sidebar: Self.sidebarBox
            case .grid: Self.gridBox
            }
        }
    }

    private(set) var note: NoteFile
    /// Counts the notes `update` took, so the views that draw pages ask again after one (#315).
    private(set) var generation = 0
    /// The pages and thumbnails whose drawing is of an older copy, and the pages being drawn.
    @ObservationIgnored private var stalePages: Set<Int> = []
    @ObservationIgnored private var staleThumbnails: [ThumbnailSize: Set<Int>] = [:]
    @ObservationIgnored private var drawingPages: Set<Int> = []
    /// The pages asked for while their draw ran, which draw again once it ends (#508).
    @ObservationIgnored private var askedWhileDrawing: Set<Int> = []
    /// The `generation` each thumbnail was drawn from, and the one of the last `update` that changed
    /// the pages' order or count: a draw of an older copy never replaces a newer drawing (#508).
    @ObservationIgnored private var thumbnailGenerations: [ThumbnailSize: [Int: Int]] = [:]
    @ObservationIgnored private var layoutGeneration = 0
    private(set) var pages: [Int: State] = [:]
    /// Which draw each page's state came from, a number never used twice, so a view that keeps a
    /// resampled copy of a page knows when the page was drawn again at the same size (#508).
    private(set) var pageDraws: [Int: Int] = [:]
    @ObservationIgnored private var lastPageDraw = 0
    private(set) var thumbnails: [ThumbnailSize: [Int: State]] = [:]
    /// The style of each drawn page whose template could not be drawn (#308).
    private(set) var missingTemplates: [Int: String] = [:]
    /// The selectable elements of each page in view, decoded once, in page pixels (#324); the
    /// reader's reason for a page whose elements cannot be read.
    private(set) var elements: [Int: Result<[Selectable], ElementFailure>] = [:]
    private let logger = Logger(subsystem: "com.martonpaulo.inktools.inkpages", category: "pages")

    init(note: NoteFile) {
        self.note = note
    }

    /// The page's size in pixels, for its aspect before it is drawn.
    func size(of index: Int) -> CGSize {
        let size = note.pageSize
        guard let shown = nearest([index]).first else { return CGSize(width: size.width, height: size.height) }
        return note.pages[shown].isHorizontal
            ? CGSize(width: size.height, height: size.width) : CGSize(width: size.width, height: size.height)
    }

    /// Every page's place and size in pixels, the values a list of the pages draws from. A list's row
    /// is drawn again once after a newer copy removed its page and before the list shrinks, so a
    /// row never reads the note itself (#329).
    var pageSizes: [PageSize] { note.pages.indices.map { PageSize(index: $0, pixels: size(of: $0)) } }

    /// A page's place in the note, from 0, and its size in pixels.
    struct PageSize {
        let index: Int
        let pixels: CGSize
    }

    /// The window the renders are capturing. A draw, resample or decode that starts meanwhile counts
    /// for it, so a capture waits for its own window's work and never for another test's (#472), and
    /// so does a draw it asks for that an earlier window started (`drawScopes`, #725).
    static var captureScope = 0
    private static var inFlight: [Int: Int] = [:]

    /// How many draws, resamples and decodes `scope` waits for still run.
    static func running(in scope: Int) -> Int { inFlight[scope] ?? 0 }

    private static func release(_ scope: Int) {
        if inFlight[scope] == 1 { inFlight[scope] = nil } else { inFlight[scope, default: 1] -= 1 }
    }

    /// Runs one resample or decode and counts it while it runs.
    static func counted<Result>(_ work: () async -> Result) async -> Result {
        let scope = captureScope
        inFlight[scope, default: 0] += 1
        defer { release(scope) }
        return await work()
    }

    /// A page or a thumbnail being drawn.
    private enum Draw: Hashable {
        case page(Int)
        case thumbnail(ThumbnailSize, Int)
    }

    /// The scopes each running draw counts for: the one it started in, and each later one that asked
    /// for the same page or thumbnail while it ran (#725). A window asking for a page that an earlier
    /// window is still drawing gets no draw of its own, yet shows the page only once that draw ends: a
    /// loaded runner left a draw running past one capture's bounded wait, and the next capture, counting
    /// no draw of its own, caught the page as «Drawing the page…».
    @ObservationIgnored private var drawScopes: [Draw: (scopes: Set<Int>, runs: Int)] = [:]

    /// How many of this note's draws still run for `scope`.
    func drawsRunning(in scope: Int) -> Int { drawScopes.values.count { $0.scopes.contains(scope) } }

    /// Counts `draw` as running, in the scope being captured.
    private func begin(_ draw: Draw) {
        drawScopes[draw, default: ([], 0)].runs += 1
        join(draw)
    }

    /// Counts `draw`, when it runs, for the scope being captured too, once.
    private func join(_ draw: Draw) {
        guard drawScopes[draw]?.scopes.insert(Self.captureScope).inserted == true else { return }
        Self.inFlight[Self.captureScope, default: 0] += 1
    }

    /// Ends one run of `draw`; its scopes stop counting it once no run of it is left.
    private func end(_ draw: Draw) {
        guard let running = drawScopes[draw] else { return }
        guard running.runs == 1 else {
            drawScopes[draw]?.runs -= 1
            return
        }
        drawScopes[draw] = nil
        running.scopes.forEach(Self.release)
    }

    /// Set by the renders to draw a wait as a fixed state: no page or thumbnail starts to draw, so it
    /// reads «loading» whenever the capture is made (#472).
    @ObservationIgnored var holdsDraws = false

    /// Set by the renders so a page one window drew stays drawn for the next: `show` drops no page,
    /// and a fresh window of the same note finds its pages drawn and waits for nothing (#472).
    @ObservationIgnored var keepsPages = PageImages.rendering

    /// True in the renders' process: every `PageImages` made keeps its pages.
    nonisolated(unsafe) static var rendering = false

    func page(_ index: Int) -> State { pages[index] ?? .loading }
    func thumbnail(_ index: Int, _ size: ThumbnailSize = .sidebar) -> State { thumbnails[size]?[index] ?? .loading }

    /// Set by a test to hold a draw or decode of page `index` while it updates the note (#508).
    @ObservationIgnored var beforeDraw: ((Int) async -> Void)?

    /// Draws one page at full size, unless it is drawn or being drawn. A page a newer copy
    /// changed keeps its old drawing on screen until the new one is ready (#315). A newer copy
    /// that arrives while the page draws, or a call made meanwhile, draws it again when the draw
    /// ends, so the page never stays on an older copy waiting for the next user action (#508).
    func loadPage(_ index: Int) async {
        guard !holdsDraws else { return }
        join(.page(index))
        guard pages[index] == nil || stalePages.contains(index) else { return }
        guard !drawingPages.contains(index) else {
            askedWhileDrawing.insert(index)
            return
        }
        drawingPages.insert(index)
        begin(.page(index))
        defer {
            drawingPages.remove(index)
            end(.page(index))
        }
        repeat {
            askedWhileDrawing.remove(index)
            stalePages.remove(index)
            guard note.pages.indices.contains(index) else { return }
            if pages[index] == nil { pages[index] = .loading }
            let drawn = note
            let started = generation
            await beforeDraw?(index)
            let (state, missing) = await Self.draw(drawn, index, thumbnailPixels: nil, logger: logger)
            // A page scrolled away while it drew is not kept, nor one whose place a newer copy changed.
            if pages[index] != nil, started >= layoutGeneration {
                lastPageDraw += 1
                pageDraws[index] = lastPageDraw
                pages[index] = state
                missingTemplates[index] = missing
            }
        } while askedWhileDrawing.contains(index) || (stalePages.contains(index) && pages[index] != nil)
    }

    /// How many earlier `show` calls keep their pages drawn: a zoom moves the visible pages through
    /// pages that are not the ones it ends on, and a page dropped on the way drew again for seconds,
    /// a grey placeholder meanwhile (#564).
    static let retainedShows = 3

    /// The pages of the last `retainedShows` calls of `show`, newest last.
    @ObservationIgnored private var recentlyShown: [Set<Int>] = []

    /// The memory of the full-page rasters held, in bytes: one gray byte per pixel.
    var rasterBytes: Int { Self.bytes(pages.values) }

    /// The memory held only because of the last shows (#564): the rasters outside the pages the latest
    /// `show` draws, which the app would drop without the retained shows.
    var retainedExtraBytes: Int {
        let visible = nearest(recentlyShown.last ?? [])
        guard let first = visible.min(), let last = visible.max() else { return 0 }
        let window = max(first - 1, 0)...min(last + 1, note.pages.count - 1)
        return Self.bytes(pages.filter { !window.contains($0.key) }.values)
    }

    private static func bytes(_ states: some Sequence<State>) -> Int {
        states.reduce(0) { total, state in
            if case .ready(let image) = state { total + image.bytesPerRow * image.height } else { total }
        }
    }

    /// The pages asked for, each one past the note's end as the last page. The page in view can be
    /// removed here, by Revert or on the tablet, and the window names it until its next layout (#895).
    private func nearest(_ asked: Set<Int>) -> Set<Int> {
        note.pages.isEmpty ? [] : Set(asked.map { min($0, note.pages.count - 1) })
    }

    /// Draws the pages in `asked` and one page on each side, and drops every other page's full
    /// raster, but the pages of the last few calls (#564). A page on screen is never dropped,
    /// however many show at the smallest zoom (#319).
    func show(_ asked: Set<Int>) async {
        let visible = nearest(asked)
        guard let first = visible.min(), let last = visible.max() else { return }
        let kept = max(first - 1, 0)...min(last + 1, note.pages.count - 1)
        let held = recentlyShown.reduce(into: Set<Int>()) { $0.formUnion($1) }
        recentlyShown = Array((recentlyShown + [visible]).suffix(Self.retainedShows))
        for index in pages.keys where !kept.contains(index) && !held.contains(index) && !keepsPages {
            pages[index] = nil
        }
        for index in visible.sorted() + [first - 1, last + 1] where kept.contains(index) {
            await loadPage(index)
        }
        for index in visible.sorted() {
            await loadElements(index)
        }
    }

    /// Why a page's elements cannot be selected: the reader's reason, for the page's marker, and
    /// the whole diagnostic, for a bug report (#459).
    struct ElementFailure: Error, Equatable {
        let reason: String
        let diagnostic: String
    }

    /// The page's elements, read from the Mac's own copy of the note, never from the tablet; a
    /// page's elements are decoded once and kept, as they are small (#324).
    func loadElements(_ index: Int) async {
        // Elements decoded from an older copy are dropped and decoded again from the newer (#508).
        while elements[index] == nil, note.pages.indices.contains(index) {
            let read = note
            let started = generation
            await beforeDraw?(index)
            let decoded = await Self.counted { await Self.decode(read, index, logger: logger) }
            if generation == started { elements[index] = decoded }
        }
    }

    /// The selectable elements of a page, ready, or `nil` while they decode or when they failed.
    func selectable(_ index: Int) -> [Selectable]? {
        guard case .success(let items) = elements[index] else { return nil }
        return items
    }

    @concurrent
    private static func decode(_ note: NoteFile, _ index: Int, logger: Logger) async -> Result<
        [Selectable], ElementFailure
    > {
        do {
            let read = try note.readElements(page: index)
            for skipped in read.skipped {
                logger.notice(
                    "page \(index + 1, privacy: .public): element \(skipped.record + 1, privacy: .public) of the unknown kind \(skipped.kind, privacy: .public) is not selectable"
                )
            }
            return .success(
                read.elements.enumerated().map { id, element in
                    Selectable(
                        id: id, bounds: element.bounds, points: element.points, isArea: element.kind != .stroke,
                        isPicture: element.kind == .picture, record: element.record)
                })
        } catch {
            logger.error(
                "page \(index + 1, privacy: .public): elements not read: \(String(describing: error), privacy: .public)"
            )
            return .failure(Self.failure(error, format: note.version))
        }
    }

    /// The marker's reason and the report's diagnostic for an element read that failed: the
    /// reader's reason, and the whole error with the app's and the Mac's versions.
    nonisolated static func failure(_ error: any Error, format: Int) -> ElementFailure {
        let reason =
            if case NoteFormatError.badElement(_, let reason) = error { reason } else { Copy.elementBlockUnreadable }
        let info = Bundle.main.infoDictionary ?? [:]
        let version = info["CFBundleShortVersionString"] as? String ?? "unknown"
        let build = info["CFBundleVersion"] as? String ?? "unknown"
        let app = "\(version) (\(build))"
        let mac = ProcessInfo.processInfo.operatingSystemVersionString
        return ElementFailure(
            reason: reason,
            diagnostic: "\(error) Note format \(format). Ink Pages \(app), macOS \(mac).")
    }

    /// Takes a newer copy of the note (#315): the pages that did not change keep their drawings,
    /// the changed ones draw again and show their old drawing meanwhile; when pages were added,
    /// removed or moved, every page draws again. Returns the changed pages, nil for every page.
    @discardableResult
    func update(_ newer: NoteFile) -> Set<Int>? {
        let changed = NoteDiff.changedPages(note, newer)
        note = newer
        generation += 1
        guard let changed else {
            pages = [:]
            thumbnails = [:]
            missingTemplates = [:]
            elements = [:]
            stalePages = []
            staleThumbnails = [:]
            thumbnailGenerations = [:]
            layoutGeneration = generation
            return nil
        }
        stalePages.formUnion(changed)
        for index in changed {
            elements[index] = nil
            for size in ThumbnailSize.allCases {
                staleThumbnails[size, default: []].insert(index)
            }
        }
        return changed
    }

    /// Whether page `index` shows a drawing of an older copy, waiting for its new one.
    func isStale(_ index: Int) -> Bool { stalePages.contains(index) }

    /// Draws one thumbnail, as many pixels as its box shows on a display of `scale`.
    func loadThumbnail(_ index: Int, _ size: ThumbnailSize = .sidebar, scale: CGFloat) async {
        // The task of a row whose page a delete removed may still start once (#329).
        guard note.pages.indices.contains(index), !holdsDraws else { return }
        join(.thumbnail(size, index))
        let stale = staleThumbnails[size, default: []].contains(index)
        guard thumbnails[size]?[index] == nil || stale else { return }
        if thumbnails[size]?[index] == nil { thumbnails[size, default: [:]][index] = .loading }
        let points = PageFit.fitted(page: self.size(of: index), in: size.box)
        let pixels = PageFit.pixels(for: points, scale: scale)
        begin(.thumbnail(size, index))
        defer { end(.thumbnail(size, index)) }
        // A newer copy that changes the page while it draws draws it again, unless a newer draw
        // already started; a draw of an older copy never replaces a newer one's drawing (#508).
        repeat {
            staleThumbnails[size]?.remove(index)
            let drawn = note
            let started = generation
            await beforeDraw?(index)
            let (state, missing) = await Self.draw(drawn, index, thumbnailPixels: pixels, logger: logger)
            if started >= layoutGeneration, started >= thumbnailGenerations[size]?[index] ?? 0 {
                thumbnails[size, default: [:]][index] = state
                thumbnailGenerations[size, default: [:]][index] = started
                missingTemplates[index] = missing
            }
        } while staleThumbnails[size]?.contains(index) == true && note.pages.indices.contains(index)
    }

    @concurrent
    private static func draw(
        _ note: NoteFile, _ index: Int, thumbnailPixels: (width: Int, height: Int)?, logger: Logger
    ) async -> (State, missingTemplate: String?) {
        do {
            let bitmap = try note.render(page: index)
            let missing = bitmap.templateFailure
            if let missing {
                logger.error(
                    "page \(index + 1, privacy: .public): template \(missing.style, privacy: .public) not drawn: \(String(describing: missing.reason), privacy: .public)"
                )
            }
            guard let image = bitmap.cgImage() else { return (.failed(Copy.pageHasNoImage), missing?.style) }
            guard let pixels = thumbnailPixels else { return (.ready(image), missing?.style) }
            return (scaled(image, to: pixels).map(State.ready) ?? .failed(Copy.pageHasNoImage), missing?.style)
        } catch {
            logger.error("page \(index + 1, privacy: .public) failed: \(String(describing: error), privacy: .public)")
            return (.failed(String(describing: error)), nil)
        }
    }

    /// The page raster resampled to the pixels it is drawn at. SwiftUI's own downscaling of a full
    /// page skips lines of a fine grid and thin strokes; Core Graphics' high-quality resampling
    /// keeps them, and `darkened` keeps them dark.
    @concurrent
    static func fit(_ image: CGImage, to pixels: (width: Int, height: Int)) async -> CGImage? {
        scaled(image, to: pixels)
    }

    nonisolated static func scaled(_ image: CGImage, to pixels: (width: Int, height: Int)) -> CGImage? {
        guard pixels.width > 0, pixels.height > 0,
            let image = darkened(image, by: darkening(from: image.height, to: pixels.height)),
            let context = CGContext(
                data: nil, width: pixels.width, height: pixels.height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
        else { return nil }
        context.interpolationQuality = .high
        context.draw(image, in: CGRect(x: 0, y: 0, width: pixels.width, height: pixels.height))
        return context.makeImage()
    }

    /// The side of the darkening square for a page drawn at `toHeight` pixels from `fromHeight`:
    /// none under a third of the size, else the largest odd number up to half the page pixels in
    /// one drawn pixel, at least 3. Half keeps a thumbnail's dots and lines a light texture, as on
    /// paper, rather than a dark one.
    nonisolated static func darkening(from fromHeight: Int, to toHeight: Int) -> Int {
        guard toHeight > 0, fromHeight / toHeight >= smallestDarkening else { return 1 }
        let half = fromHeight / toHeight / 2
        return max(half.isMultiple(of: 2) ? half - 1 : half, smallestDarkening)
    }

    /// The smallest darkening square, and the scale from which a page is darkened.
    nonisolated static let smallestDarkening = 3

    /// Each pixel takes the darkest grey of the `side` x `side` square around it. A page drawn at a
    /// third of its size or less averages a template's dots and thin lines away: on a 1x display a
    /// 5 mm dot grid drew at grey 190 in the page and vanished from the thumbnails, while the
    /// tablet shows it black (#308). Darkening first keeps the marks visible, as a PDF viewer
    /// keeps a hairline one device pixel wide; the ink grows by less than one drawn pixel.
    nonisolated static func darkened(_ image: CGImage, by side: Int) -> CGImage? {
        guard side > 1 else { return image }
        let format = vImage_CGImageFormat(
            bitsPerComponent: 8, bitsPerPixel: 8, colorSpace: CGColorSpaceCreateDeviceGray(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue))
        guard let format, var source = try? vImage_Buffer(cgImage: image, format: format) else { return nil }
        defer { source.free() }
        guard
            var target = try? vImage_Buffer(
                width: Int(source.width), height: Int(source.height), bitsPerPixel: format.bitsPerPixel)
        else { return nil }
        defer { target.free() }
        let kernel = vImagePixelCount(side)
        guard
            vImageMin_Planar8(&source, &target, nil, 0, 0, kernel, kernel, vImage_Flags(kvImageEdgeExtend))
                == kvImageNoError
        else { return nil }
        return try? target.createCGImage(format: format)
    }
}

extension PageImages.State: Equatable {
    static func == (left: Self, right: Self) -> Bool {
        switch (left, right) {
        case (.loading, .loading): true
        case (.ready(let a), .ready(let b)): a === b
        case (.failed(let a), .failed(let b)): a == b
        default: false
        }
    }
}

/// What a thumbnail is drawn for: the display's scale and the copy of the note (#315).
struct DrawKey: Hashable {
    let scale: CGFloat
    let generation: Int
}

/// The pages in view of one copy of the note, so a newer copy draws them again (#315).
struct VisibleKey: Hashable {
    let pages: Set<Int>
    let generation: Int
}

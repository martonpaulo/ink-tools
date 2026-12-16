import Foundation
import InkPagesKit
import InkPagesTestSupport
import NoteFormat
import Testing

@testable import InkPages

/// The watch of a note opened from the tablet (#315).
@Suite struct NoteWatchTests {
    static let first = NoteStamp(bytes: 377_142, modified: "2026-11-26T09:10:01+01:00")
    static let saved = NoteStamp(bytes: 377_996, modified: "2026-11-26T09:10:07+01:00")
    static let time = Date(timeIntervalSince1970: 1_800_000_000)

    @Test func aChangedSizeOrTimePullsAndAnUnchangedOneDoesNot() {
        var watch = NoteWatch()
        let first = watch.needsPull(Self.first, at: Self.time)
        #expect(first)
        watch.pulled(Self.first, at: Self.time)
        let unchanged = watch.needsPull(Self.first, at: Self.time.addingTimeInterval(2))
        #expect(!unchanged)
        #expect(watch.state == .synced(Self.time.addingTimeInterval(2)))
        let bigger = watch.needsPull(Self.saved, at: Self.time)
        #expect(bigger)
        let later = watch.needsPull(NoteStamp(bytes: Self.first.bytes, modified: Self.saved.modified), at: Self.time)
        #expect(later)
    }

    @Test func aFailedPullNamesItsFailureAndTheNextLookRetries() {
        var watch = NoteWatch()
        watch.pulled(Self.first, at: Self.time)
        _ = watch.needsPull(Self.saved, at: Self.time)
        watch.failed(.notConnected("no tablet answers on USB or Wi-Fi"))
        #expect(watch.state == .notConnected("no tablet answers on USB or Wi-Fi"))
        let retry = watch.needsPull(Self.saved, at: Self.time)
        #expect(retry)
        watch.failed(.notFound("Note/Plan.note is not on the tablet."))
        #expect(watch.state == .failed("Note/Plan.note is not on the tablet."))
        #expect(watch.copied == Self.first)
    }

    /// One look that misses the note can fall between the steps of a save on the tablet: only the
    /// second in a row says it is gone, and a look that finds it starts the count again (#896).
    @Test func aNoteIsGoneOnlyAfterTwoLooksInARowMissIt() {
        let missing = InkctlFailure.notFound("Note/Plan.note is not on the tablet.")
        var watch = NoteWatch()
        watch.pulled(Self.first, at: Self.time)
        watch.failed(missing)
        _ = watch.needsPull(Self.first, at: Self.time)
        watch.failed(missing)
        #expect(watch.state != .gone)
        // A cable out between the two is no answer about the note.
        watch.failed(.notConnected("no tablet answers on USB or Wi-Fi"))
        watch.failed(missing)
        #expect(watch.state != .gone)
        watch.failed(missing)
        #expect(watch.state == .gone && watch.copied == Self.first)
    }

    @Test(arguments: [(0.0, 0), (3.9, 3), (-5.0, 0)])
    func secondsAgoCountsWholeSeconds(after: Double, seconds: Int) {
        #expect(NoteWatch.secondsAgo(Self.time, now: Self.time.addingTimeInterval(after)) == seconds)
    }

    @Test func aCopyKnowsItsTabletPathAndAnyOtherFileIsNotLive() {
        let copies = TabletCopyLocation(root: URL(filePath: "/tmp/copies", directoryHint: .isDirectory))
        let local = copies.localURL(for: "Note/Plans/Garden.note")
        #expect(local.flatMap(copies.tabletPath(for:)) == "Note/Plans/Garden.note")
        #expect(copies.tabletPath(for: URL(filePath: "/Users/someone/Desktop/Garden.note")) == nil)
        #expect(copies.tabletPath(for: URL(filePath: "/tmp/copies")) == nil)
    }
}

/// A live note against a fake `inkctl` that answers `files ls` with a recorded listing and copies a
/// fixture for `files pull`; the real tablet is never reached.
@MainActor
@Suite final class LiveNoteTests {
    let folder: URL

    init() throws {
        folder = FileManager.default.temporaryDirectory.appending(path: "live-note-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    deinit {
        try? FileManager.default.removeItem(at: folder)
    }

    var stampFile: URL { folder.appending(path: "stamp") }
    var pulls: URL { folder.appending(path: "pulls") }
    var offline: URL { folder.appending(path: "offline") }
    /// While it exists the tablet has no such note; the fake adds a line for each call (#896).
    var deleted: URL { folder.appending(path: "deleted") }

    /// The listing the fake prints, as `inkctl --json files ls Note/Garden.note` prints one note.
    func record(bytes: Int, modified: String) throws {
        let listing = """
            {"path": "/storage/emulated/0/Note/Garden.note", "entries": [{"name": "Garden.note", "type": "file", "bytes": \(bytes), "modified": "\(modified)"}]}
            """
        try listing.write(to: stampFile, atomically: true, encoding: .utf8)
    }

    func fake() throws -> Inkctl {
        let fixture = Fixtures.folder.appending(path: "content.note").path(percentEncoded: false)
        let script = """
            #!/bin/sh
            if [ -e '\(offline.path(percentEncoded: false))' ]; then
              echo '{"error": "unreachable", "message": "no tablet answers on USB or Wi-Fi"}'; exit 3
            fi
            if [ -e '\(deleted.path(percentEncoded: false))' ]; then
              echo asked >> '\(deleted.path(percentEncoded: false))'
              echo '{"error": "not_found", "message": "Note/Garden.note is not on the tablet."}'; exit 4
            fi
            case "$4" in
              ls) cat '\(stampFile.path(percentEncoded: false))' ;;
              pull) echo pull >> '\(pulls.path(percentEncoded: false))'; cp '\(fixture)' "$7"; echo '{}' ;;
            esac
            """
        let executable = folder.appending(path: "inkctl")
        try script.write(to: executable, atomically: true, encoding: .utf8)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: executable.path())
        return Inkctl(executable: executable, environment: ["PATH": "/usr/bin:/bin"])
    }

    func pullCount() -> Int {
        ((try? String(contentsOf: pulls, encoding: .utf8)) ?? "").split(separator: "\n").count
    }

    func live() throws -> LiveNote {
        LiveNote(
            tabletPath: "Note/Garden.note", local: folder.appending(path: "copies/Note/Garden.note"), inkctl: try fake()
        )
    }

    @Test func aChangedNoteIsPulledOnceAndAnUnchangedOneNever() async throws {
        let live = try live()
        try record(bytes: 377_142, modified: "2026-11-26T09:10:01+01:00")
        #expect(await live.look() != nil)
        #expect(await live.look() == nil)
        #expect(pullCount() == 1)
        try record(bytes: 377_996, modified: "2026-11-26T09:10:07+01:00")
        let newer = await live.look()
        #expect(newer?.pages.count == 4)
        #expect(pullCount() == 2)
        guard case .synced = live.watch.state else {
            Issue.record("not synced: \(live.watch.state)")
            return
        }
    }

    @Test func aTabletThatGoesAwayIsNamedAndTheNextLookPullsAgain() async throws {
        let live = try live()
        try record(bytes: 1, modified: "a")
        _ = await live.look()
        try Data().write(to: offline)
        try record(bytes: 2, modified: "b")
        #expect(await live.look() == nil)
        #expect(live.watch.state == .notConnected("no tablet answers on USB or Wi-Fi"))
        try FileManager.default.removeItem(at: offline)
        #expect(await live.look() != nil)
        #expect(pullCount() == 2)
    }

    // timing-independent: the limit only turns a hang into a failure, as for
    // aCancelledPullStopsInkctlAndLeavesNoFile (#148, #446); the test waits on the pull itself.
    @Test(.timeLimit(.minutes(LoadedMac.minutes)))
    func theWatchStopsWithItsTask() async throws {
        let live = try live()
        try record(bytes: 1, modified: "a")
        let watch = Task { await live.run { _ in } }
        // The first look pulls; then the watch waits NoteWatch.interval between looks.
        while pullCount() == 0 {
            // A sleep, not a yield, since a spin takes the CPU the fake needs to start.
            // timing-independent: waits on the pull, bounded by the test's time limit.
            try await Task.sleep(for: .milliseconds(10))
        }
        watch.cancel()
        // The run returns once its task is cancelled, so a closed window stops the watch.
        await watch.value
        let pulled = pullCount()
        try record(bytes: 2, modified: "b")
        #expect(pulled == 1)
        #expect(pullCount() == pulled)
    }

    // timing-independent: the pause is an hour, so only `lookSoon` can start the second look; the
    // limit only turns a missing wake into a failure (#530).
    @Test(.timeLimit(.minutes(LoadedMac.minutes)))
    func aWriteOfTheWindowWakesTheWatchBeforeItsPauseEnds() async throws {
        let live = try live()
        live.interval = .seconds(3600)
        try record(bytes: 1, modified: "a")
        let watch = Task { await live.run { _ in } }
        while pullCount() == 0 {
            // timing-independent: waits on the pull, bounded by the test's time limit.
            try await Task.sleep(for: .milliseconds(10))
        }
        try record(bytes: 2, modified: "b")
        live.lookSoon()
        while pullCount() < 2 {
            // timing-independent: waits on the second pull, bounded by the test's time limit.
            try await Task.sleep(for: .milliseconds(10))
        }
        watch.cancel()
        await watch.value
        #expect(pullCount() == 2)
    }

    // timing-independent: the limit only turns a watch that never ends into a failure.
    /// A note deleted on the tablet is looked for twice and then left alone (#896): the run ends by
    /// itself, where it asked every 2 s for as long as the window stood open.
    @Test(.timeLimit(.minutes(LoadedMac.minutes)))
    func aNoteDeletedOnTheTabletIsNoLongerAskedFor() async throws {
        let live = try live()
        live.interval = .milliseconds(10)
        try Data().write(to: deleted)
        await live.run { _ in }
        #expect(live.watch.state == .gone)
        let asked = (try String(contentsOf: deleted, encoding: .utf8)).split(separator: "\n").count
        #expect(asked == 2 && pullCount() == 0)
        #expect(SyncStatusLine.words(live.watch, now: .now).0 == Copy.notOnTablet)
    }

    @Test func aNewerCopyRedrawsOnlyItsChangedPages() async throws {
        let note = try Fixtures.note("content.note")
        let pages = PageImages(note: note)
        await pages.show(Set(note.pages.indices))
        let written = try NoteFile(
            bytes: NoteWriter.drawText(
                note, page: 2, text: "Ink", in: PageRect(x: 100, y: 100, width: 300, height: 120), fontSize: 80))
        #expect(pages.update(written) == [2])
        // The changed page keeps its old drawing on screen until the new one is ready.
        #expect(pages.pages.count == 4 && pages.isStale(2) && !pages.isStale(1))
        #expect(pages.generation == 1)
        await pages.show([2])
        #expect(!pages.isStale(2))
        let moved = try NoteFile(bytes: NoteWriter.movePage(written, from: 0, to: 2))
        #expect(pages.update(moved) == nil)
        #expect(pages.pages.isEmpty)
    }

    /// The note with page 3 written, so it differs from `content.note` on that page only.
    static func written(_ note: NoteFile) throws -> NoteFile {
        try NoteFile(
            bytes: NoteWriter.drawText(
                note, page: 2, text: "Ink", in: PageRect(x: 100, y: 100, width: 300, height: 120), fontSize: 80))
    }

    /// A drawing's gray pixels, to compare two drawings of a page.
    static func pixels(_ state: PageImages.State) -> Data? {
        guard case .ready(let image) = state else { return nil }
        return image.dataProvider?.data as Data?
    }

    /// Page 3 of `note` and its thumbnail, as a window that only ever held `note` draws them.
    static func drawn(_ note: NoteFile) async -> (page: Data?, thumbnail: Data?) {
        let fresh = PageImages(note: note)
        await fresh.loadPage(2)
        await fresh.loadThumbnail(2, scale: 1)
        return (pixels(fresh.page(2)), pixels(fresh.thumbnail(2)))
    }

    /// A newer copy that arrives while the page draws the older one ends as the newer copy's drawing,
    /// with no other call: the view used to wait for the next user action (#508).
    @Test func aPageDrawnWhenANewerCopyArrivesEndsAsTheNewerCopy() async throws {
        let older = try Fixtures.note("content.note")
        let newer = try Self.written(older)
        let pages = PageImages(note: older)
        let hold = DrawHold()
        pages.beforeDraw = { _ in await hold.wait() }
        let draw = Task { await pages.loadPage(2) }
        await hold.reached()
        pages.update(newer)
        hold.release()
        await draw.value
        let expected = await Self.drawn(newer)
        #expect(Self.pixels(pages.page(2)) == expected.page)
        #expect(!pages.isStale(2))
        await pages.loadThumbnail(2, scale: 1)
        #expect(Self.pixels(pages.thumbnail(2)) == expected.thumbnail)
    }

    /// A thumbnail drawn from an older copy that ends after the newer copy's draw keeps the newer one.
    @Test func anOlderDrawThatEndsLastNeverReplacesTheNewerDrawing() async throws {
        let older = try Fixtures.note("content.note")
        let newer = try Self.written(older)
        let pages = PageImages(note: older)
        let hold = DrawHold()
        pages.beforeDraw = { _ in await hold.wait() }
        let first = Task { await pages.loadThumbnail(2, scale: 1) }
        await hold.reached()
        pages.update(newer)
        await pages.loadThumbnail(2, scale: 1)
        hold.release()
        await first.value
        let expected = await Self.drawn(newer)
        #expect(Self.pixels(pages.thumbnail(2)) == expected.thumbnail)
        await pages.loadPage(2)
        #expect(Self.pixels(pages.page(2)) == expected.page)
    }

    /// A page's elements decoded from an older copy are dropped for the newer copy's, so a
    /// selection never picks an element the newer copy moved or removed (#508).
    @Test func elementsDecodedFromAnOlderCopyGiveWayToTheNewerOnes() async throws {
        let older = try Fixtures.note("content.note")
        let newer = try Fixtures.note("elements-tablet.note")
        let pages = PageImages(note: older)
        let hold = DrawHold()
        pages.beforeDraw = { _ in await hold.wait() }
        let decode = Task { await pages.loadElements(0) }
        await hold.reached()
        pages.update(newer)
        hold.release()
        await decode.value
        let fresh = PageImages(note: newer)
        await fresh.loadElements(0)
        let expected = try #require(fresh.selectable(0))
        #expect(expected.count != (try older.readElements(page: 0).elements.count))
        #expect(pages.selectable(0) == expected)
    }

    /// The live pull of a changed note, while the page draws the Mac's older copy: the pulled copy's
    /// draw starts as soon as the older draw ends, with no user event, so the page waits only for
    /// its own draws (#508). A clock bound is not asserted: a debug build's parallel suites take
    /// seconds per page draw, which says nothing of the app.
    @Test func aPulledCopyReachesThePageWithNoUserEvent() async throws {
        let pulled = try Fixtures.note("content.note")
        let pages = PageImages(note: try Self.written(pulled))
        let hold = DrawHold()
        var draws = 0
        pages.beforeDraw = { _ in
            draws += 1
            await hold.wait()
        }
        let draw = Task { await pages.loadPage(2) }
        await hold.reached()
        let live = try live()
        try record(bytes: 377_142, modified: "2026-11-26T09:10:01+01:00")
        let newer = try #require(await live.look())
        pages.update(newer)
        hold.release()
        await draw.value
        #expect(draws == 2)
        let expected = await Self.drawn(pulled)
        #expect(Self.pixels(pages.page(2)) == expected.page)
        await pages.loadThumbnail(2, scale: 1)
        #expect(Self.pixels(pages.thumbnail(2)) == expected.thumbnail)
    }

    @Test func theLineSaysEachStateAsASentenceWithTheCopyItShows() {
        var watch = NoteWatch()
        let time = Date(timeIntervalSince1970: 1_800_000_000)
        #expect(SyncStatusLine.words(watch, now: time).0 == Copy.syncing)
        watch.pulled(NoteStamp(bytes: 1, modified: "a"), at: time)
        #expect(SyncStatusLine.words(watch, now: time.addingTimeInterval(3)).0 == Copy.syncedAgo(3))
        watch.failed(.missing)
        let (text, _, problem) = SyncStatusLine.words(watch, now: time)
        #expect(problem)
        #expect(
            text.hasPrefix(
                "This beta cannot connect to a tablet on this Mac yet. The app tries again in 2 s."))
        #expect(text.hasSuffix(Copy.showingCopy(from: time)))
    }
}

/// Holds the first draw it is given until the test releases it, so a test updates the note while
/// a draw runs (#508).
@MainActor
final class DrawHold {
    private var used = false
    private var held: CheckedContinuation<Void, Never>?
    private var arrived: CheckedContinuation<Void, Never>?

    /// Waits until released, on its first call only.
    func wait() async {
        guard !used else { return }
        used = true
        arrived?.resume()
        arrived = nil
        await withCheckedContinuation { held = $0 }
    }

    /// Returns once the first draw waits.
    func reached() async {
        guard !used else { return }
        await withCheckedContinuation { arrived = $0 }
    }

    func release() {
        held?.resume()
        held = nil
    }
}

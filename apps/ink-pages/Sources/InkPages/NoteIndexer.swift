import CoreGraphics
import CryptoKit
import Foundation
import InkPagesKit
import NoteFormat
import Observation
import os

/// Builds the word index of one open note in the background (#321): the tablet's own recognition
/// and the Mac's OCR of every drawn page, kept in the Caches folder by the note's content. Only
/// reading: the note's file is never written.
@Observable
final class NoteIndexer {
    enum State: Equatable {
        case idle
        case indexing(done: Int, of: Int)
        case ready(NoteIndex)
    }

    private(set) var state = State.idle
    /// Counts the copies of the note the indexer was given; a reading of an older copy stops and
    /// leaves the state to the newer one (#315).
    @ObservationIgnored private var generation = 0
    /// What is read so far of the newest copy of the note; its unread pages are the queue of the
    /// next reading (#900).
    @ObservationIgnored private var soFar: NoteIndex
    @ObservationIgnored private let store: NoteIndexStore
    @ObservationIgnored private let recognizer: any PageRecognizer
    @ObservationIgnored private let pageImage: PageImage
    private let logger = Logger(subsystem: "com.martonpaulo.inktools.inkpages", category: "index")

    /// Draws one page for the OCR, at full size.
    typealias PageImage = @Sendable (NoteFile, Int) throws -> CGImage?

    init(
        store: NoteIndexStore = NoteIndexer.defaultStore(), recognizer: any PageRecognizer = VisionRecognizer(),
        pageImage: @escaping PageImage = { try $0.render(page: $1).cgImage() }
    ) {
        self.store = store
        self.recognizer = recognizer
        self.pageImage = pageImage
        soFar = NoteIndex(languages: recognizer.languages, words: [], pages: [])
    }

    /// The index files live in the app's own Caches folder: the system may empty it, and the
    /// index then rebuilds.
    static func defaultStore() -> NoteIndexStore {
        NoteIndexStore(root: AppFolders.index(in: AppFolders.caches() ?? FileManager.default.temporaryDirectory))
    }

    /// Reads the stored index of `note`, else reads every page, one at a time, off the main actor.
    /// A second call while one runs or after it finished does nothing.
    func run(note: NoteFile) async {
        guard state == .idle else { return }
        await index(note, changed: nil)
    }

    /// Brings the index to a newer copy of the note, as a live note pulls one (#315): the words of
    /// the pages that did not change stay, and the `changed` pages are read again, with those an
    /// older reading left or could not read (#900); every page is when `changed` is nil or the note
    /// was never read. A reading of the older copy still under way stops.
    func refresh(note: NoteFile, changed: Set<Int>?) async {
        await index(note, changed: changed)
    }

    /// Reads the pages of `note` the index does not hold, `changed` among them; every page when nil.
    private func index(_ note: NoteFile, changed: Set<Int>?) async {
        generation += 1
        let mine = generation
        let count = note.pages.count
        let languages = recognizer.languages
        // Before the first suspension, so a refresh that comes in the middle of this one finds the
        // changed pages waiting, and never takes their older words for read (#900).
        soFar = changed.map(soFar.forgetting) ?? NoteIndex(languages: languages, words: [], pages: [])
        // A refresh keeps showing the older index until the newer one is ready.
        if case .ready = state, changed != nil {
        } else {
            state = .indexing(done: count - soFar.unread(of: count).count, of: count)
        }
        let digest = await Self.digest(note.bytes)
        let stored = await Self.stored(store, digest: digest, languages: languages)
        guard goesOn(mine) else { return }
        if let stored {
            state = .ready(stored)
            // The pages read at Vision's fast level are read again while the stored index shows,
            // so the accurate level replaces their words once it works on this Mac (#558).
            soFar = recognizer.readsAtItsLevel ? stored.forgetting(stored.fastPages) : stored
        }
        let waiting = soFar.unread(of: count)
        if stored != nil, waiting.isEmpty { return }
        // A page that failed may still hold the words of its part that was read.
        soFar = soFar.forgetting(waiting)
        for (done, page) in waiting.sorted().enumerated() {
            let result = await Self.read(note, page: page, recognizer: recognizer, pageImage: pageImage, logger: logger)
            guard goesOn(mine) else { return }
            soFar.add(
                page: page, words: NoteIndex.merged(tablet: result.tablet, mac: result.mac), complete: result.complete,
                fast: result.fast)
            if case .indexing = state { state = .indexing(done: count - waiting.count + done + 1, of: count) }
        }
        let built = soFar
        await Self.save(built, to: store, digest: digest, logger: logger)
        if mine == generation { state = .ready(built) }
    }

    /// Whether the reading `mine` goes on: a newer one replaces it, and a window that closes stops it.
    private func goesOn(_ mine: Int) -> Bool {
        guard mine == generation else { return false }
        if Task.isCancelled { state = .idle }
        return !Task.isCancelled
    }

    /// The stored index, read and decoded off the main actor.
    @concurrent
    static func stored(_ store: NoteIndexStore, digest: String, languages: [String]) async -> NoteIndex? {
        store.index(digest: digest, languages: languages)
    }

    /// Writes the index off the main actor; a failure is logged, and the next opening reads again.
    @concurrent
    static func save(_ index: NoteIndex, to store: NoteIndexStore, digest: String, logger: Logger) async {
        do {
            try store.save(index, digest: digest)
        } catch {
            logger.error("the index was not saved: \(String(describing: error), privacy: .public)")
        }
    }

    /// The SHA-256 of the note's bytes, in hexadecimal: a changed note gets a new index.
    @concurrent
    static func digest(_ bytes: [UInt8]) async -> String {
        SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    }

    /// The tablet's words and the Mac's words of one page; `complete` is false when either failed,
    /// and `fast` true when the Mac read it at Vision's fast level (#558).
    @concurrent
    static func read(
        _ note: NoteFile, page: Int, recognizer: any PageRecognizer, pageImage: PageImage, logger: Logger
    ) async -> (tablet: [IndexedWord], mac: [IndexedWord], complete: Bool, fast: Bool) {
        var complete = true
        var tablet: [IndexedWord] = []
        do {
            tablet = try note.recognizedWords(page: page).map { word in
                IndexedWord(
                    page: page, text: word.text,
                    box: CGRect(x: word.box.x, y: word.box.y, width: word.box.width, height: word.box.height),
                    source: .tablet)
            }
        } catch {
            complete = false
            logger.error("page \(page + 1, privacy: .public): \(String(describing: error), privacy: .public)")
        }
        var mac: [IndexedWord] = []
        var fast = false
        do {
            if let image = try pageImage(note, page) {
                let read = try await recognizer.read(image)
                fast = read.fast
                mac = read.words.map {
                    IndexedWord(page: page, text: $0.text, box: $0.box, source: read.fast ? .macFast : .mac)
                }
            } else {
                complete = false
                logger.error("page \(page + 1, privacy: .public) OCR: the page has no image")
            }
        } catch {
            complete = false
            logger.error("page \(page + 1, privacy: .public) OCR: \(String(describing: error), privacy: .public)")
        }
        return (tablet, mac, complete, fast)
    }
}

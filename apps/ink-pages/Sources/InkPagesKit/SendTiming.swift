// The time of each send, step by step (#530): how long the edit waited in the queue, each tablet
// call, and the rest on the Mac, so a slow send names its slow step in the app's log.
import PortableFoundation

/// One send's time.
public struct SendTiming: Sendable, Equatable {
    /// One tablet call of the send and how long it took.
    public struct Step: Sendable, Equatable {
        public let name: String
        public let duration: Duration

        public init(name: String, duration: Duration) {
            self.name = name
            self.duration = duration
        }
    }

    /// From the moment the edit joined the queue to the start of its send.
    public let waited: Duration
    /// The tablet calls, in order.
    public let steps: [Step]
    /// From the start of the send to the tablet's answer, all steps included.
    public let total: Duration

    public init(waited: Duration, steps: [Step], total: Duration) {
        self.waited = waited
        self.steps = steps
        self.total = total
    }

    /// The send's time outside the tablet calls: the backup, the hashes, the Mac's write and the
    /// page check.
    public var onMac: Duration {
        total - steps.reduce(Duration.zero) { $0 + $1.duration }
    }

    /// One log line, every time in seconds with one decimal.
    public var line: String {
        let parts =
            ["waited \(Self.seconds(waited))"] + steps.map { "\($0.name) \(Self.seconds($0.duration))" }
            + ["on the Mac \(Self.seconds(onMac))", "total \(Self.seconds(total))"]
        return parts.joined(separator: ", ")
    }

    static func seconds(_ duration: Duration) -> String {
        let (whole, fraction) = duration.components
        let value = Double(whole) + Double(fraction) / 1e18
        return String(format: "%.1f s", value)
    }
}

/// Writes one send's timing with `NSLog`, as this module imports only Foundation.
/// For an app started by `open` that line reaches only stderr (measured on the owner's Mac,
/// 2026-11-27, #530), so the app passes its own unified-log writer, `SendLog.write`.
public func logSendTiming(_ timing: SendTiming) {
    #if !os(WASI)
        NSLog("Ink Pages send: %@", timing.line)
    #endif
}

/// The tablet calls of a write path, each timed (#530): the sender takes the steps of one send.
public final class TimedTablet: TabletConnection, @unchecked Sendable {
    let tablet: any TabletConnection
    let now: @Sendable () -> ContinuousClock.Instant
    private let lock = NSLock()
    private var steps: [SendTiming.Step] = []

    public init(
        _ tablet: any TabletConnection, now: @escaping @Sendable () -> ContinuousClock.Instant = { .now }
    ) {
        self.tablet = tablet
        self.now = now
    }

    /// The steps timed since the last take.
    public func take() -> [SendTiming.Step] {
        lock.withLock {
            defer { steps = [] }
            return steps
        }
    }

    func record(_ name: String, since started: ContinuousClock.Instant) {
        let step = SendTiming.Step(name: name, duration: now() - started)
        lock.withLock { steps.append(step) }
    }

    public func openNote(waking: Bool) async throws(ConnectionFailure) -> OpenNote {
        let started = now()
        do {
            let answer = try await tablet.openNote(waking: waking)
            record("open note", since: started)
            return answer
        } catch {
            record("open note (failed)", since: started)
            throw error
        }
    }

    public func edit(note: String, operations: URL) async throws(ConnectionFailure) -> EditAnswer {
        let started = now()
        do {
            let answer = try await tablet.edit(note: note, operations: operations)
            record("edit", since: started)
            return answer
        } catch {
            record("edit (failed)", since: started)
            throw error
        }
    }

    public func result(of edit: EditKey) async throws(ConnectionFailure) -> EditState {
        let started = now()
        do {
            let answer = try await tablet.result(of: edit)
            record("edit result", since: started)
            return answer
        } catch {
            record("edit result (failed)", since: started)
            throw error
        }
    }

    public func stage(_ local: URL, for note: String) async throws(ConnectionFailure) -> String {
        let started = now()
        do {
            let answer = try await tablet.stage(local, for: note)
            record("stage", since: started)
            return answer
        } catch {
            record("stage (failed)", since: started)
            throw error
        }
    }

    public func swap(_ note: String, part: String, replacing: String?) async throws(ConnectionFailure) -> Bool {
        let started = now()
        do {
            let answer = try await tablet.swap(note, part: part, replacing: replacing)
            record(answer ? "swap" : "swap (changed)", since: started)
            return answer
        } catch {
            record("swap (failed)", since: started)
            throw error
        }
    }

    public func discard(for note: String) async throws(ConnectionFailure) {
        let started = now()
        do {
            try await tablet.discard(for: note)
            record("discard", since: started)
        } catch {
            record("discard (failed)", since: started)
            throw error
        }
    }

    public func pull(_ note: String, to destination: URL) async throws(ConnectionFailure) {
        let started = now()
        do {
            try await tablet.pull(note, to: destination)
            record("pull", since: started)
        } catch {
            record("pull (failed)", since: started)
            throw error
        }
    }

    public func templates() async throws(ConnectionFailure) -> [PageTemplateChoice] {
        try await tablet.templates()
    }
}

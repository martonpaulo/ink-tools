// One run of the inkctl command: its start, its output, its time limit and its stop (#325, #888).
import PortableFoundation

/// What a call to inkctl does, which sets how long it may take.
enum InkctlCall: Sendable {
    /// A read with a short answer.
    case question
    /// A copy of a note to the Mac.
    case transfer
    /// Device Link applies an edit, after inkctl copied its pictures to the tablet.
    case edit
    /// A copy of a note to the tablet.
    case push

    var writes: Bool {
        switch self {
        case .question, .transfer: false
        case .edit, .push: true
        }
    }
}

/// How long inkctl may take, each above inkctl's own limit for the call, so inkctl stops first and
/// says why; these end a call inkctl itself cannot end (#888).
public struct InkctlLimits: Sendable {
    /// Above `ACTION_TIMEOUT`, 60 s, with the wait for the action before it.
    let answer: Duration
    /// Above `TRANSFER_TIMEOUT`, 600 s, which each copied picture has too.
    let copy: Duration
    /// How long a stopped inkctl has to end before it is killed.
    let grace: Duration

    public static let answerLimit = Duration.seconds(180)
    public static let copyLimit = Duration.seconds(780)
    public static let graceLimit = Duration.seconds(5)

    public init(answer: Duration = answerLimit, copy: Duration = copyLimit, grace: Duration = graceLimit) {
        self.answer = answer
        self.copy = copy
        self.grace = grace
    }

    func limit(of call: InkctlCall) -> Duration {
        switch call {
        case .question: answer
        case .transfer, .edit, .push: copy
        }
    }
}

enum InkctlProcess {
    /// inkctl ran, and what it printed did not reach the app: nobody knows what it did.
    enum OutputLost: Error {
        case timeLimit
        case unreadable(any Error)

        var words: String {
            switch self {
            case .timeLimit: String(localized: "inkctl did not answer in time, so the app stopped it.")
            case .unreadable(let error):
                String(localized: "The answer of inkctl could not be read: \(error.localizedDescription)")
            }
        }
    }

    /// Runs one command with its arguments as an array, never a shell line. Standard error goes to
    /// a file, so neither pipe can fill and stall the child. A command past `limit`, or one whose
    /// task is cancelled, is asked to stop, and killed when it still runs after `grace` (#888).
    ///
    /// The wait for inkctl blocks a dispatch thread, never one of Swift's few cooperative threads:
    /// with as many calls under way as the Mac has cores, a blocked pool would stop every other task,
    /// a cancel among them (#325).
    @concurrent
    static func launch(
        _ executable: URL, _ arguments: [String], _ environment: [String: String], limit: Duration, grace: Duration
    ) async throws -> CommandResult {
        let process = Process()
        process.executableURL = executable
        process.arguments = arguments
        process.environment = environment
        process.standardInput = FileHandle.nullDevice
        let output = Pipe()
        process.standardOutput = output
        let errorFile = FileManager.default.temporaryDirectory.appending(path: "inkctl-\(UUID().uuidString).err")
        try Data().write(to: errorFile)
        defer { try? FileManager.default.removeItem(at: errorFile) }
        let errorHandle = try FileHandle(forWritingTo: errorFile)
        defer { try? errorHandle.close() }
        process.standardError = errorHandle
        let child = Child(process, reading: output.fileHandleForReading, limit: limit, grace: grace)
        // A cancelled task stops inkctl, so a cancelled copy ends at once and leaves only its
        // temporary file, which `pull` removes. A cancel before the start means it never starts.
        let stdout = try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Data, any Error>) in
                child.start(continuation)
            }
        } onCancel: {
            child.cancel()
        }
        try Task.checkCancellation()
        let stderr = (try? Data(contentsOf: errorFile)) ?? Data()
        return CommandResult(exitCode: process.terminationStatus, stdout: stdout, stderr: stderr)
    }

    /// One inkctl process whose start and stop are ordered by a lock, so a cancel that comes before
    /// `run()` keeps it from starting and one that comes after stops it; no signal is ever sent to a
    /// process that has not started or has ended.
    private final class Child: @unchecked Sendable {
        private enum State {
            case waiting, running, ended
        }

        private let process: Process
        private let reading: FileHandle
        private let limit: Duration
        private let grace: Duration
        private let lock = NSLock()
        private var state = State.waiting
        private var cancelled = false
        private var timedOut = false

        init(_ process: Process, reading: FileHandle, limit: Duration, grace: Duration) {
            self.process = process
            self.reading = reading
            self.limit = limit
            self.grace = grace
        }

        /// The end of inkctl comes from `terminationHandler`, never `waitUntilExit`: on a dispatch
        /// thread, `waitUntilExit` stayed blocked for minutes after inkctl had exited and been
        /// reaped, in about one of 640 short calls, so the edit queue never moved on (#317).
        func start(_ continuation: CheckedContinuation<Data, any Error>) {
            let exited = DispatchSemaphore(value: 0)
            process.terminationHandler = { _ in
                self.lock.withLock { self.state = .ended }
                exited.signal()
            }
            let launched: Result<Bool, any Error> = lock.withLock {
                guard !cancelled else { return .success(false) }
                // Set before the run, as a short command can end before `run()` returns.
                state = .running
                do {
                    try Self.run(process)
                    return .success(true)
                } catch {
                    state = .ended
                    return .failure(error)
                }
            }
            switch launched {
            case .failure(let error): continuation.resume(throwing: error)
            case .success(false): continuation.resume(throwing: CancellationError())
            case .success(true): finish(continuation, exited: exited)
            }
        }

        /// Waits for the end and the output. The output is read beside the wait: a stopped inkctl can
        /// leave a child of its own that keeps the pipe open, so a stop does not wait for the pipe.
        private func finish(_ continuation: CheckedContinuation<Data, any Error>, exited: DispatchSemaphore) {
            let output = Output()
            DispatchQueue.global().async {
                output.set(Result { try self.reading.readToEnd() ?? Data() })
                // Foundation on Linux keeps an ended `Process`, so its pipe would stay open.
                try? self.reading.close()
            }
            DispatchQueue.global().async {
                if exited.wait(timeout: .now() + self.limit.interval) == .timedOut {
                    self.stop { self.timedOut = true }
                    exited.wait()
                }
                let (cancelled, timedOut) = self.lock.withLock { (self.cancelled, self.timedOut) }
                if cancelled {
                    continuation.resume(throwing: CancellationError())
                } else if timedOut {
                    continuation.resume(throwing: OutputLost.timeLimit)
                } else {
                    continuation.resume(with: output.get().mapError { OutputLost.unreadable($0) })
                }
            }
        }

        /// Starts the process with no signal blocked. On Linux the child takes the signal mask of the
        /// thread that starts it, and a dispatch thread blocks SIGTERM, so `terminate()` never ended
        /// inkctl there (#905). Apple's `Process` gives the child a clean mask itself.
        private static func run(_ process: Process) throws {
            #if canImport(Glibc)
                var none = sigset_t()
                var threads = sigset_t()
                sigemptyset(&none)
                pthread_sigmask(SIG_SETMASK, &none, &threads)
                defer { pthread_sigmask(SIG_SETMASK, &threads, nil) }
            #endif
            try process.run()
        }

        func cancel() {
            stop { self.cancelled = true }
        }

        /// Asks inkctl to end, then kills it once the grace is over: a child that ignores the first
        /// signal kept the edit queue waiting without an end (#888).
        private func stop(_ why: () -> Void) {
            lock.withLock {
                guard state != .ended else { return }
                why()
                guard state == .running else { return }
                process.terminate()
                DispatchQueue.global().asyncAfter(deadline: .now() + grace.interval) {
                    self.lock.withLock {
                        if self.state == .running { kill(self.process.processIdentifier, SIGKILL) }
                    }
                }
            }
        }
    }

    /// What inkctl printed, set on one thread and waited for on another.
    private final class Output: @unchecked Sendable {
        private let ready = DispatchSemaphore(value: 0)
        private var result: Result<Data, any Error> = .success(Data())

        func set(_ result: Result<Data, any Error>) {
            self.result = result
            ready.signal()
        }

        func get() -> Result<Data, any Error> {
            ready.wait()
            return result
        }
    }
}

extension Duration {
    /// This duration in seconds, as Dispatch takes it.
    fileprivate var interval: TimeInterval { self / .seconds(1) }
}

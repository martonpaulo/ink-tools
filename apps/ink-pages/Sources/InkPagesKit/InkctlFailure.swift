// What a call to `inkctl` can fail with, apart from the part that runs it, so the rules that read a
// failure build where no program runs (#969).
import PortableFoundation

/// Why a call to inkctl gave no answer, each with a plain message and its next step.
public indirect enum InkctlFailure: Error, Sendable, Equatable {
    /// No `inkctl` in any folder the app looks in.
    case missing
    /// inkctl ran but reached no tablet (its exit 3, `unreachable`).
    case notConnected(String)
    /// The folder or note is not on the tablet (exit 4).
    case notFound(String)
    /// Anything else, with inkctl's own words.
    case failed(String)
    /// The owner cancelled the call; inkctl was stopped.
    case cancelled
    /// Device Link, which applies the Mac's edits and reads its requests, is turned off on the tablet:
    /// inkctl's `plugin_off`, read from the plugin list before it sends, so no call waits its limit (#579).
    case helperOff
    /// Device Link took the edit and stopped it, with how much of it the note holds and its words (#888).
    case refused(EditRefusal, String)
    /// The call can have changed the tablet and its answer was lost, so nobody knows what it did
    /// until the tablet is asked (#888). The failure inside is how the answer was lost; `ended` says
    /// Device Link knows the edit and runs it no more, so the note's bytes no longer change by it.
    case unanswered(InkctlFailure, ended: Bool)

    /// inkctl's exit codes the app tells apart (`inkctl --help`, exit codes).
    static let usageExit: Int32 = 2
    static let unreachableExit: Int32 = 3
    static let notFoundExit: Int32 = 4
    static let staleExit: Int32 = 7

    /// Reads inkctl's JSON error from standard output (`{"error": ..., "message": ...}`), else its
    /// standard error, so a failure never shows as an empty folder.
    public static func from(exitCode: Int32, stdout: Data, stderr: Data) -> InkctlFailure {
        struct Answer: Decodable {
            let error: String?
            let message: String?
        }
        let answer = try? JSONDecoder().decode(Answer.self, from: stdout)
        let errorText = String(bytes: stderr, encoding: .utf8)?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "inkctl: ", with: "")
        let message =
            answer?.message ?? (errorText?.isEmpty == false ? errorText : nil)
            ?? String(localized: "inkctl stopped with exit code \(exitCode) and gave no reason.")
        switch (answer?.error, exitCode) {
        case ("unreachable", _), (nil, unreachableExit): return .notConnected(message)
        case ("plugin_off", _): return .helperOff
        case ("not_found", _), (nil, notFoundExit): return .notFound(message)
        default: return .failed(message)
        }
    }

    /// Device Link's name for an edit that began before and whose end it does not know.
    static let editUnknown = "edit-unknown"

    /// Reads a failed `note edit`, whose `outcome` says what it left on the tablet: `not-sent`,
    /// `refused` with the counts, or `unknown` (#888). An answer with no outcome, as an older inkctl
    /// gives, or a refusal with no count says nothing of the note, so it counts as lost.
    static func fromEdit(_ result: CommandResult) -> InkctlFailure {
        struct Answer: Decodable {
            let outcome: String?
            let refusal: String?
            let written: Int?
            let partial: Bool?
        }
        let failure = from(exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr)
        if failure == .helperOff { return failure }
        let answer = try? JSONDecoder().decode(Answer.self, from: result.stdout)
        switch answer?.outcome {
        case "not-sent": return failure
        case "refused":
            guard let name = answer?.refusal, let written = answer?.written, let partial = answer?.partial else {
                return .unanswered(failure, ended: false)
            }
            return .refused(EditRefusal(name: name, written: written, partial: partial), failure.words)
        default: return .unanswered(failure, ended: answer?.refusal == editUnknown)
        }
    }

    /// Whether the call can have changed the tablet with no answer that says so.
    var lostItsAnswer: Bool {
        switch self {
        case .unanswered, .cancelled: true
        default: false
        }
    }
}

/// What one run of a command printed.
public struct CommandResult: Sendable, Equatable {
    public let exitCode: Int32
    public let stdout: Data
    public let stderr: Data

    public init(exitCode: Int32, stdout: Data, stderr: Data) {
        self.exitCode = exitCode
        self.stdout = stdout
        self.stderr = stderr
    }
}

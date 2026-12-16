import Foundation

/// A suite with a temporary folder of its own per test, removed when the test ends. A
/// `@MainActor` suite cannot derive from it, as it is not Sendable: it keeps its own folder.
open class FolderSuite {
    public let folder: URL

    public init(_ name: String) throws {
        folder = try FakeTablet.makeFolder(name)
    }

    deinit {
        try? FileManager.default.removeItem(at: folder)
    }
}

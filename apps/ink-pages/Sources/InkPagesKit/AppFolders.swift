import PortableFoundation

/// The app's own folders inside Application Support, named once (#461).
public enum AppFolders {
    /// The bundle identifier, also the name of the folder that holds the copies from the tablet.
    public static let identifier = "com.martonpaulo.inktools.inkpages"
    /// The folder named for the app: backups and pictures waiting to be inserted.
    public static let named = "Ink Pages"

    /// The user's Application Support folder, made when it is missing. Only the app itself gets it:
    /// a test process gets a temporary one, as a folder a test left under the app's name would keep
    /// an earlier name's backups from moving to it (#931).
    public static func support(files: FileManager = .default) throws -> URL {
        guard isTheApp else {
            let folder = standIn(files).appending(path: "Application Support", directoryHint: .isDirectory)
            try files.createDirectory(at: folder, withIntermediateDirectories: true)
            return folder
        }
        return try files.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    }

    /// The user's Caches folder, where the OCR index lives; nil when the system names none. A
    /// temporary one outside the app, as `support` says.
    public static func caches(files: FileManager = .default) -> URL? {
        guard isTheApp else { return standIn(files).appending(path: "Caches", directoryHint: .isDirectory) }
        return files.urls(for: .cachesDirectory, in: .userDomainMask).first
    }

    private static let isTheApp = Bundle.main.bundleIdentifier == identifier

    private static func standIn(_ files: FileManager) -> URL {
        files.temporaryDirectory.appending(path: "\(identifier)-outside-the-app", directoryHint: .isDirectory)
    }

    /// The OCR index of each note read on the Mac.
    public static func index(in caches: URL) -> URL {
        caches.appending(path: "\(identifier)/Index", directoryHint: .isDirectory)
    }

    public static func backups(in support: URL) -> URL {
        support.appending(path: "\(named)/Backups", directoryHint: .isDirectory)
    }

    public static func pictures(in support: URL) -> URL {
        support.appending(path: "\(named)/Pictures", directoryHint: .isDirectory)
    }

    public static func fromTablet(in support: URL) -> URL {
        support.appending(path: "\(identifier)/From Tablet", directoryHint: .isDirectory)
    }

    /// The disk the files under `folders` take, for Settings › Tablet (#485, #496): zero for a
    /// folder that does not exist, as nothing is kept there yet, and `nil` when a folder could not
    /// be read, never a size that leaves part of it out.
    public static func bytes(of folders: [URL], files: FileManager = .default) -> Int64? {
        var total: Int64 = 0
        var unreadable = false
        for folder in folders where files.fileExists(atPath: folder.path(percentEncoded: false)) {
            let keys: [URLResourceKey] = [.totalFileAllocatedSizeKey, .isRegularFileKey]
            guard
                let items = files.enumerator(
                    at: folder, includingPropertiesForKeys: keys, options: [],
                    errorHandler: { _, _ in
                        unreadable = true
                        return true
                    })
            else { return nil }
            for case let item as URL in items {
                guard let values = try? item.resourceValues(forKeys: Set(keys)) else {
                    unreadable = true
                    continue
                }
                if values.isRegularFile == true { total += Int64(values.totalFileAllocatedSize ?? 0) }
            }
        }
        return unreadable ? nil : total
    }
}

/// Moves what a build under an earlier name of the app kept to the present names, once (#461,
/// #931): its two Application Support folders and its defaults. Its Caches folder holds only the
/// OCR index, made again from the note, so it goes to the Trash instead (#650).
public enum LegacyNames {
    /// One name the app had.
    public struct Name: Equatable, Sendable {
        /// The folder named for the app.
        public let named: String
        /// The bundle identifier, also the name of its copies' folder and its Caches folder.
        public let identifier: String
        /// The defaults domain: the bundle identifier, or a test's own file.
        public let domain: String

        public init(named: String, identifier: String, domain: String? = nil) {
            self.named = named
            self.identifier = identifier
            self.domain = domain ?? identifier
        }
    }

    /// Every earlier name, newest first: the newest one found holds the latest files, so it moves.
    public static let earlier = [
        Name(named: "Note Editor", identifier: "com.martonpaulo.inktools.noteeditor"),
        Name(named: "Ink Notebook Editor", identifier: "com.martonpaulo.inktools.notebookeditor"),
    ]

    /// What one migration did with each old place.
    public enum Outcome: Equatable, Sendable {
        /// Nothing under the old name: a first launch, or already migrated.
        case nothingToMove
        case moved
        /// The new place already exists, so the old one stays as it is.
        case keptBoth
        /// Moved to the Trash, where the user can still take it back (#650).
        case trashed
        /// The old place stays as it is; the next launch tries again.
        case failed(String)
        /// A newer name's place failed to move, so this older one waits for it.
        case waits
    }

    /// What happened to the places of one earlier name.
    public struct Report: Equatable, Sendable {
        public var named: Outcome
        public var identifier: Outcome
        public var defaults: Outcome
        public var caches: Outcome

        public init(named: Outcome, identifier: Outcome, defaults: Outcome, caches: Outcome = .nothingToMove) {
            self.named = named
            self.identifier = identifier
            self.defaults = defaults
            self.caches = caches
        }
    }

    /// Moves the item at a URL to the Trash; a test passes a folder of its own.
    public typealias Trash = @Sendable (URL) throws -> Void

    /// For each of `names`, newest first: moves `support/<named>` and `support/<identifier>` to the
    /// present names when the new one is missing, and copies its defaults domain into `newDomain`
    /// when that one has no values; with `caches`, the user's Caches folder, moves
    /// `caches/<identifier>` to the Trash. Never deletes or overwrites. One report per name, in the
    /// order of `names`.
    public static func migrate(
        support: URL, caches: URL? = nil, defaults: UserDefaults = .standard,
        newDomain: String = AppFolders.identifier, names: [Name] = earlier, files: FileManager = .default,
        trash: Trash
    ) -> [Report] {
        var namedFailed = false
        var identifierFailed = false
        return names.map { name in
            Report(
                named: move(
                    support.appending(path: name.named), to: support.appending(path: AppFolders.named),
                    after: &namedFailed, files: files),
                identifier: move(
                    support.appending(path: name.identifier), to: support.appending(path: AppFolders.identifier),
                    after: &identifierFailed, files: files),
                defaults: copyDomain(from: name.domain, to: newDomain, in: defaults),
                caches: caches.map { discard($0.appending(path: name.identifier), files: files, trash: trash) }
                    ?? .nothingToMove)
        }
    }

    /// Moves `old` to the Trash; a failure leaves it as it is and says why.
    static func discard(_ old: URL, files: FileManager, trash: Trash) -> Outcome {
        guard files.fileExists(atPath: old.path) else { return .nothingToMove }
        do {
            try trash(old)
            return .trashed
        } catch {
            return .failed("\(old.lastPathComponent): \(error.localizedDescription)")
        }
    }

    /// `failed` says a newer name's move failed: an older folder in its place would keep the newest
    /// files out for good.
    static func move(_ old: URL, to new: URL, after failed: inout Bool, files: FileManager) -> Outcome {
        guard files.fileExists(atPath: old.path) else { return .nothingToMove }
        guard !files.fileExists(atPath: new.path) else { return .keptBoth }
        guard !failed else { return .waits }
        do {
            try files.moveItem(at: old, to: new)
            return .moved
        } catch {
            failed = true
            return .failed("\(old.lastPathComponent): \(error.localizedDescription)")
        }
    }

    static func copyDomain(from old: String, to new: String, in defaults: UserDefaults) -> Outcome {
        guard let values = defaults.persistentDomain(forName: old), !values.isEmpty else { return .nothingToMove }
        if let current = defaults.persistentDomain(forName: new), !current.isEmpty { return .keptBoth }
        defaults.setPersistentDomain(values, forName: new)
        return .moved
    }
}

extension NoteBackups {
    /// The app's own backups folder: Application Support/Ink Pages/Backups.
    public static func standard(files: FileManager = .default) throws -> NoteBackups {
        NoteBackups(folder: AppFolders.backups(in: try AppFolders.support(files: files)))
    }
}

extension UserDefaults: RoutePinStore {}

extension TabletRoutePin {
    /// The pin kept in the app's own settings.
    public convenience init() {
        self.init(store: UserDefaults.standard)
    }
}

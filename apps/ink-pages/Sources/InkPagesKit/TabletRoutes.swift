import PortableFoundation

// The adapters of `TabletRoute`, one per route of Settings › Tablet (owner, 2026-11-27, #496). A
// route not built yet declares what it will need and allow, and reads off; its issue fills it in.

/// A `.note` file already on this Mac: read here; a new note waits for #339 and an edit saved here
/// for #362.
public struct FileRoute: TabletRoute {
    public let id = "file"
    public let capabilities: Set<RouteCapability> = [.read, .create, .saveOnMac]
    public let requirements: [RouteRequirement] = [.noteFileOnMac]
    public let registryItems = ["notefile.format-versions"]
    public let speed = RouteSpeed.instant
    public let memory = RouteMemory.drawnPages
    public let folders: [URL]

    /// `index`: the folder of the text index of every note read.
    public init(index: URL) {
        folders = [index]
    }

    /// The issue that builds the Mac's writer, which saving an edit on the Mac waits for.
    public static let macWriterIssue = 362
    /// The issue that builds a new note.
    public static let newNoteIssue = 339

    public func status(for capability: RouteCapability) -> RouteStatus {
        switch capability {
        case .saveOnMac: .notBuilt(issue: Self.macWriterIssue)
        case .create: .notBuilt(issue: Self.newNoteIssue)
        default: .available
        }
    }
}

/// Advanced mode as it runs today: adb by USB or Wi-Fi through the developer tool `inkctl`, and
/// the helper inside Device Link for edits; #498 builds it into the app.
public struct InkctlRoute: TabletRoute {
    public let id = "advancedAdb"
    public let capabilities: Set<RouteCapability> = [.read, .create, .sendToTablet, .sendToMac, .saveOnTablet]
    public let requirements: [RouteRequirement] = [.sideloadingOn, .deviceLinkPlugin, .cableOrWiFi]
    public let registryItems = ["notefile.format-versions", "storage.helper-channel"]
    public let speed = RouteSpeed.cableOrWiFi
    public let memory = RouteMemory.drawnPagesAndInkctl
    public let folders: [URL]
    private let inkctl: @Sendable () -> Bool

    /// `copies`: the copies from the tablet and their backups; `inkctlFound` looks for inkctl now.
    public init(copies: [URL], inkctlFound: @escaping @Sendable () -> Bool) {
        folders = copies
        inkctl = inkctlFound
    }

    /// The issue that builds Advanced mode into the app, so it no longer needs inkctl.
    public static let builtInIssue = 498
    /// The issue that sends a note from this Mac to the tablet.
    public static let sendIssue = 504

    public func status(for capability: RouteCapability) -> RouteStatus {
        guard inkctl() else { return .notBuilt(issue: Self.builtInIssue) }
        return switch capability {
        case .create: .notBuilt(issue: FileRoute.newNoteIssue)
        case .sendToTablet: .notBuilt(issue: Self.sendIssue)
        default: .available
        }
    }
}

/// A route not built yet: it declares what it will need and allow, uses no registry item or
/// folder, and reads off with the issue that builds it.
public protocol UnbuiltRoute: TabletRoute {
    /// The issue that builds the route.
    var issue: Int { get }
}

extension UnbuiltRoute {
    public var registryItems: [String] { [] }
    public var folders: [URL] { [] }
    public var memory: RouteMemory { .nothing }
    public func status(for capability: RouteCapability) -> RouteStatus { .notBuilt(issue: issue) }
}

/// The tablet's own Browse & Access over Wi-Fi (#497): nothing installed on the tablet.
public struct BrowseAccessRoute: UnbuiltRoute {
    public let id = "browseAccess"
    public let capabilities: Set<RouteCapability> = [.read, .create, .sendToTablet, .sendToMac]
    public let requirements: [RouteRequirement] = [.sameWiFi, .browseAndAccessOn]
    public let speed = RouteSpeed.wiFi
    public let issue = 497
    public init() {}
}

/// The Device Link plugin, which Ink Pages reaches with the LocalSend protocol itself (#493).
public struct DeviceLinkRoute: UnbuiltRoute {
    public let id = "deviceLink"
    public let capabilities: Set<RouteCapability> = [.read, .create, .sendToTablet, .sendToMac, .saveOnTablet]
    public let requirements: [RouteRequirement] = [.deviceLinkPlugin, .sameWiFi]
    public let speed = RouteSpeed.wiFi
    public let issue = 493
    public init() {}
}

/// The person's Supernote Cloud account (#363), which applies an edit on the tablet's behalf.
public struct SupernoteCloudRoute: UnbuiltRoute {
    public let id = "supernoteCloud"
    public let capabilities: Set<RouteCapability> = [.read, .sendToMac, .saveInCloud]
    public let requirements: [RouteRequirement] = [.cloudAccount]
    public let speed = RouteSpeed.internet
    public let issue = 363
    public init() {}
}

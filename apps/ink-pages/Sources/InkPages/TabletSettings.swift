import Foundation
import InkPagesKit
import NoteFormat
import SwiftUI

/// The routes the app registers, the pinned route and save place, and the disk each route uses:
/// one object for Settings › Tablet and File › Open from Tablet (#496). It holds no list of routes
/// of its own: the composition root hands it the adapters, and every word on screen comes from
/// `Copy`, keyed by what the adapters declare.
@Observable
final class TabletConnection {
    private(set) var routes: TabletRoutes
    /// The pinned route's id, or `nil` for Automatic; written at once, as every setting is.
    var pinID: String? {
        didSet { pin.id = pinID }
    }
    /// The chosen save place, or `nil` for the default.
    var destination: RouteCapability? {
        didSet { pin.destination = destination }
    }
    /// Each route's disk by id once measured; a route missing here is still being measured, and
    /// `.some(nil)` means a folder could not be read.
    private(set) var disk: [String: Int64?] = [:]

    private let pin: TabletRoutePin
    private let make: @Sendable () async -> TabletRoutes

    /// `make` builds the routes as they are now, off the main actor: it looks for inkctl again.
    init(pin: TabletRoutePin, routes: TabletRoutes, make: @escaping @Sendable () async -> TabletRoutes) {
        self.pin = pin
        self.routes = routes
        self.make = make
        pinID = pin.id
        destination = pin.destination
    }

    /// This Mac's routes, defaults and folders.
    static func system() -> TabletConnection {
        let support = (try? AppFolders.support()) ?? FileManager.default.temporaryDirectory
        let index = NoteIndexer.defaultStore().root
        let copies = [AppFolders.fromTablet(in: support), AppFolders.backups(in: support)]
        return TabletConnection(
            pin: TabletRoutePin(), routes: routes(index: index, copies: copies, inkctlFound: false)
        ) {
            await routes(index: index, copies: copies, inkctlFound: lookForInkctl())
        }
    }

    /// Whether this Mac has inkctl now, looked for off the main actor.
    @concurrent
    private static func lookForInkctl() async -> Bool {
        Inkctl.system().executable != nil
    }

    /// The registered adapters, in the order Settings › Tablet lists them.
    nonisolated static func routes(index: URL, copies: [URL], inkctlFound: Bool) -> TabletRoutes {
        TabletRoutes(
            [
                FileRoute(index: index),
                InkctlRoute(copies: copies, inkctlFound: { inkctlFound }),
                BrowseAccessRoute(),
                DeviceLinkRoute(),
                SupernoteCloudRoute(),
            ],
            level: { id in Registry.items.first { $0.id == id }?.level })
    }

    /// The route the app uses now: the pinned one, else the best available.
    var inUse: (any TabletRoute)? { routes.inUse(pin: pinID) }

    /// Why Open from Tablet cannot bring a note from the tablet, or `nil` when it can.
    var openFromTabletGate: OpenFromTabletGate? {
        guard let route = inUse, route.capabilities.contains(.sendToMac) else {
            if let route = inUse, route.id == pinID { return .pinnedMacOnly(route.id) }
            return .noRoute
        }
        return route.status(for: .sendToMac).isAvailable ? nil : .noRoute
    }

    /// Looks for inkctl again, then measures each route's folders, off the main actor.
    func refresh() async {
        routes = await make()
        for route in routes.all {
            let folders = route.folders
            disk[route.id] = .some(await Self.measure(folders))
        }
    }

    @concurrent
    private static func measure(_ folders: [URL]) async -> Int64? {
        AppFolders.bytes(of: folders)
    }
}

/// Why File › Open from Tablet shows a message instead of the tablet's notes (#496).
enum OpenFromTabletGate: Equatable {
    /// No registered route brings a note from the tablet now.
    case noRoute
    /// The pinned route opens notes on this Mac only.
    case pinnedMacOnly(String)
}

/// Settings › Tablet (#496): how Ink Pages reaches the tablet and where an edit is saved, then
/// one section per route with its status, what it needs and allows, its speed, its disk, its
/// memory and its device-access level, as the owner approved the screen (D124).
struct TabletSettingsView: View {
    /// The window's smallest and first size, in points, as the approved screen shows it.
    static let minimum = CGSize(width: 520, height: 420)
    static let ideal = CGSize(width: 650, height: 720)

    @Bindable var connection: TabletConnection

    var body: some View {
        Form {
            Section {
                Picker(Copy.tabletRow(.connectWith), selection: $connection.pinID) {
                    Text(Copy.automatic(connection.routes.best.map { Copy.routeName($0.id) } ?? Copy.noRouteYet))
                        .tag(String?.none)
                    Divider()
                    ForEach(connection.routes.all, id: \.id) { route in
                        Text(Copy.routeName(route.id))
                            .tag(Optional(route.id))
                            .selectionDisabled(!route.status.isAvailable && route.id != connection.pinID)
                    }
                }
                Picker(Copy.tabletRow(.whereEditsAreSaved), selection: destination) {
                    if shownDestination == nil {
                        Text(Copy.noSavePlaceYet()).tag(RouteCapability?.none)
                    }
                    ForEach(connection.routes.destinations, id: \.self) { place in
                        let ready = connection.routes.canSave(at: place)
                        Text(ready ? Copy.savePlace(place) : Copy.savePlaceNotBuilt(place))
                            .tag(Optional(place))
                            .selectionDisabled(!ready)
                    }
                }
                // Inside the section, as the approved screen shows it (D124).
                Text(Copy.backupAlwaysKept)
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            ForEach(connection.routes.all, id: \.id) { route in
                RouteSection(route: route, level: connection.routes.level(of: route), disk: connection.disk[route.id])
            }
        }
        .formStyle(.grouped)
        // The window says the pane's name, where the «Ink Pages Settings…» button leads.
        .navigationTitle(Copy.tabletPane)
        .frame(
            minWidth: Self.minimum.width, idealWidth: Self.ideal.width, minHeight: Self.minimum.height,
            idealHeight: Self.ideal.height
        )
        .task { await connection.refresh() }
    }

    /// The place shown: the chosen one when a route saves there now, else the default.
    private var shownDestination: RouteCapability? {
        connection.routes.editDestination(chosen: connection.destination)
    }

    /// Shows the place in use and stores the person's choice.
    private var destination: Binding<RouteCapability?> {
        Binding(get: { shownDestination }, set: { connection.destination = $0 })
    }
}

/// One route's rows: each value with its label, the status dot with its words.
private struct RouteSection: View {
    let route: any TabletRoute
    let level: Int?
    /// `nil` while measuring; `.some(nil)` when a folder could not be read.
    let disk: Int64??

    var body: some View {
        Section(Copy.routeName(route.id)) {
            LabeledContent(Copy.tabletRow(.status)) {
                RouteStatusDot(status: route.status)
            }
            row(Copy.tabletRow(.needs), Copy.needs(route.requirements))
            row(Copy.tabletRow(.allows), allows)
            row(Copy.tabletRow(.speed), Copy.speed(route.speed))
            row(Copy.tabletRow(.disk), diskWords)
            row(Copy.tabletRow(.memory), Copy.memory(route.memory))
            row(Copy.tabletRow(.deviceAccess), level.map(Copy.accessLevel) ?? Copy.diskState(.none))
        }
    }

    private var allows: String {
        let built = RouteCapability.allCases.filter(route.capabilities.contains)
        let notBuilt = built.filter { if case .notBuilt = route.status(for: $0) { true } else { false } }
        return Copy.allows(built.filter { !notBuilt.contains($0) }, notYet: notBuilt)
    }

    private var diskWords: String {
        guard !route.folders.isEmpty else { return Copy.diskState(.none) }
        guard let disk else { return Copy.diskState(.measuring) }
        guard let bytes = disk else { return Copy.diskState(.unreadable) }
        return Copy.disk(route.id, bytes.formatted(.byteCount(style: .file, spellsOutZero: false)))
    }

    private func row(_ label: String, _ value: String) -> some View {
        LabeledContent(label) {
            Text(value)
                .multilineTextAlignment(.trailing)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// A status as a dot and its words, so the colour is never the only cue (interface standard rule
/// 13); an off route is grey, never red, since it is no failure (rule 15).
private struct RouteStatusDot: View {
    /// The dot's diameter and its space before the words, in points.
    static let diameter: CGFloat = 10
    static let spacing: CGFloat = 6

    let status: RouteStatus

    var body: some View {
        HStack(spacing: Self.spacing) {
            Circle()
                .fill(color)
                .frame(width: Self.diameter, height: Self.diameter)
                .accessibilityHidden(true)
            Text(Copy.routeStatus(status))
                .foregroundStyle(.primary)
        }
    }

    private var color: Color {
        switch status {
        case .available: .green
        case .stepMissing: .yellow
        case .notBuilt: .gray
        }
    }
}

/// The rows of Settings › Tablet, each labelled by `Copy.tabletRow`.
enum TabletSettingsRow {
    case connectWith, whereEditsAreSaved, status, needs, allows, speed, disk, memory, deviceAccess
}

/// What the Disk row says when it shows no size.
enum DiskState {
    case measuring, unreadable, none
}

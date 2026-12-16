import Foundation
import InkPagesKit
import InkPagesTestSupport
import Testing

@testable import InkPages

/// The words of Settings › Tablet and Open from Tablet's gate (#496): every route has its own
/// words, none sends the person to a terminal, and the gate follows the route in use.
@MainActor
@Suite struct TabletCopyTests {
    static func connection(inkctlFound: Bool, pin: String? = nil) -> TabletConnection {
        let routes = TabletConnection.routes(
            index: URL(filePath: "/nonexistent/Index"), copies: [URL(filePath: "/nonexistent/Copies")],
            inkctlFound: inkctlFound)
        let connection = TabletConnection(pin: TabletRoutePin(store: MemoryPinStore()), routes: routes) { routes }
        connection.pinID = pin
        return connection
    }

    /// Every word a route shows on either screen.
    static func words(_ connection: TabletConnection) -> [String] {
        connection.routes.all.flatMap { route in
            [
                Copy.routeName(route.id), Copy.routeStatus(route.status), Copy.needs(route.requirements),
                Copy.allows(Array(route.capabilities), notYet: Array(route.capabilities)), Copy.speed(route.speed),
                Copy.disk(route.id, "1 MB"),
            ]
        } + RouteCapability.saveDestinations.map(Copy.savePlaceNotBuilt)
            + [Copy.missingTitle, Copy.missingNext, Copy.pinnedMacOnlyTitle, Copy.pinnedMacOnlyNext("file")]
    }

    @Test func everyRouteHasItsOwnName() {
        let routes = Self.connection(inkctlFound: true).routes.all
        let names = routes.map { Copy.routeName($0.id) }
        #expect(Set(names).count == names.count)
        #expect(zip(routes, names).allSatisfy { $0.id != $1 }, "a route shows its id: \(names)")
    }

    /// Acceptance criterion 4: no mode asks the person to open a terminal.
    @Test(arguments: [true, false])
    func noWordSendsThePersonToATerminal(inkctlFound: Bool) {
        for text in Self.words(Self.connection(inkctlFound: inkctlFound)) {
            for word in ["terminal", "readme", "inkctl", "adb", "install"] {
                #expect(!text.lowercased().contains(word), "\(text)")
            }
        }
    }

    @Test func openFromTabletOpensWhenTheRouteInUseBringsNotesFromTheTablet() {
        #expect(Self.connection(inkctlFound: true).openFromTabletGate == nil)
        #expect(Self.connection(inkctlFound: true, pin: "advancedAdb").openFromTabletGate == nil)
    }

    @Test func openFromTabletSaysWhyWithoutARouteToTheTablet() {
        #expect(Self.connection(inkctlFound: false).openFromTabletGate == .noRoute)
        #expect(Self.connection(inkctlFound: true, pin: "file").openFromTabletGate == .pinnedMacOnly("file"))
        // A pinned route not built yet has no step the file message names.
        #expect(Self.connection(inkctlFound: true, pin: "deviceLink").openFromTabletGate == .noRoute)
        // A pin an older or newer build stored reads as Automatic.
        #expect(Self.connection(inkctlFound: true, pin: "gone").openFromTabletGate == nil)
    }

    @Test func aPinIsKeptAtOnce() {
        let store = MemoryPinStore()
        let routes = TabletConnection.routes(index: URL(filePath: "/nonexistent"), copies: [], inkctlFound: true)
        let connection = TabletConnection(pin: TabletRoutePin(store: store), routes: routes) { routes }
        connection.pinID = "file"
        connection.destination = .saveOnTablet
        #expect(store.values[TabletRoutePin.key] as? String == "file")
        #expect(store.values[TabletRoutePin.destinationKey] as? String == "saveOnTablet")
        connection.pinID = nil
        #expect(store.values[TabletRoutePin.key] == nil)
    }

    @Test func aFolderThatDoesNotExistMeasuresZeroAndTheDiskIsMeasuredOnRefresh() async {
        let connection = Self.connection(inkctlFound: true)
        #expect(connection.disk["file"] == nil)
        await connection.refresh()
        #expect(connection.disk["file"] == .some(0))
        #expect(connection.disk["advancedAdb"] == .some(0))
    }
}

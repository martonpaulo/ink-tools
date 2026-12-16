import Foundation
import InkPagesKit
import InkPagesTestSupport
import SwiftUI
import Testing

@testable import InkPages

// Settings › Tablet's renders, beside RenderTests.swift to keep that file under SwiftLint's length;
// `make renders` reads the groups of every RenderTests*.swift file.
extension RenderTests {
    static let settingsSizes: [(name: String, size: CGSize)] = [
        ("small", CGSize(width: 520, height: 420)),
        ("default", CGSize(width: 650, height: 720)),
        ("large", CGSize(width: 900, height: 1000)),
    ]

    /// Settings › Tablet with Advanced mode found, missing, and the file route pinned; Open from
    /// Tablet with no route to the tablet and with the file route pinned (#496, approved as D124).
    @Test func tabletSettingsStates() async throws {
        let cases: [(String, Bool, String?)] = [
            ("tablet-settings-inkctl-found", true, nil),
            ("tablet-settings-inkctl-missing", false, nil),
            ("tablet-settings-file-pinned", true, "file"),
        ]
        for (name, found, pin) in cases {
            let connection = Self.connection(inkctlFound: found, pin: pin, folders: scratch)
            await connection.refresh()
            try await render(name, Self.settingsSizes) { TabletSettingsView(connection: connection) }
        }
        for (name, found, pin) in [
            ("open-from-tablet-no-route", false, String?.none), ("open-from-tablet-file-pinned", true, "file"),
        ] {
            let browser = TabletBrowser(
                inkctl: Inkctl(executable: nil, environment: [:]), copies: TabletCopyLocation(root: scratch))
            let connection = Self.connection(inkctlFound: found, pin: pin)
            try await render(name, Self.tabletSizes) {
                OpenFromTabletView(browser: quiet(browser), connection: connection)
            }
        }
    }

    /// A connection with its pin in memory and its folders under `folders`, so a render reads
    /// nothing of this Mac's own settings or folders.
    static func connection(inkctlFound: Bool, pin: String? = nil, folders: URL? = nil) -> TabletConnection {
        let root = folders ?? URL(filePath: "/nonexistent")
        let routes = TabletConnection.routes(
            index: root.appending(path: "Index"), copies: [root.appending(path: "Copies")], inkctlFound: inkctlFound)
        let connection = TabletConnection(pin: TabletRoutePin(store: MemoryPinStore()), routes: routes) { routes }
        connection.pinID = pin
        return connection
    }

    /// The browser as it stands, without the window's own reload when it appears.
    func quiet(_ browser: TabletBrowser) -> TabletBrowser {
        browser.loadsOnAppear = false
        return browser
    }

    /// Open from Tablet as it stands, with a route that brings notes from the tablet.
    func tabletWindow(_ browser: TabletBrowser) -> OpenFromTabletView {
        OpenFromTabletView(browser: quiet(browser), connection: Self.connection(inkctlFound: true))
    }
}

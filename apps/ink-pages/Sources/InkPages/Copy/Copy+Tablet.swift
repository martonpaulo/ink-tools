import Foundation
import InkPagesKit

/// Settings › Tablet's words (#496), as the owner approved the screen (D124).
nonisolated extension Copy {
    /// The Settings window's title, the pane's name.
    static let tabletPane = String(localized: "Tablet")

    /// The label of one of Settings › Tablet's rows.
    static func tabletRow(_ row: TabletSettingsRow) -> String {
        switch row {
        case .connectWith: String(localized: "Connect with")
        case .whereEditsAreSaved: String(localized: "Where edits are saved")
        case .status: String(localized: "Status")
        case .needs: String(localized: "Needs")
        case .allows: String(localized: "Allows")
        case .speed: String(localized: "Speed")
        case .disk: String(localized: "Disk")
        case .memory: String(localized: "Memory")
        case .deviceAccess: String(localized: "Device access")
        }
    }

    static func automatic(_ route: String) -> String { String(localized: "Automatic (\(route))") }

    /// Automatic's choice when no route is available.
    static let noRouteYet = String(localized: "no connection yet")

    /// The save place shown when no route can save an edit yet.
    static func noSavePlaceYet() -> String { String(localized: "Nowhere yet") }

    static let backupAlwaysKept = String(localized: "A backup of the note is always kept before an edit is saved.")

    /// The Disk row while the folders are measured, when one cannot be read, or with none.
    static func diskState(_ state: DiskState) -> String {
        switch state {
        case .measuring: String(localized: "Measuring…")
        case .unreadable: String(localized: "could not be measured")
        case .none: String(localized: "None")
        }
    }

    /// No route brings a note from the tablet: the same words as Open from Tablet's gate (#496).
    static let missingTitle = String(localized: "No connection to the tablet yet")
    static let missingNext = String(
        localized:
            "This beta cannot connect to a tablet on this Mac yet. You can open a .note file that is already here."
    )
    /// The button that opens a file on this Mac, where no connection can bring a note.
    static let openFile = String(localized: "Open File…")
    /// The pinned route opens notes on this Mac only (#496).
    static let pinnedMacOnlyTitle = String(localized: "This connection opens notes on this Mac only")
    static func pinnedMacOnlyNext(_ route: String) -> String {
        String(localized: "«\(route)» is chosen in Ink Pages Settings. Choose a connection that reaches the tablet.")
    }
    /// The button that opens Settings › Tablet.
    static let tabletSettings = String(localized: "Ink Pages Settings…")

    /// A route's name, keyed by its stable id; an id no adapter declares shows as itself.
    static func routeName(_ id: String) -> String {
        switch id {
        case "file": String(localized: "Note file on this Mac")
        case "advancedAdb": String(localized: "Advanced mode (cable or Wi-Fi)")
        case "browseAccess": String(localized: "Supernote Browse & Access (Wi-Fi)")
        case "deviceLink": String(localized: "Import & Export plugin (Wi-Fi)")
        case "supernoteCloud": String(localized: "Supernote Cloud")
        default: id
        }
    }

    static func routeStatus(_ status: RouteStatus) -> String {
        switch status {
        case .available: String(localized: "On")
        case .stepMissing(let step): String(localized: "One step missing · \(requirement(step))")
        case .notBuilt: String(localized: "Off · not built yet")
        }
    }

    static func requirement(_ requirement: RouteRequirement) -> String {
        switch requirement {
        case .noteFileOnMac: String(localized: "a .note file on this Mac")
        case .sameWiFi: String(localized: "the same Wi-Fi as this Mac")
        case .browseAndAccessOn: String(localized: "Browse & Access turned on on the tablet")
        case .cloudAccount: String(localized: "a Supernote Cloud account")
        case .deviceLinkPlugin: String(localized: "the Import & Export plugin on the tablet")
        case .sideloadingOn: String(localized: "Sideloading turned on on the tablet")
        case .cableOrWiFi: String(localized: "the USB cable or the same Wi-Fi")
        }
    }

    static func needs(_ requirements: [RouteRequirement]) -> String {
        requirements.map(requirement).joined(separator: ", ")
    }

    static func capability(_ capability: RouteCapability) -> String {
        switch capability {
        case .read: String(localized: "open notes")
        case .create: String(localized: "create notes")
        case .sendToTablet: String(localized: "send notes to the tablet")
        case .sendToMac: String(localized: "bring notes from the tablet")
        case .saveOnTablet: String(localized: "save edits on the tablet")
        case .saveOnMac: String(localized: "save edits on this Mac")
        case .saveInCloud: String(localized: "save edits in Supernote Cloud")
        }
    }

    /// What a connection does now, then what its issues still have to build (#896).
    static func allows(_ works: [RouteCapability], notYet: [RouteCapability]) -> String {
        let words = { (capabilities: [RouteCapability]) in capabilities.map(capability).joined(separator: ", ") }
        guard !notYet.isEmpty else { return words(works) }
        let later = String(localized: "Not yet: \(words(notYet))", comment: "Settings › Tablet, the Allows row")
        return works.isEmpty ? later : "\(words(works))\n\(later)"
    }

    static func speed(_ speed: RouteSpeed) -> String {
        switch speed {
        case .instant: String(localized: "Instant")
        case .cableOrWiFi: String(localized: "A few seconds per edit")
        case .wiFi: String(localized: "As fast as the Wi-Fi")
        case .internet: String(localized: "As fast as the internet")
        }
    }

    /// What a route keeps on disk and its measured size, keyed by the route's id.
    static func disk(_ id: String, _ size: String) -> String {
        switch id {
        case "file": String(localized: "Text index \(size)")
        case "advancedAdb": String(localized: "Copies from the tablet \(size)")
        default: size
        }
    }

    /// The Memory row; 66 MB is the most the drawn pages took (README › Memory).
    static func memory(_ memory: RouteMemory) -> String {
        switch memory {
        case .drawnPages: String(localized: "Up to 66 MB for the pages on screen")
        case .drawnPagesAndInkctl:
            String(localized: "Up to 66 MB for the pages on screen, and inkctl while it reaches the tablet")
        case .nothing: diskState(.none)
        }
    }

    static func accessLevel(_ level: Int) -> String { String(localized: "Level \(level)") }

    /// A save place in the «Where edits are saved» picker.
    static func savePlace(_ place: RouteCapability) -> String {
        switch place {
        case .saveOnMac: String(localized: "On this Mac")
        case .saveInCloud: String(localized: "In Supernote Cloud")
        default: String(localized: "On the tablet")
        }
    }

    static func savePlaceNotBuilt(_ place: RouteCapability) -> String {
        String(localized: "\(savePlace(place)) (not built yet)")
    }
}

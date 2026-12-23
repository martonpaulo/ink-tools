// swift-tools-version: 6.0
// NoteFormat reads a `.note` notebook file and draws its pages (#261).
import PackageDescription

let package = Package(
    name: "NoteFormat",
    platforms: [.macOS(.v15)],
    products: [
        .library(name: "NoteFormat", targets: ["NoteFormat"]),
        .library(name: "PortableFoundation", targets: ["PortableFoundation"]),
        .executable(name: "note-render", targets: ["note-render"]),
        .executable(name: "note-tool", targets: ["note-tool"]),
    ],
    targets: [
        // One source for macOS, Linux and WebAssembly (#969): Foundation, or its small part and what
        // that part lacks. The tests compare the second with the first.
        .target(name: "FoundationGaps"),
        // Only the WebAssembly build imports FoundationGaps, yet the dependency has no platform condition:
        // SwiftPM of Xcode 27.1 applies one to the tests' own dependency too, and never builds the module.
        .target(name: "PortableFoundation", dependencies: ["FoundationGaps"]),
        .target(name: "NoteFormat", dependencies: ["PortableFoundation"]),
        .executableTarget(name: "note-render", dependencies: ["NoteFormat"]),
        .executableTarget(name: "note-tool", dependencies: ["NoteFormat"]),
        .testTarget(
            name: "NoteFormatTests", dependencies: ["NoteFormat", "FoundationGaps"],
            resources: [.copy("Fixtures")]),
    ]
)

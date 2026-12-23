// swift-tools-version:6.3
// The core of Ink Pages: the rules over the NoteFormat reader beside it (#261), which its browser
// extension runs as WebAssembly (#970). It has no window, and builds on Linux and the Mac.
import PackageDescription

let swiftSettings: [SwiftSetting] = [
    .swiftLanguageMode(.v6),
    .treatAllWarnings(as: .error),
]

// The WebAssembly build adds the calls the browser extension makes (#969).
let webAssembly = Context.environment["INK_PAGES_WASM"] == "1"

let noteFormat: Target.Dependency = .product(name: "NoteFormat", package: "NoteFormat")

let coreTargets: [Target] = [
    // Pure logic: PortableFoundation only, CoreGraphics in a `+Apple` file (AGENTS.md,
    // Validation). It keeps the nonisolated default, so its callers decide isolation.
    .target(
        name: "InkPagesKit",
        dependencies: [.product(name: "PortableFoundation", package: "NoteFormat")],
        path: "Sources/InkPagesKit",
        swiftSettings: swiftSettings
    ),
    // The fixtures and the fakes of the rule tests.
    .target(
        name: "InkPagesTestSupport",
        dependencies: ["InkPagesKit", noteFormat],
        path: "Tests/InkPagesTestSupport",
        swiftSettings: swiftSettings
    ),
    .testTarget(
        name: "InkPagesKitTests",
        dependencies: ["InkPagesKit", "InkPagesTestSupport", noteFormat],
        path: "Tests/InkPagesKitTests",
        swiftSettings: swiftSettings
    ),
    // What the reader and the rules make of a note, as text: scripts/wasm-check.sh compares the
    // WebAssembly build's with the native build's (#969).
    .executableTarget(
        name: "note-facts",
        dependencies: ["InkPagesKit", noteFormat],
        path: "Sources/note-facts",
        swiftSettings: swiftSettings
    ),
]

// The same reader and rules as calls for the browser extension (#970): a library with no `main`, so its
// functions stay callable after it starts.
let pageTargets: [Target] = [
    .executableTarget(
        name: "page-reader",
        dependencies: ["InkPagesKit", noteFormat],
        path: "Sources/page-reader",
        swiftSettings: swiftSettings,
        linkerSettings: [.unsafeFlags(["-Xclang-linker", "-mexec-model=reactor"])]
    )
]

let package = Package(
    name: "InkPages",
    platforms: [
        .macOS(.v26)
    ],
    dependencies: [
        .package(path: "NoteFormat")
    ],
    targets: coreTargets + (webAssembly ? pageTargets : [])
)

// swift-tools-version:6.3
// Ink Pages: a macOS document app that opens a `.note` notebook read-only (#262). It draws
// pages with the NoteFormat reader beside it (#261).
import PackageDescription

let swiftSettings: [SwiftSetting] = [
    .swiftLanguageMode(.v6),
    .treatAllWarnings(as: .error),
]

// The app and its tests need macOS frameworks. Linux has none, and INK_PAGES_CORE_ONLY=1 leaves both
// out on a Mac too, so `make core-test` builds the rules and their tests with no window (#905).
#if os(Linux)
    let coreOnly = true
#else
    let coreOnly = Context.environment["INK_PAGES_CORE_ONLY"] == "1"
#endif

// The WebAssembly build has the rules and no computer around them: no process, no settings, no
// folder of the app and no locale data (#969).
let webAssembly = Context.environment["INK_PAGES_WASM"] == "1"
let computerOnly = [
    "AppFolders.swift", "AppFolders+Apple.swift", "DateText.swift", "Inkctl.swift", "InkctlProcess.swift",
    "NoteIndexStore.swift",
]

let noteFormat: Target.Dependency = .product(name: "NoteFormat", package: "NoteFormat")

let coreTargets: [Target] = [
    // Pure logic: PortableFoundation or Foundation only, CoreGraphics in a `+Apple` file (AGENTS.md,
    // Validation). It keeps the nonisolated default, so its callers decide isolation.
    .target(
        name: "InkPagesKit",
        dependencies: [.product(name: "PortableFoundation", package: "NoteFormat")],
        path: "Sources/InkPagesKit",
        exclude: webAssembly ? computerOnly : [],
        swiftSettings: swiftSettings
    ),
    // The fixtures and the fakes the test targets share: never the app, so the rule tests build
    // without it.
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
        exclude: ["fake-inkctl.sh"],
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

let appTargets: [Target] = [
    .executableTarget(
        name: "InkPages",
        dependencies: ["InkPagesKit", noteFormat],
        path: "Sources/InkPages",
        swiftSettings: swiftSettings + [.defaultIsolation(MainActor.self)]
    ),
    .testTarget(
        name: "InkPagesTests",
        dependencies: ["InkPages", "InkPagesKit", "InkPagesTestSupport", noteFormat],
        path: "Tests/InkPagesTests",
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
    targets: coreTargets + (webAssembly ? pageTargets : []) + (coreOnly ? [] : appTargets)
)

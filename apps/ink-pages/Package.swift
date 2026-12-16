// swift-tools-version:6.4
// Ink Pages: a macOS document app that opens a `.note` notebook read-only (#262). It draws
// pages with the NoteFormat reader beside it (#261).
import PackageDescription

let swiftSettings: [SwiftSetting] = [
    .swiftLanguageMode(.v6),
    .treatAllWarnings(as: .error),
]

let package = Package(
    name: "InkPages",
    platforms: [
        .macOS(.v27)
    ],
    dependencies: [
        .package(path: "NoteFormat")
    ],
    targets: [
        // Pure logic: Foundation and CoreGraphics value types only (AGENTS.md, Validation). It keeps
        // the nonisolated default, so its callers decide isolation.
        .target(
            name: "InkPagesKit",
            path: "Sources/InkPagesKit",
            swiftSettings: swiftSettings
        ),
        .executableTarget(
            name: "InkPages",
            dependencies: [
                "InkPagesKit",
                .product(name: "NoteFormat", package: "NoteFormat"),
            ],
            path: "Sources/InkPages",
            swiftSettings: swiftSettings + [.defaultIsolation(MainActor.self)]
        ),
        // The fixtures and the fakes the test targets share (#905): never the app, so the rule tests
        // build without it.
        .target(
            name: "InkPagesTestSupport",
            dependencies: [
                "InkPagesKit",
                .product(name: "NoteFormat", package: "NoteFormat"),
            ],
            path: "Tests/InkPagesTestSupport",
            swiftSettings: swiftSettings
        ),
        .testTarget(
            name: "InkPagesTests",
            dependencies: [
                "InkPages",
                "InkPagesKit",
                "InkPagesTestSupport",
                .product(name: "NoteFormat", package: "NoteFormat"),
            ],
            path: "Tests/InkPagesTests",
            swiftSettings: swiftSettings
        ),
    ]
)

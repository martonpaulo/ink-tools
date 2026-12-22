// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "mk", platforms: [.macOS(.v15)], dependencies: [.package(path: "../../../apps/ink-pages/NoteFormat")],
  targets: [.executableTarget(name: "mk", dependencies: ["NoteFormat"])])

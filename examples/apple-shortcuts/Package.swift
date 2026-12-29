// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "KnoloShortcuts",
    platforms: [.macOS("15.2")],
    products: [.library(name: "KnoloShortcuts", targets: ["KnoloShortcuts"])],
    targets: [
        .target(name: "KnoloShortcuts", resources: [.copy("Resources/Passage.js")]),
        .testTarget(name: "KnoloShortcutsTests", dependencies: ["KnoloShortcuts"]),
    ]
)

// swift-tools-version:5.9
import PackageDescription

let package = Package(
  name: "swift-verify",
  platforms: [.macOS(.v12), .iOS(.v15)],
  products: [
    .library(name: "KnoloVerify", targets: ["KnoloVerify"]),
    .executable(name: "knolo-swift-verify", targets: ["knolo-swift-verify"]),
  ],
  targets: [
    .target(name: "KnoloVerify"),
    .executableTarget(name: "knolo-swift-verify", dependencies: ["KnoloVerify"]),
    .testTarget(name: "KnoloVerifyTests", dependencies: ["KnoloVerify"]),
  ]
)

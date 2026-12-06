// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "GA4EventLint",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [
        .library(name: "GA4EventLint", targets: ["GA4EventLint"])
    ],
    targets: [
        .target(
            name: "GA4EventLint",
            resources: [.copy("Resources/ga4-rules.json")]
        ),
        .testTarget(
            name: "GA4EventLintTests",
            dependencies: ["GA4EventLint"],
            resources: [.copy("Resources/cases.json")]
        )
    ]
)

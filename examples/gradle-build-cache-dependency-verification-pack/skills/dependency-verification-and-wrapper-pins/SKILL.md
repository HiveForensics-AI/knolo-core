---
name: dependency-verification-and-wrapper-pins
description: Block tampered Maven/Gradle artifacts and pin exact Gradle Wrapper checksums.
---
# SHA-256 Dependency Verification & Wrapper Pinning

## Operational Guidance
- Commit gradle/verification-metadata.xml (generated with --write-verification-metadata sha256) and set distributionSha256Sum in gradle-wrapper.properties.
- Declare exclusive repository content filters in settings.gradle.kts so internal coordinates never leak lookups to public Maven Central.

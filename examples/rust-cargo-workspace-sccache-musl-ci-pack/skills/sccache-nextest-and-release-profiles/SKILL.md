---
name: sccache-nextest-and-release-profiles
description: Slash Rust CI build times while keeping production binaries fast and debuggable.
---
# sccache/mold Fast Builds, cargo-nextest & Thin-LTO Profiles

## Operational Guidance
- Pair sccache (backed by S3/GHA cache) with mold/lld linker and cargo-nextest for parallel per-test isolation and JUnit reporting.
- Use lto = thin, codegen-units = 1, and strip = debuginfo (with split-debuginfo archived for symbolication) on release builds.

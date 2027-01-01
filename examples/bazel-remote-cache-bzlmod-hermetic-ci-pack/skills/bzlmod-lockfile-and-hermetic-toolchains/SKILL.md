---
name: bzlmod-lockfile-and-hermetic-toolchains
description: Migrate off legacy WORKSPACE files and eliminate host-compiler drift across CI runners.
---
# Bzlmod MODULE.bazel.lock & Hermetic Toolchains

## Operational Guidance
- Commit MODULE.bazel and MODULE.bazel.lock in Git, register hermetic JDK/Go/Python/CC toolchains, and run builds with --lockfile_mode=error in CI.
- Avoid repository rules that probe ambient host PATH binaries or unpinned network URLs without sha256 integrity hashes.

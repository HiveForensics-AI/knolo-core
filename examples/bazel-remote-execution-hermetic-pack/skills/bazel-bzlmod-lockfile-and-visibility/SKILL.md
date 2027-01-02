---
name: bazel-bzlmod-lockfile-and-visibility
description: Keep Bazel module resolution reproducible and dependency graphs narrow with MODULE.bazel.lock and strict package visibility.
---
# Bzlmod Reproducibility & Package Visibility Guardrails

## Dependency Graph Hygiene
- Commit `MODULE.bazel.lock` and verify it in CI with `--lockfile_mode=error` so transitive dependency upgrades are explicit and reviewable.
- Default packages to `default_visibility = ["//visibility:private"]` and expose narrow `//pkg:public_api` targets instead of wide `//visibility:public` globs.
- Enforce `strict_deps` and `unused_deps` checks to keep incremental rebuild blast radius minimal.

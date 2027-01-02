---
name: bazel-hermetic-toolchains-and-env
description: Eliminate host-machine drift and cache poisoning by pinning toolchains, sysroots, and strict action environments in Bazel.
---
# Bazel Hermetic Toolchains & Action Environment Isolation

## Hermeticity Invariants
- Enable `--incompatible_strict_action_env` so ambient developer `PATH`, `LANG`, and shell variables never leak into action digests or cause cross-machine remote cache misses.
- Register explicit CC, Python, and JDK toolchains with pinned SHA-256 sysroots rather than relying on host `/usr/bin` binaries.
- Forbid network access and non-deterministic timestamps inside build actions (`--sandbox_default_allow_network=false`, `SOURCE_DATE_EPOCH=0`).

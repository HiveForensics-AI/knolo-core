---
name: hermetic-toolchains-and-action-digests
description: Eliminate host-environment leaks in Buck2 Starlark rules so local and remote execution share action cache hits.
---
# Hermetic Toolchain Pinning & Deterministic Action Digests

## Operational Guidance
- Avoid leaking host PATH, timestamps, or absolute checkout directories into Buck2 ctx.actions.run commands so identical inputs produce identical action digests across macOS/Linux developers and CI workers.
- Pin compilers, sysroots, and third-party packages via declarative toolchains and lockfiles so Buck2 remote execution workers run reproducible builds without pre-baked mutable host packages.

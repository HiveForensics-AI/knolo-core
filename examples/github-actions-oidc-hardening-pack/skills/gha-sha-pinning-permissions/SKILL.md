---
name: gha-sha-pinning-permissions
description: Pinning third-party actions to 40-char commit SHAs and locking default permissions to read-only.
---

# GitHub Actions Full-SHA Pinning & Least-Privilege GITHUB_TOKEN

## Workflow Supply-Chain Controls
- Pin every third-party action (`uses: org/action@<40-hex-sha> # v4.2.1`) to an immutable commit SHA instead of mutable tags (`@v4`) so an upstream tag compromise cannot hijack CI secrets.
- Set top-level `permissions: {}` (or `contents: read`) and grant write scopes (`id-token: write`, `packages: write`) only on the specific deploy job that requires them.

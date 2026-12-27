---
name: renovate-safe-automerge-and-major-review
description: Automate low-risk dependency updates safely with CI-gated automerge for minor/patch/digests while requiring human review for major bumps.
---
# Safe Automerge & Digest Pinning

## Automation Boundaries
- Enable `automerge: true` strictly for `patch` / `minor` / `pinDigest` updates on repositories with strong automated test suites and branch protection (`platformAutomerge: true`), and **never** automerge `major` updates or critical crypto/auth dependencies.
- Enable `pinDigests: true` for GitHub Actions (`uses: actions/checkout@<sha> # v4`) and Docker base images (`FROM node:22-slim@sha256:...`) so mutable tags cannot silently inject altered code.
- Enable `lockFileMaintenance` weekly to clean stale transitive sub-dependencies and patch indirect CVEs.

---
name: deno-lockfile-jsr-and-frozen-ci
description: Guarantee reproducible Deno builds and supply-chain integrity using deno.lock, --frozen=true, and exact JSR/npm version constraints.
---
# Lockfiles & JSR Supply-Chain Hygiene

## Reproducible Dependencies
- Commit `deno.lock` and enforce `--frozen=true` (`"lock": { "frozen": true }`) in CI and Docker builds so unreviewed transitive dependency changes fail the build immediately.
- Prefer `jsr:@scope/pkg@^1.2.3` and explicit `npm:` specifiers mapped centrally in `deno.json` `imports` rather than unversioned remote HTTP URLs scattered across source files.
- Run `deno publish --dry-run` before releasing JSR packages to verify fast-check explicit return types (no slow-types errors) and clean export graphs.

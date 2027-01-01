---
name: workspace-unification-and-supply-chain-gates
description: Eliminate duplicate crate compilations and block vulnerable or copyleft deps.
---
# Workspace Dependency Unification & cargo-deny/audit CI Gates

## Operational Guidance
- Centralize shared versions in root Cargo.toml [workspace.dependencies] with --locked enforced in CI so Cargo.lock drift fails fast.
- Run cargo deny check (advisories, licenses, bans, sources) and cargo clippy --all-targets -- -D warnings on every PR.

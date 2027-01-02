# Dragonfly Shared-Nothing Memory, Dash Table Sizing & Snapshot Durability Knowledge Pack

High-throughput Redis-compatible operations for Dragonfly thread-per-core memory budgets, Dash hash table overhead control, and forkless DFS snapshots.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `93201593aba7e754128c90848945397f2307ffd2c138fc0cc7fc9de08f92066a` |
| State   | `sha256-bab19bb7b1aef5bd3c5fc0a812a3a900e9069d2d472387e79c6813a7fa6ecbab` |
| Bundle  | `sha256-a16e38d8d2335b42df63d91240327c0cd776bfc138278c323e489458f606cb0d` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `dragonfly-shared-nothing-sizing` | Practical rules & verification checklist |
| `dragonfly-dash-table-eviction` | Practical rules & verification checklist |
| `dragonfly-forkless-snapshots-replication` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/dragonfly-memory-store-pack/build.mjs
node examples/dragonfly-memory-store-pack/verify.mjs
```

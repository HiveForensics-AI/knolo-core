# Dagster Software-Defined Assets, Partition Backfills & Asset Checks Knowledge Pack

Data platform engineering for Dagster asset lineage, partitioned backfill concurrency policies, and blocking asset quality checks.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `d54bd8d79b8193e35a0fd8c1c18c099bcff05b82f0ea02efae782af131e4c3a1` |
| State   | `sha256-3cea6439f1ce9120adb62d6f603cba22afc9b8a5ad5da885f2d273b08239affa` |
| Bundle  | `sha256-9d810bb1dce4c75a72dda2d7a40fb41a759ba14a2e7f0f90b330519dabb93c85` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `dagster-software-defined-assets` | Practical rules & verification checklist |
| `dagster-partition-backfill-concurrency` | Practical rules & verification checklist |
| `dagster-asset-checks-freshness` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/dagster-asset-orchestration-pack/build.mjs
node examples/dagster-asset-orchestration-pack/verify.mjs
```

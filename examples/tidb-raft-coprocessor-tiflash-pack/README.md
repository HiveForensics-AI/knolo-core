# TiDB Distributed Transactions, Hotspots & TiFlash HTAP Pack

An original Apache-2.0 Knowledge Pack for distributed SQL agents tuning TiDB pessimistic vs optimistic locking, AUTO_RANDOM hotspot avoidance, Coprocessor pushdown, and TiFlash analytical isolation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `f45819d236571a4413fe7c530861c1e66d26bbc1242b8084894cfa738e6bf4d2` |
| State   | `sha256-fd60c8a8a5cca77be27596f4c5a965dbdf08270ca93b3a61fb410d6eb60aaeb0` |
| Bundle  | `sha256-21d21e32fd3849c96577e752a0d7563951f7997f6412f829f627c73cf7c61249` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `auto-random-and-region-hotspot-prevention` | Practical rules & verification checklist |
| `pessimistic-transactions-and-gc-lifetime` | Practical rules & verification checklist |
| `tiflash-htap-isolation-and-plan-stability` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/tidb-raft-coprocessor-tiflash-pack/build.mjs
node examples/tidb-raft-coprocessor-tiflash-pack/verify.mjs
```

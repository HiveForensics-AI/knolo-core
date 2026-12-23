# Trino Distributed SQL Memory, Join Distribution & Fault-Tolerant Execution Pack

An original Apache-2.0 Knowledge Pack for analytics agents tuning Trino worker heap vs user-memory pools, broadcast vs partitioned joins, dynamic filtering, and fault-tolerant ETL spooling.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `c7a72698b7c519fccd272a3d9f0380e6b5cd80724454ece01c996a640bb63d87` |
| State   | `sha256-6cae3fb1e91250c2853622a2540af2d1154f36bd22e42acd3365c494bd7c2d4d` |
| Bundle  | `sha256-47b30f8a6f75ffea66ed5f968927fdca37bfa4e23290506d3699a1ba71c0e19e` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `memory-pools-and-join-distribution` | Practical rules & verification checklist |
| `fault-tolerant-execution-and-spilling` | Practical rules & verification checklist |
| `partition-pruning-and-small-files` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/trino-distributed-sql-memory-pack/build.mjs
node examples/trino-distributed-sql-memory-pack/verify.mjs
```

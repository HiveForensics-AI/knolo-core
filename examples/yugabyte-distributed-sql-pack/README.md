# YugabyteDB Tablet Splitting, Raft Placement & YSQL Query Tuning Knowledge Pack

Distributed PostgreSQL-compatible operations for YugabyteDB colocated tables, Raft leader placement & follower reads, and YSQL distributed join pushdown.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `45aee60b58d932be68b3fe3f51e39bb1e06461a9b6e2e31e2d6463a335706563` |
| State   | `sha256-a8053479c08da0dacd9a28780318e79060ca72cc19aec4d43ca5e2d2d4ff7f4f` |
| Bundle  | `sha256-357f0f5c71181f5818706f94b06a88ed977c42d2eaabb2a7e3cdfcc68fe8ec39` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `yugabyte-tablet-splitting-colocation` | Practical rules & verification checklist |
| `yugabyte-raft-placement-follower-reads` | Practical rules & verification checklist |
| `yugabyte-ysql-query-tuning` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/yugabyte-distributed-sql-pack/build.mjs
node examples/yugabyte-distributed-sql-pack/verify.mjs
```

# DuckDB & Parquet Query Tuning Pack

An original Apache-2.0 Knowledge Pack for data-engineering agents optimizing DuckDB memory limits, Parquet row-group pruning, predicate pushdown, and out-of-core spill behavior.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `9dd215e2b2b3b1d6f5633a51adf3dce32a4609435925b5a47484aca66d5fd7ac` |
| State   | `sha256-f3e0c698da96e5d576762e569c571fda6a5ebbfc884402c5627bd99ce2021459` |
| Bundle  | `sha256-cc6a643d8cae20869b786f78718386bf09a472ee43b86fefff9bc8accb0c7974` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `row-group-pruning-and-pushdown` | Practical rules & verification checklist |
| `memory-limits-and-out-of-core-spill` | Practical rules & verification checklist |
| `hive-partitioning-and-schema-union` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/duckdb-parquet-query-tuning-pack/build.mjs
node examples/duckdb-parquet-query-tuning-pack/verify.mjs
```

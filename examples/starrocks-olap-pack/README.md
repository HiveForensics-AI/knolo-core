# StarRocks Primary Key Tables, Materialized Views & Lakehouse Query Knowledge Pack

Focused operational guidance for StarRocks primary-key upsert tuning, asynchronous materialized view refresh isolation, and Iceberg/Hive external catalog query pruning.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `755a501b399cc92204b37c1a990b9dd36bb88e6190a5ece5c1d30e984027d29b` |
| State   | `sha256-e174910397811ab8d9d6b98e28fa7b7c086176f510470fc283e84d81b85a607e` |
| Bundle  | `sha256-8409d0991e9c4438e0114a780dea7058adf831cf327d336e7ccd2dbd9ef4ce82` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `starrocks-primary-key-compaction` | Practical rules & verification checklist |
| `starrocks-async-materialized-views` | Practical rules & verification checklist |
| `starrocks-lakehouse-catalog-pruning` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/starrocks-olap-pack/build.mjs
node examples/starrocks-olap-pack/verify.mjs
```

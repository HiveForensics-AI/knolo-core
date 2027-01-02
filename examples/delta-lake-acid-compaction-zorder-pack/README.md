# Delta Lake ACID Log, Vacuum Safety & Liquid Clustering Pack

An original Apache-2.0 Knowledge Pack for data engineering agents managing Delta Lake transaction logs, safe VACUUM retention windows, OPTIMIZE/Liquid Clustering compaction, and concurrent writer isolation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `83674774d9f3efdbfc5f73dec4ae24ed83730d58d88f7dc66f0b77a5a15ded1f` |
| State   | `sha256-bc9439132b62d7e86974838d1fbd154d02a0a438fcc2d5e56f0efba5868d8a27` |
| Bundle  | `sha256-6453b5b62323f02a33b0324ee51337c8d2f99710cf72f44bbd17cd20cd3da009` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `vacuum-retention-and-time-travel-safety` | Practical rules & verification checklist |
| `optimize-liquid-clustering-and-small-files` | Practical rules & verification checklist |
| `optimistic-concurrency-and-schema-evolution` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/delta-lake-acid-compaction-zorder-pack/build.mjs
node examples/delta-lake-acid-compaction-zorder-pack/verify.mjs
```

# ScyllaDB Shard-Per-Core, Compaction & Tombstone Safety Pack

An original Apache-2.0 Knowledge Pack for low-latency NoSQL agents optimizing ScyllaDB token/shard-aware drivers, ICS/TWCS compaction, large-partition detection, and repair scheduling.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `79a97d579103773bde3d22bf65a8298fce01025cc43bd505343198d765957b8e` |
| State   | `sha256-21dd619742264e93ed86f22556e0b3269cc8f2825badef94d79f44efdc6b3e57` |
| Bundle  | `sha256-a57096c4a1c3339897da9dafceb59aa2100d49124a58e325cda85d9ff662c271` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `shard-aware-drivers-and-hot-partitions` | Practical rules & verification checklist |
| `compaction-strategies-and-tombstone-limits` | Practical rules & verification checklist |
| `repairs-hints-and-prepared-statements` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/scylladb-shard-per-core-compaction-pack/build.mjs
node examples/scylladb-shard-per-core-compaction-pack/verify.mjs
```

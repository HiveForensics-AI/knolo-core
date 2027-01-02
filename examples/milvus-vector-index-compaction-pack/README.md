# Milvus Vector Index, Segment Compaction & Recall Tuning Pack

An original Apache-2.0 Knowledge Pack for AI platform agents tuning Milvus HNSW/IVF/DiskANN indexes, sealed-segment compaction, consistency levels, and filtered hybrid vector search.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `5860a9396b8e325fc1116e259c28b09f623197145152222ebfc7caa6465d6218` |
| State   | `sha256-2d4d445f64442e67adb5da30f47093a00c0d3d0c480515c1f072f921b1787674` |
| Bundle  | `sha256-63a7dc97458bd2d037ce59b28f5bdde6d1e0b449f730a30eeff815ee272058c1` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `hnsw-ivf-index-and-recall-tuning` | Practical rules & verification checklist |
| `segment-sealing-compaction-and-deletes` | Practical rules & verification checklist |
| `partition-keys-and-consistency-levels` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/milvus-vector-index-compaction-pack/build.mjs
node examples/milvus-vector-index-compaction-pack/verify.mjs
```

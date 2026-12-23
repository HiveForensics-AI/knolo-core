# Apache Flink Checkpointing, State TTL & Backpressure Pack

An original Apache-2.0 Knowledge Pack for streaming engineers tuning Flink RocksDB state backends, unaligned checkpoints, watermark idleness, and savepoint operator UID stability.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `424740c7a191dfa0fc5ee37f1d053fcae5640f21e0099d86d1a3ccb0a2610f5a` |
| State   | `sha256-b53c61c6d5f3fa2c5fdbe85c87cc0c242b7a7a5018023088f1770b479e7b6ee9` |
| Bundle  | `sha256-2adee7e897bb8813ce9a7c8f4413885ce5a423a76ea4c3cc7f41abd4064b2155` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `unaligned-checkpoints-and-backpressure` | Practical rules & verification checklist |
| `rocksdb-state-ttl-and-uid-stability` | Practical rules & verification checklist |
| `watermarks-idleness-and-late-data` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/apache-flink-checkpointing-backpressure-pack/build.mjs
node examples/apache-flink-checkpointing-backpressure-pack/verify.mjs
```

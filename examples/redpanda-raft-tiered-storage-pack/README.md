# Redpanda Raft Partitions, Tiered Storage & Producer Safety Pack

An original Apache-2.0 Knowledge Pack for streaming agents tuning Redpanda Raft partition density, Cloud Storage tiered spillover, idempotent Kafka clients, and Seastar I/O scheduling.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `e5877ad0d69bdb0896f2641b3e244f4320e1a17b0b3b3f27d71868c6256a649b` |
| State   | `sha256-379b30ffce78544e352165035a7f661a5716216918167cd3cc790f892727242a` |
| Bundle  | `sha256-d92c30ecec399ebbd11ddb66ab182da97f3244fa9e407c96ceece5c53146003e` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `tiered-storage-and-local-retention` | Practical rules & verification checklist |
| `raft-partition-density-and-acks-all` | Practical rules & verification checklist |
| `consumer-groups-and-maintenance-mode` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/redpanda-raft-tiered-storage-pack/build.mjs
node examples/redpanda-raft-tiered-storage-pack/verify.mjs
```

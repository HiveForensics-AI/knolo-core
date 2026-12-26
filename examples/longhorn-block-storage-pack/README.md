# Longhorn Replica Scheduling, Snapshot Pruning & Disaster Recovery Volumes Knowledge Pack

Kubernetes distributed block storage operations for Longhorn anti-affinity scheduling, automated snapshot cleanup, and cross-cluster DR volume activation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `b075402655cce7ad6118661725b1aa9de6dcc473662f9f7ebd5f8ea28b904f11` |
| State   | `sha256-42bcfeedd0b40fa2ad684a2cb63484fd792dc42677852b247143daf2de775386` |
| Bundle  | `sha256-bf1b54a90cdefbfa1d40566c3fdcc3f54d9e7658d0fb22715d154a2bd190a736` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `longhorn-replica-scheduling-locality` | Practical rules & verification checklist |
| `longhorn-snapshot-backup-pruning` | Practical rules & verification checklist |
| `longhorn-disaster-recovery-volumes` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/longhorn-block-storage-pack/build.mjs
node examples/longhorn-block-storage-pack/verify.mjs
```

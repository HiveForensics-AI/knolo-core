# Velero Kubernetes Backup, CSI Snapshot & DR Verification Pack

An original Apache-2.0 Knowledge Pack for SRE agents designing Velero schedules, CSI volume snapshots vs Kopia file-level backups, pre/post database hooks, and automated restore drills.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `44d6d49f233c90b912c450a088e007d38e866cdd98f34d6eb59562a4becbd7f1` |
| State   | `sha256-529c2b85a38729a036833d3ea5b65d165a99ea48754a052f6940836c2edc8739` |
| Bundle  | `sha256-5f942c773f752f837d779d4d839e17f9d976cd8f8c98f4b4490b889f87651573` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `csi-snapshots-vs-kopia-and-pvc-consistency` | Practical rules & verification checklist |
| `restore-drills-and-cross-cluster-portability` | Practical rules & verification checklist |
| `bsl-immutability-rbac-and-ttl-hygiene` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/velero-kubernetes-backup-restore-pack/build.mjs
node examples/velero-kubernetes-backup-restore-pack/verify.mjs
```

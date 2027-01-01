# MooseFS Distributed POSIX Filesystem, Master/Metalogger HA, Storage Classes & Trash Ops Pack

Original Apache-2.0 engineering runbook covering MooseFS Master RAM sizing, Metalogger recovery, Erasure Coding storage classes, and mfsexports security.

## Included Skills
- `master-ram-sizing-and-metalogger-backups` - Master RAM Sizing, Metalogger & Metadata Recovery
- `storage-classes-and-ec-vs-replication` - Storage Classes, Goal/EC Policies & Label Topology
- `mfsexports-and-trash-retention-guardrails` - mfsexports.cfg Isolation & Trash Time Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 627bd2f75e9fb2b844aeaa0e7f8fc81548e5ea2c3a0e4ab827b98a90e41fc512`)
- Verified `stateRoot`: `sha256-cc8feb76e615bc1206854363d1f169f9cad9ff97882522f809e7774da0ca9d28`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/moosefs-distributed-posix-trash-ec-storage-pack/build.mjs
node examples/moosefs-distributed-posix-trash-ec-storage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).

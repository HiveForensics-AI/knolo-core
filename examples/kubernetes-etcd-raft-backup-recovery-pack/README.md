# Kubernetes etcd Raft Quorum, Defragmentation & Snapshot Restore Knowledge Pack

Apache-2.0 cluster administration pack for Kubernetes etcd disk latency, quota/defrag maintenance, encryption-at-rest key rotation, and disaster snapshot recovery.

## Included Skills
- `etcd-raft-disk-quorum` - etcd Raft Quorum Sizing, fsync Latency & Dedicated NVMe IOPS
- `etcd-compaction-defrag-quota` - etcd MVCC Compaction, Online Defragmentation & EtcdQuotaAlarm Recovery
- `etcd-snapshot-restore-kms` - etcd Encrypted Snapshots, KMSv2 Secret Rotation & Restore Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5656705872a00db982f719c4ac075d46b00d1fc47f19bb7c6e0e680acf156299`)
- Verified `stateRoot`: `sha256-5ac87dd5e863e0f00417fa9a97fc87141a4da88fdc4a1f76fa32eeb48a30ceaa`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-etcd-raft-backup-recovery-pack/build.mjs
node examples/kubernetes-etcd-raft-backup-recovery-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).

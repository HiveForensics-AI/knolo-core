# CNCF Longhorn & Rook-Ceph Kubernetes CSI Snapshots, Replica Rebuild & Backup Pack

Original Apache-2.0 engineering runbook covering Longhorn CSI recurring S3 backups, replica anti-affinity, Rook-Ceph operator upgrades, and volume expansion safety.

## Included Skills
- `csi-recurring-backups-and-anti-affinity` - Recurring S3 CSI Backups & Soft/Hard Replica Anti-Affinity
- `upgrade-drains-and-volume-expansion` - Safe CSI Node Drains & Offline/Online Volume Expansion

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5441617a062953d7f890b877e65d48ba6a9b469e57b67ff3a501faf65d759004`)
- Verified `stateRoot`: `sha256-c5cb669dfc22e53adeb368fd86f9664a8f28f0ca6b38f5d78149b43fd1ba912a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/longhorn-rook-ceph-kubernetes-csi-ops-pack/build.mjs
node examples/longhorn-rook-ceph-kubernetes-csi-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).

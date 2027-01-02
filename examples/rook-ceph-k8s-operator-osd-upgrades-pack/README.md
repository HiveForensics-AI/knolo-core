# Rook-Ceph Kubernetes Storage Operator, Safe OSD Upgrades, PDBs & Mon Quorum Knowledge Pack

Kubernetes hyperconverged storage operations for Rook-Ceph 3-mon quorum sizing, BlueStore raw NVMe devices, safe drain/upgrade PDBs, and RBD/CephFS StorageClasses.

## Included Skills
- `rook-ceph-mon-quorum-and-raw-devices` - 3/5 Mon Placement Across Failure Domains, Raw Unformatted NVMe Devices & Memory Limits
- `rook-ceph-safe-upgrades-and-pdbs` - Rook DisruptionManagement PDBs, Waiting for HEALTH_OK & Ordered Operator/Ceph Upgrades
- `rook-ceph-storageclasses-and-capacity-alerts` - RBD vs CephFS Selection, Nearfull 80% Headroom & CSI Volume Snapshot Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2559524c9f6cc9986af3efa757f62ab5ad07204bba706de0add2a64445ff12e3`)
- Verified `stateRoot`: `sha256-6310c6f2a7ca396d4bc3a26d30519abf0512bb0a3a1f2fc6dd1d805ca42166d9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rook-ceph-k8s-operator-osd-upgrades-pack/build.mjs
node examples/rook-ceph-k8s-operator-osd-upgrades-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).

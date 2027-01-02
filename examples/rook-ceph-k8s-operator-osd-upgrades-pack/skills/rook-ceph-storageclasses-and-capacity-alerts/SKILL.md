---
name: rook-ceph-storageclasses-and-capacity-alerts
description: Prevent Ceph full-cluster read-only lockups in Kubernetes by alerting well below 85% nearfull, choosing RBD for RWO databases, and scheduling CSI snapshots.
---
# StorageClasses, Capacity Headroom & Snapshots

## Operations
- Use **Ceph RBD** (`ReadWriteOnce`, `ext4`/`xfs`) for databases (PostgreSQL, Kafka, Prometheus) and reserve **CephFS** (`ReadWriteMany`, with active-standby MDS daemons) strictly for shared POSIX file workloads.
- Keep cluster raw utilization below `70–75%` (leaving headroom to re-replicate a dead node's OSDs before hitting Ceph's `85% nearfull` and `95% full` hard write-freeze thresholds).
- Set `reclaimPolicy: Retain` on production database StorageClasses and pair Rook CSI `VolumeSnapshotClass` with Velero/off-cluster backups.

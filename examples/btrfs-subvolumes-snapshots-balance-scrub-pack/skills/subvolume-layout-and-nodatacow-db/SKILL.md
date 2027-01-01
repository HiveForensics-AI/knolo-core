---
name: subvolume-layout-and-nodatacow-db
description: Enable instant OS rollbacks without fragmenting high-churn database files.
---
# Flat Subvolume Layouts & CoW Discipline for Databases

## Operational Guidance
- Organize Btrfs with flat top-level subvolumes (@, @home, @var-log) so root snapshots exclude volatile logs and caches, keeping rollback times under seconds.
- Monitor fragmentation on heavy random-write VM/DB files or place databases on dedicated ext4/XFS mounts when CoW write amplification degrades tail latency.

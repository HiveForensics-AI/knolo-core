---
name: btrfs-nocow-databases-and-send-receive
description: Eliminate fragmentation on Btrfs VM images and databases using chattr +C on empty directories, zstd compression, and incremental send/receive backups.
---
# Database CoW Tradeoffs & Incremental Replication

## Workload Tuning
- Set `chattr +C` (nodatacow) on an **empty** directory before creating PostgreSQL data dirs or QCOW2 VM images if fragmentation hurts IOPS, remembering `nodatacow` disables data checksums and compression for those files.
- Mount general workloads with `compress=zstd:3,noatime,space_cache=v2` to reduce write amplification and save space.
- Replicate read-only snapshots off-site with `btrfs send -p prev_snap new_snap | btrfs receive /backup`, keeping the parent snapshot intact on both sides until transfer succeeds.

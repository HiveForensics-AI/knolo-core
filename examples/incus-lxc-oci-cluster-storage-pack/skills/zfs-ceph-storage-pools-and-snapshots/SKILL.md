---
name: zfs-ceph-storage-pools-and-snapshots
description: Configure ZFS and Ceph RBD storage pools in Incus with scheduled snapshots and volume quotas.
---
# ZFS/Ceph Storage Pools, Snapshot Schedules & Quotas

## Operational Guidance
- Enable snapshots.schedule and snapshots.expiry on Incus storage volumes and profiles so automated daily snapshots prune predictably instead of exhausting ZFS pool space past 80%.
- Assign explicit root disk size quotas in Incus profiles and set zfs.delegate=true only for trusted nested-container workloads that need inner dataset management.

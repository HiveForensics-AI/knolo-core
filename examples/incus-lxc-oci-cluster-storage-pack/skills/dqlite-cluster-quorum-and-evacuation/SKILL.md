---
name: dqlite-cluster-quorum-and-evacuation
description: Maintain odd-voter Incus Dqlite cluster quorum and drain hosts cleanly with incus cluster evacuate.
---
# Incus Dqlite Cluster Quorum & Zero-Downtime Host Evacuation

## Operational Guidance
- Keep at least 3 Incus database voters across separate physical hosts and configure cluster.offline_threshold conservatively so brief switch flaps do not falsely mark healthy members offline.
- Before kernel upgrades, run incus cluster evacuate <node> with instance cluster.evacuate set to live-migrate (for VMs on shared Ceph/LVM) or migrate so workloads relocate cleanly and return via incus cluster restore.

---
name: csi-recurring-backups-and-anti-affinity
description: Guarantee cross-node persistence and fast DR restores for StatefulSets.
---
# Recurring S3 CSI Backups & Soft/Hard Replica Anti-Affinity

## Operational Guidance
- Configure Longhorn RecurringJob groups for hourly snapshots and daily S3 backups with strict retention counts, enforcing node-level replica anti-affinity across at least 3 worker nodes.
- Reserve dedicated NVMe mounts for Longhorn data paths separated from containerd/kubelet root disks so disk pressure never evicts storage pods.

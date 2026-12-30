---
name: trash-retention-gc-and-csi-mounts
description: Run JuiceFS garbage collection, set bounded trash-days retention, and use CSI mount-pod sidecars for zero-downtime upgrades.
---
# Trash Retention, Orphan Chunk GC & CSI Mount Stability

## Operational Guidance
- Configure --trash-days 3 (or 1 on high-churn ML training buckets) and run juicefs gc --delete during off-peak hours so deleted files and leaked staging chunks do not silently inflate object-storage bills.
- In Kubernetes, set mountPodCpuLimit/mountPodMemLimit generously enough to avoid OOM-killing FUSE mount pods (which triggers Transport endpoint is not connected in app pods) and enable smooth upgrade via JuiceFS CSI.

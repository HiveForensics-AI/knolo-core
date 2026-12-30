---
name: longhorn-v2-backups-and-rancher-csi
description: Configure Harvester S3/NFS backup targets, scheduled VM snapshots, and Rancher guest-cluster CSI/CCM.
---
# Scheduled Off-Cluster VM Backups & Guest-Cluster Integration

## Operational Guidance
- Configure an external S3 or NFS backup-target in Harvester and attach recurring backup schedules to production VMs because in-cluster Longhorn snapshots alone do not survive multi-node storage loss.
- Keep Longhorn StorageClass replica counts aligned with available storage disks (3 replicas across 3 nodes) and configure Harvester Cloud Provider and CSI driver cleanly when hosting downstream RKE2 Kubernetes clusters.

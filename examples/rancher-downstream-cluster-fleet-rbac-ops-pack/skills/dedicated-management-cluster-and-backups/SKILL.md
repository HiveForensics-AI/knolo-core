---
name: dedicated-management-cluster-and-backups
description: Isolate the Rancher control plane on its own HA K3s/RKE2 cluster with automated encrypted backups.
---
# Dedicated Rancher Management Cluster & Backup Operator

## Operational Guidance
- Run Rancher Server on a dedicated 3-node RKE2/K3s cluster with zero tenant workloads and schedule rancher-backup-operator encrypted S3 snapshots before every upgrade.
- Pin cert-manager and Rancher Helm chart versions explicitly and verify downstream cluster-agent connectivity immediately after control-plane upgrades.

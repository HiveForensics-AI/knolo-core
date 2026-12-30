---
name: automated-etcd-s3-snapshots-and-restore
description: Configure RKE2 scheduled etcd snapshots to S3 with retention caps and practice --cluster-reset restores.
---
# Scheduled Etcd S3 Snapshots & Verified Cluster-Reset Drills

## Operational Guidance
- Set etcd-snapshot-schedule-cron, etcd-snapshot-retention, and etcd-s3 flags in config.yaml on all server nodes so encrypted etcd snapshots ship off-cluster continuously without manual cron wrappers.
- Practice rke2 server --cluster-reset --cluster-reset-restore-path=<snapshot> on a staging clone (stopping secondary servers first, then rejoining them cleanly) so operators have muscle memory before a real quorum outage.

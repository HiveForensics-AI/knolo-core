---
name: embedded-etcd-ha-and-s3-snapshots
description: Bootstrap 3-node K3s servers with --cluster-init, kube-vip/LB endpoints, and automated etcd S3 snapshots.
---
# K3s Embedded Etcd HA & Automated S3 Snapshot Schedules

## Operational Guidance
- Initialize 3 K3s server nodes with --cluster-init behind a stable HA virtual IP or TCP load balancer (--tls-san=<vip-fqdn>) and avoid mixing single-server SQLite defaults into production workloads.
- Configure --etcd-snapshot-schedule-cron, --etcd-snapshot-retention, and --etcd-s3 directly in /etc/rancher/k3s/config.yaml so encrypted etcd backups replicate off-cluster automatically.

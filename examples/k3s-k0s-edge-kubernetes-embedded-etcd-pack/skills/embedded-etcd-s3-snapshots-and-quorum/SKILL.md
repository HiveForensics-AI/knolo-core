---
name: embedded-etcd-s3-snapshots-and-quorum
description: Run resilient lightweight Kubernetes at edge sites without external DB dependencies.
---
# Embedded etcd S3 Snapshots & 3-Node Control-Plane Quorum

## Operational Guidance
- Deploy 3 K3s server nodes with embedded etcd, configure --etcd-s3 scheduled snapshots with retention caps, and pin etcd data onto dedicated low-latency SSD partitions.
- Alert on etcd_disk_wal_fsync_duration_seconds p99 > 25ms because slow SD/eMMC cards trigger constant Raft leader flapping.

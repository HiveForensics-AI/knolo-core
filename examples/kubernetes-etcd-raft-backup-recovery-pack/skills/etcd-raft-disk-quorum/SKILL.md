---
name: etcd-raft-disk-quorum
description: Maintaining healthy etcd Raft leadership with odd member counts, low wal_fsync latency, and isolated storage.
---

# etcd Raft Quorum Sizing, fsync Latency & Dedicated NVMe IOPS

## Storage & Election Stability
- Run 3 or 5 etcd members (never 2 or 4) across separate availability zones; 3 members tolerate 1 failure and 5 members tolerate 2 failures with minimal Raft commit overhead.
- Keep p99 etcd_disk_wal_fsync_duration_seconds below 10ms on dedicated local NVMe/provisioned-IOPS volumes; slow fsync causes heartbeat timeouts and cascading apiserver leader-election churn.

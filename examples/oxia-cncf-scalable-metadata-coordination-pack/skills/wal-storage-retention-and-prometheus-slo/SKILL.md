---
name: wal-storage-retention-and-prometheus-slo
description: Back Oxia PebbleDB and WAL directories with fast NVMe volumes and alert on shard election churn.
---
# PebbleDB/WAL Disk Sizing & Shard Health Observability

## Operational Guidance
- Provision dedicated low-latency SSD/NVMe PVCs for Oxia's WAL and PebbleDB state directories, tuning walRetentionTime to balance follower catch-up speed against disk consumption.
- Monitor oxia_coordinator_shard_status, Raft election rate, and WAL fsync p99 latency in Prometheus, draining servers cleanly via rolling updates one pod at a time.

---
name: prometheus-tsdb-remote-write
description: Sizing TSDB retention, WAL compression, remote_write shard queues, and HA deduplication.
---

# Prometheus TSDB WAL Durability & Remote-Write Queue Tuning

## TSDB & Remote-Write Resilience
- Configure both --storage.tsdb.retention.time and --storage.tsdb.retention.size (capped at <= 80% of PVC capacity) plus --storage.tsdb.wal-compression so disk spikes cannot corrupt the WAL.
- Tune remote_write.queue_config (capacity, max_shards, max_samples_per_send, batch_send_deadline) and monitor remote storage queue lag.
- Run two identical HA Prometheus replicas with distinct external_labels (replica=a|b) and let Alertmanager / Thanos / Mimir deduplicate.

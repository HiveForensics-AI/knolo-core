---
name: wal-compression-and-remote-write-queues
description: Keep Prometheus restarts fast and survive remote Mimir/VictoriaMetrics outages cleanly.
---
# WAL Compression, PV Sizing & Remote-Write Queue Tuning

## Operational Guidance
- Enable walCompression: true on dedicated SSD PersistentVolumeClaims and size retentionSize ~80% of PVC capacity alongside retention time.
- Tune remoteWrite queueConfig (capacity, maxSamplesPerSend, maxShards) and alert on prometheus_remote_storage_shards_desired exceeding maxShards.

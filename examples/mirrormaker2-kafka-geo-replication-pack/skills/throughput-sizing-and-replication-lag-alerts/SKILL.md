---
name: throughput-sizing-and-replication-lag-alerts
description: Run MirrorMaker 2 near the target cluster with compression, tasks.max scaling, and end-to-end latency alerts.
---
# Target-Side Placement, Compression & End-to-End Lag Alerting

## Operational Guidance
- Deploy MirrorMaker 2 workers inside the target (destination) region pulling from the remote source cluster over TLS with compression.type=lz4/zstd so producer retries stay local and WAN drops never produce partial target writes.
- Alert on MirrorMaker 2 replication_latency_ms_max, record_age_ms_max, and heartbeat gaps via Prometheus JMX exporter rather than checking Kafka Connect task RUNNING status alone.

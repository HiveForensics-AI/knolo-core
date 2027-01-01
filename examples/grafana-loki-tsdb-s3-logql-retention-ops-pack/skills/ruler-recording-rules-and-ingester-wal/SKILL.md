---
name: ruler-recording-rules-and-ingester-wal
description: Turn structured logs into fast Prometheus metrics and protect un-flushed chunks.
---
# Loki Ruler Alerts, Recording Rules & Ingester WAL Recovery

## Operational Guidance
- Offload heavy dashboard LogQL count_over_time expressions into Loki Ruler recording rules remote-written to Prometheus/Mimir.
- Persist Ingester WAL on SSD PVCs with replication_factor=3 (zone-aware) and alert on loki_discarded_samples_total.

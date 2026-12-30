---
name: clickhouse-storage-and-ttl-sizing
description: Configure ClickHouse disk tiers, OTel batching, and retention TTLs for HyperDX high-volume logs.
---
# ClickHouse Log/Trace Retention & High-Volume Ingestion Tuning

## Operational Guidance
- Deploy ClickHouse with dedicated SSD/NVMe volumes and explicit table TTL retention for otel_logs, otel_traces, and hyperdx_sessions so high-volume frontend replays do not evict backend error traces prematurely.
- Emit structured JSON logs with consistent severity_text, service.name, and trace_id attributes via OTel Collector batch processors so HyperDX search filters hit indexed ClickHouse columns cleanly.

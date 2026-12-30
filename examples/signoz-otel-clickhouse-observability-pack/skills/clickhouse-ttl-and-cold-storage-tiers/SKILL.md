---
name: clickhouse-ttl-and-cold-storage-tiers
description: Configure per-signal ClickHouse TTL policies and S3 cold storage moves for SigNoz traces, logs, and metrics.
---
# ClickHouse Per-Signal Retention TTL & S3 Cold Tiering

## Operational Guidance
- Set distinct retention TTLs in SigNoz for traces (7-14d), logs (14-30d), and aggregated metrics (30-90d) backed by ClickHouse storage_policy moving aged parts to S3 object storage.
- Monitor ClickHouse active parts count (system.parts) and merge queue depth so overly small OTel batch timeouts do not trigger ClickHouse Too many parts write rejections.

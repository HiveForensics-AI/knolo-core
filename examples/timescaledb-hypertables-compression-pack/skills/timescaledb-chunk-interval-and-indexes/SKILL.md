---
name: timescaledb-chunk-interval-and-indexes
description: Size TimescaleDB hypertable chunks so active chunk indexes fit in shared_buffers and use drop_chunks instead of DELETE for retention.
---
# TimescaleDB Hypertable Chunk Sizing & Retention

## Chunk Management
- Size `timescaledb` `chunk_time_interval` so the active chunk plus its B-tree indexes occupy roughly 25% of available RAM (typically 1 day to 1 week depending on ingest rate).
- Never expire old time-series data with row-by-row `DELETE` (which causes massive PostgreSQL WAL bloat and autovacuum storms); configure `add_retention_policy` (`drop_chunks`) to drop whole chunks in milliseconds.
- Include the time column in composite indexes (`(device_id, ts DESC)`) and avoid unnecessary secondary indexes on high-ingest hypertables.

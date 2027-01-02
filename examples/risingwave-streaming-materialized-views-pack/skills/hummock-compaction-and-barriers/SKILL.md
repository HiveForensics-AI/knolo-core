---
name: hummock-compaction-and-barriers
description: Monitor RisingWave checkpoint barrier latency, compactor backlog, and streaming MV backfill throttling.
---
# Hummock S3 Checkpointing, Barrier Latency & Backfill Isolation

## Operational Stability
- Track `meta_barrier_duration_seconds` and L0 SST file counts in Hummock; rising barrier latency signals downstream sink backpressure or under-provisioned compactor nodes.
- Use `SET background_ddl = true` with `backfill_rate_limit` when creating a new materialized view over large existing tables so historical backfill does not stall live streaming barriers.

---
name: segment-sizing-and-rollup
description: Size Apache Druid segments to 300-700 MB with time-bucket rollup and range/hash secondary partitioning.
---
# Druid Segment Granularity, Rollup Ratios & Dynamic Partitioning

## Optimal Segment Layout
- Target 300-700 MB (~5M rows) per `druid` segment; tiny sub-10 MB segments inflate Coordinator metadata load and per-segment query merge overhead.
- Enable ingestion-time `rollup: true` with `queryGranularity` set to `MINUTE` or `HOUR` whenever raw sub-second precision is unnecessary, and enable auto-compaction with `range` partitioning on the primary filter dimension.

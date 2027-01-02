---
name: timescaledb-continuous-aggregates-and-refresh
description: Accelerate dashboard rollups in TimescaleDB with hierarchical continuous aggregates and bounded refresh offsets.
---
# Continuous Aggregates & Refresh Policy Hygiene

## Rollup Architecture
- Build hierarchical continuous aggregates (e.g. `1m` -> `1h` -> `1d`) so long-range dashboards never scan raw hypertable chunks.
- Set `start_offset` wide enough to cover late-arriving metrics and `end_offset` at least 1-2 buckets behind `now()` so active open buckets are not repeatedly re-materialized.
- Evaluate `materialized_only = true` for heavy dashboards when slight freshness lag is acceptable, avoiding live UNION scans over hot raw chunks.

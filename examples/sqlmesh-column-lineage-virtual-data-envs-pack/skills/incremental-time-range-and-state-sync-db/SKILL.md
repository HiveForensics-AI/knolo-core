---
name: incremental-time-range-and-state-sync-db
description: Configure explicit incremental-by-time-range grain/lookback windows and back SQLMesh state with PostgreSQL.
---
# Incremental Interval Tracking & Dedicated State Sync DB

## Operational Guidance
- Specify accurate time_column, batch_size, and lookback parameters on INCREMENTAL_BY_TIME_RANGE models so SQLMesh tracks exact completed intervals and backfills late-arriving data idempotently.
- Store SQLMesh state metadata in a dedicated transactional database (PostgreSQL/MySQL) rather than analytical warehouses like BigQuery/Snowflake for fast concurrent locking and lower metadata query costs.

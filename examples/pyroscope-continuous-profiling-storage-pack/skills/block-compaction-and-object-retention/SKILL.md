---
name: block-compaction-and-object-retention
description: Tune Pyroscope compactor block ranges, Parquet storage layout, and per-tenant retention windows.
---
# Object-Storage Block Compaction & Tenant Retention Policies

## Operational Guidance
- Size pyroscopedb.max_block_duration (2h) and compactor.block_ranges (2h,12h,24h) so short-lived blocks compact cleanly before multi-day flamegraph diffs scan object storage.
- Enable compactor.compaction_interval health alerts and verify pyroscope_compactor_runs_failed_total stays zero before shortening compactor_blocks_retention_period in production.

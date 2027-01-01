---
name: partitioned-backfills-and-freshness-policies
description: Keep multi-stage analytics tables recoverable and auditable.
---
# Partitioned Asset Backfills & Declarative Freshness Checks

## Operational Guidance
- Model incremental tables as time-partitioned Dagster Assets with AssetCheck quality gates that halt downstream materialization on schema or row-count anomalies.
- Use BackfillPolicy.single_run() for warehouse-native SQL partitions instead of spawning thousands of tiny per-day pods.

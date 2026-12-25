---
name: clickhouse-mv-projections-keeper
description: Incremental AggregatingMergeTree materialized views, projections, and ClickHouse Keeper quorum stability.
---

# ClickHouse Materialized Views, Projections & Keeper Hygiene

## Incremental Materialized Views
- ClickHouse Materialized Views execute only on newly inserted blocks (INSERT triggers), not retroactively on historical rows; backfill target tables from a clean snapshot window before cutting over.
- Use AggregatingMergeTree with -State combinators (uniqState, quantilesTDigestState, sumState) in the MV and -Merge combinators at query time.
- Back ReplicatedMergeTree with a dedicated 3-node or 5-node ClickHouse Keeper quorum on low-latency SSDs.

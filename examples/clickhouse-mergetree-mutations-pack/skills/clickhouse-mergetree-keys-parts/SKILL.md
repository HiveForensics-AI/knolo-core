---
name: clickhouse-mergetree-keys-parts
description: Designing ClickHouse ORDER BY / PARTITION BY keys and preventing TooManyParts write failures.
---

# ClickHouse MergeTree Ordering Keys & TooManyParts Prevention

## Ordering Key & Partition Design
- Order ORDER BY columns from lowest to highest cardinality among frequent filter columns (tenant_id, event_type, toStartOfHour(ts), user_id) to keep granule pruning selective without exploding sparse primary index RAM.
- Keep PARTITION BY coarse (toYYYYMM(ts) or at finest toYYYYMMDD(ts)). Over-partitioning by high-cardinality keys triggers TooManyParts errors and saturates ClickHouse Keeper metadata.
- Target 10k-100k rows per synchronous INSERT batch (or enable async_insert=1 with wait_for_async_insert=1) so background merges keep active parts well below parts_to_delay_insert and parts_to_throw_insert.

## Diagnosing TooManyParts
1. Inspect system.parts grouped by (table, partition) to spot hot partitions or tiny single-row inserts.
2. Check system.merges and background_pool_size to distinguish slow I/O merges from bursty micro-batches.

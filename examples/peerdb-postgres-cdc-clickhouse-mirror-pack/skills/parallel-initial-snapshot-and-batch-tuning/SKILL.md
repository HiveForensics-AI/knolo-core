---
name: parallel-initial-snapshot-and-batch-tuning
description: Tune PeerDB initial-snapshot parallelism and CDC flush intervals to protect primary OLTP databases.
---
# OLTP-Safe Parallel Snapshots & CDC Flush Window Sizing

## Operational Guidance
- Tune PeerDB initial snapshot num_rows_per_partition and max_parallel_workers conservatively (or point initial snapshots at a physical standby when supported) so multi-terabyte backfills do not spike primary OLTP IOPS.
- Choose CDC sync_interval (for example 30-120s) and max_batch_size aligned with analytical freshness needs rather than 1-second micro-flushes that create excessive ClickHouse parts or Snowflake warehouse wakeups.

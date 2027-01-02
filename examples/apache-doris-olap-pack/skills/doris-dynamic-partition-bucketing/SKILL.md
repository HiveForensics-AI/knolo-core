# Apache Doris Dynamic Partitioning & Bucketing Hygiene

## Operational Rules
- Size `DISTRIBUTED BY HASH(...) BUCKETS` so each tablet stays between 1 GB and 10 GB compressed, or enable `BUCKETS AUTO` on time-series tables whose daily volume fluctuates.
- Configure `dynamic_partition.start` and `dynamic_partition.end` to automatically create future partitions ahead of ingest and drop expired partitions without manual cron jobs.
- Avoid high-cardinality random UUIDs as the first key column in Duplicate or Unique Key tables when range queries filter by tenant and event timestamp.
- Monitor FE tablet balance and `compaction_score` metrics so cumulative compaction never falls behind streaming Routine Load ingestion.

## Verification Checklist
- Run `SHOW DYNAMIC PARTITION TABLES` and verify upcoming partitions are pre-created with zero gaps.
- Confirm `SHOW TABLETS FROM <table_name>` shows even row distribution across BE nodes.\n
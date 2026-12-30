---
name: parquet-partition-pruning-and-broadcast-joins
description: Verify Presto EXPLAIN plans for partition pruning, dynamic filtering, and optimal join distribution types.
---
# Partition Pruning, Dynamic Filtering & Join Distribution Audits

## Operational Guidance
- Inspect EXPLAIN (TYPE DISTRIBUTED) and Presto UI live plan stages to verify partition pruning and Parquet/ORC predicate pushdown on Hive/Iceberg tables before adding more worker nodes.
- Keep join-distribution-type=AUTOMATIC backed by fresh table/column statistics (ANALYZE) with a sensible join-max-broadcast-table-size cap (for example 100MB) so small dimension tables broadcast cleanly without OOMing workers.

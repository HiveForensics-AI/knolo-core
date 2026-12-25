---
name: spark-aqe-skew-joins
description: Enabling AdaptiveSkewJoin, dynamic shuffle partition coalescing, and safe autoBroadcastJoinThreshold caps in Spark 3.x/4.x.
---

# Spark AdaptiveSkewJoin, Partition Coalescing & Broadcast Thresholds

## Eliminating Straggler Tasks
- Enable `spark.sql.adaptive.enabled=true`, `spark.sql.adaptive.coalescePartitions.enabled=true`, and `spark.sql.adaptive.skewJoin.enabled=true` (AdaptiveSkewJoin) so Spark dynamically splits skewed shuffle partitions at runtime without manual salting.
- Cap `spark.sql.autoBroadcastJoinThreshold` conservatively (10-100 MB) and inspect physical plans for unexpected SortMergeJoin fallbacks or driver OOMs from oversized broadcast tables.

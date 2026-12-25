---
name: spark-memory-overhead-spill
description: Sizing spark.executor.memoryOverhead for PySpark/Arrow/off-heap workloads and avoiding disk spill thrashing.
---

# Spark Executor Memory Overhead, Shuffle Spill & GC Tuning

## Preventing Container OOMKills & Disk Spill
- Keep executor cores around 4-5 per JVM (avoiding tiny 1-core executors that lose broadcast sharing and giant 32-core executors that hit HDFS/GC bottlenecks) and raise `spark.executor.memoryOverhead` when running PySpark UDFs or native Parquet/Arrow readers.
- Monitor `Shuffle Spill (Disk)` in Spark UI; target 128-256 MB per shuffle partition rather than leaving the default `spark.sql.shuffle.partitions=200` on multi-terabyte joins.

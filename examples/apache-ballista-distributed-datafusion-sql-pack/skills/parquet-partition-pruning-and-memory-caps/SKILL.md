---
name: parquet-partition-pruning-and-memory-caps
description: Feed Ballista well-sized Parquet files with statistics and enforce memory/spill budgets per executor.
---
# Parquet Input Layout & Executor Memory Safety

## Operational Guidance
- Compact small upstream Parquet files into 64-256 MB row-group blocks with min/max column statistics so Ballista stage planning prunes irrelevant partitions before dispatching tasks to executors.
- Inspect logical and physical distributed query plans before scaling new ETL queries to confirm filter pushdown and minimal cross-executor repartitioning.

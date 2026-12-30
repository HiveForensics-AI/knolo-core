---
name: docdb-tablet-splitting-and-compaction
description: Control automatic tablet splitting thresholds and RocksDB/DocDB compaction I/O budgets.
---
# DocDB Tablet Splitting & LSM Compaction Guardrails

## Operational Guidance
- Set tablet_split_low_phase_size_threshold_bytes and tablet_split_limit_per_tablet_server according to tserver RAM so small tables stay colocated while high-growth tables split before single-tablet hotspots emerge.
- Group low-volume metadata tables into a colocated database (colocation=true) to prevent tablet-count proliferation from saturating Raft heartbeat CPU and RocksDB block cache.

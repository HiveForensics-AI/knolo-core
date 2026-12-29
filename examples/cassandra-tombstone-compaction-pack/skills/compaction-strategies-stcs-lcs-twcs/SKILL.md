# Choosing Compaction Strategies (`STCS`, `LCS`, `TWCS`, `UCS`)

A mismatched compaction strategy either explodes disk usage (running out of space at 50% full!) or multiplies read latency by 10x across overlapping SSTables.

## Strategy selection matrix

- **SizeTieredCompactionStrategy (`STCS`)**: write-optimized default; requires **50% free disk headroom** for major/worst-case tier merges and suffers poor read amplification + slow tombstone purging on update-heavy tables.
- **LeveledCompactionStrategy (`LCS`)**: read- and update-optimized (90% of single-partition reads hit 1 SSTable; needs only ~10–15% disk headroom; purges tombstones quickly), at the cost of higher background compaction I/O — ideal for point-lookup OLTP tables with updates/deletes!
- **TimeWindowCompactionStrategy (`TWCS`)**: mandatory for append-only time-series data with uniform TTLs (`default_time_to_live`) and zero out-of-order deletes — groups data into time windows so expired SSTables drop atomically in O(1) with ZERO compaction I/O! (Never mix varying TTLs or ad-hoc `DELETE`s into a TWCS table.)
- **UnifiedCompactionStrategy (`UCS`, Cassandra 5.0+)**: adaptive sharded strategy unifying STCS/LCS behavior with parallel compaction scaling cleanly on large NVMe disks.

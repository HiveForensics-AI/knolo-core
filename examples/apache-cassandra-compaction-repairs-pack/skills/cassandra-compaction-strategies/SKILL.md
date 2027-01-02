---
name: cassandra-compaction-strategies
description: Matching TWCS for TTL time-series, LCS for read-heavy KV, and Unified Compaction Strategy while preserving disk headroom.
---

# Cassandra Compaction Strategy Selection (UCS, TWCS, LCS, STCS)

## Disk Headroom & Strategy Fit
- Use `TimeWindowCompactionStrategy` (TWCS) strictly for immutable TTL-expiring time-series (where entire SSTables drop cleanly on expiration), `LeveledCompactionStrategy` (LCS) for read-heavy random-lookup workloads, or `UnifiedCompactionStrategy` (Cassandra 5.0+).
- Reserve at least 50% free disk space on STCS nodes and >= 20% on LCS/TWCS nodes so major or overlapping compactions never fill the disk.

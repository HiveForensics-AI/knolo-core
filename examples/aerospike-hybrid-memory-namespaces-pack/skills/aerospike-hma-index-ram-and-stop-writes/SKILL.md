---
name: aerospike-hma-index-ram-and-stop-writes
description: Prevent sudden Aerospike stop-writes outages by budgeting 64 bytes per record for primary indexes and setting eviction watermarks below stop-writes.
---
# Aerospike Hybrid Memory Index Sizing & Watermarks

## Capacity Invariants
- Budget `64 bytes * total_records * replication_factor` in RAM (or All-Flash index storage) for the `aerospike` primary index, plus headroom for cluster rebalance migrations during node failures.
- Always leave a safe buffer between `high-water-memory-pct` / `high-water-disk-pct` (e.g. `60%`) and `stop-writes-pct` (e.g. `80-90%`) and alert at 70% so writes never reject unexpectedly.
- Keep `nsup-period` configured when using TTL expirations so expired records are reaped before hitting high-water eviction thresholds.

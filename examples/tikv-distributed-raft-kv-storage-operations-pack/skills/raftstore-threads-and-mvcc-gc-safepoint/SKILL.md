---
name: raftstore-threads-and-mvcc-gc-safepoint
description: Tune TiKV Raftstore/gRPC thread pools and monitor MVCC GC safepoints to prevent tombstones and write stalls.
---
# Raftstore Thread Tuning & MVCC Garbage Collection Hygiene

## Operational Guidance
- Monitor TiKV Grafana dashboards for raftstore CPU, apply-wait duration, and RocksDB write-stall reasons; set storage.block-cache.capacity explicitly to 45% of memory when co-locating or containerizing.
- Track tikv_gc_life_time and active GC safepoints so long-running snapshots or stalled CDC changefeeds do not retain millions of obsolete MVCC versions that degrade scan latency.

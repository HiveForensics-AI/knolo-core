---
name: memorystore-valkey-eviction-and-sizing
description: Prevent Memorystore OOM errors and failover stalls by keeping memory utilization below 75% and matching maxmemory-policy to cache vs queue workloads.
---
# GCP Memorystore Sizing & Eviction Policies

## Memory Invariants
- Keep `memorystore` for Valkey/Redis memory utilization below **70–75%** (reserving 25–30% overhead for replication buffers, RDB snapshot Copy-on-Write pages, and fragmentation).
- Set `maxmemory-policy` explicitly per instance purpose: `allkeys-lru` / `volatile-lru` for pure look-aside caches, and `noeviction` on dedicated queue/rate-limit/session stores (never mix volatile caches and durable queues on the same instance!).
- Always set explicit TTLs (`EX`/`PX` with jitter) on cached keys and avoid huge `>100 KB` values or `KEYS *` / `SMEMBERS` scans on large collections.

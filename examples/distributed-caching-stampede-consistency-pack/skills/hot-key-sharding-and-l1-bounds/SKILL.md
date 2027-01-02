---
name: hot-key-sharding-and-l1-bounds
description: Protect Redis/Memcached shards from single hot keys with bounded L1 caches and explicit payload size caps.
---
# Hot-Key Local L1 Caches, Key Salting & Memory Eviction Safety

## Hot-Key & Memory Hygiene
- Absorb extreme read skew on viral hot keys using a tiny, bounded in-process L1 cache (1-5 second TTL, strict max-entry LRU/W-TinyLFU) or replicate read-heavy keys across N salted shard keys (`key#0..N-1`).
- Enforce max value size caps (e.g. 64-256 KiB compressed) and monitor eviction rate plus hit ratio per key prefix so one noisy feature cannot evict critical auth/session keys.

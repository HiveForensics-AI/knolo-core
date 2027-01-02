# Valkey MaxmemoryEvictionPolicy & Copy-On-Write Fork Safety

## Preventing OOM Kills & Unexpected Evictions
- Always set an explicit `maxmemory` ceiling and match `maxmemory-policy` (`MaxmemoryEvictionPolicy`) to workload semantics: `allkeys-lfu` / `allkeys-lru` for pure caches, `volatile-lru` for mixed TTL/persistent keys, and `noeviction` for durable queues/rate-limit state where silent key drops break correctness.
- When RDB snapshots or AOF rewrites (`BGSAVE` / `BGREWRITEAOF`) are enabled, leave at least 35–50% free RAM above `maxmemory` to absorb Linux Copy-On-Write (CoW) page duplication during write-heavy forks, and disable Linux Transparent Huge Pages (`THP=never`).
- Monitor `evicted_keys`, `mem_fragmentation_ratio`, and `latest_fork_usec` continuously.\n
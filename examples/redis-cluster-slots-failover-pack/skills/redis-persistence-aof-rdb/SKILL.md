---
name: redis-persistence-aof-rdb
description: Sizing Linux overcommit/THP for RDB/AOF BGSAVE forks, appendfsync everysec, and safe maxmemory-policy selection.
---

# Redis AOF Everysec, RDB Fork COW & Eviction Policy Safety

## Forking & Eviction Hygiene
- Disable Transparent Huge Pages (THP) on Redis hosts and reserve at least 35%-50% memory headroom for copy-on-write (COW) pages during BGSAVE / BGREWRITEAOF forks.
- Use maxmemory-policy noeviction on stateful queues/locks (failing writes visibly rather than silently evicting live keys) and allkeys-lfu for pure cache tiers.

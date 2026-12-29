# Memory Ceilings, Fork Copy-on-Write Spikes, and Big-Key Hygiene

Because Redis executes commands on a single main event loop thread and uses `fork()` for RDB snapshots / AOF rewrites, misconfigured memory ceilings or huge collection keys freeze the entire shard.

## Preventing OOM kills and latency cliffs

- Set `maxmemory` to **<= 60%–70%** of container/host RAM when persistence (`BGSAVE`/`BGREWRITEAOF`) or full replica syncs are enabled, leaving headroom for Linux copy-on-write page duplication during `fork()`!
- Disable Linux Transparent Huge Pages (`echo never > /sys/kernel/mm/transparent_hugepage/enabled`) so `fork()` copy-on-write copies 4 KiB pages instead of 2 MiB pages during heavy writes.
- Choose `maxmemory-policy` intentionally: `allkeys-lru` or `allkeys-lfu` for pure caches; `noeviction` for durable state/queues/rate-limit ledgers (so Redis returns an explicit error instead of silently deleting authoritative keys!).
- Never run `KEYS *`, `SMEMBERS`, `HGETALL`, or synchronous `DEL` on multi-million-element keys in production: use incremental `SCAN`/`HSCAN`/`SSCAN`, `UNLINK` (async lazy free), and `redis-cli --bigkeys` / `--memkeys` to catch oversized collections early.

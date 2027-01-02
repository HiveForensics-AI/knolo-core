# Eliminating Main-Thread Stalls & Big-Key Latency Spikes

## Keeping Sub-Millisecond p99 Latency
- Never run `KEYS *`, `SMEMBERS`, or `HGETALL` on unbounded production collections; use incremental `SCAN` / `HSCAN` with `COUNT` and `UNLINK` (async lazy free) instead of synchronous `DEL` on large values.
- Enable `lazyfree-lazy-eviction yes`, `lazyfree-lazy-expire yes`, and `io-threads` (for network socket read/write offloading on multi-core hosts) to keep command execution latency flat.
- Inspect `SLOWLOG GET` and `valkey-cli --bigkeys` / `--hotkeys` before scaling cluster shard counts.\n
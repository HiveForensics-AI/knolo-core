# Dragonfly Dash Hash Table & Cache Mode Hygiene

## Operational Rules
- Enable `--cache_mode=true` for pure caching workloads so Dragonfly's Dash table evicts least-valuable items per segment with near-zero LRU metadata overhead.
- Keep `--cache_mode=false` (default) for authoritative session, queue, or rate-limiter stores where silent eviction would corrupt application invariants.
- Set explicit TTLs on ephemeral keys and avoid storing multi-megabyte JSON blobs inside a single string key; split large payloads or compress client-side.
- Use pipelined commands or Lua scripts with declared keys (`--default_lua_flags`) so multi-key operations minimize cross-shard synchronization hops.

## Verification Checklist
- Confirm `cache_mode` matches the durability contract of each Dragonfly cluster.
- Audit `INFO KEYSPACE` and slowlog entries to ensure no single key or Lua script blocks proactor threads.\n
# Redis Cluster Hash Slots and `{hash_tag}` Trade-Offs

Redis Cluster partitions keyspace across **16,384 hash slots** (`CRC16(key) mod 16384`). Multi-key commands (`MGET`, `MSET`, `SUNION`, Lua scripts, transactions) fail immediately with `CROSSSLOT Keys in request don't hash to the same slot` unless all keys resolve to the exact same slot.

## Safe hash-tag design

- Wrap ONLY the minimal co-location entity identifier inside `{...}` (for example `cart:{user_9821}:items` and `cart:{user_9821}:totals`) so both keys map to the same slot while spreading distinct users uniformly across all shards.
- NEVER put a coarse global or single-tenant constant inside `{...}` (such as `{prod}:session:...` or `{tenant_enterprise}:...`): doing so pins 100% of that keyspace onto ONE single hash slot and ONE shard CPU core, causing severe cluster skew and OOM on that shard!
- Handle `MOVED` (update local slot topology table) vs `ASK` (send `ASKING` once on the target node WITHOUT overwriting the cached slot map during active slot migration) cleanly via a cluster-aware client driver.

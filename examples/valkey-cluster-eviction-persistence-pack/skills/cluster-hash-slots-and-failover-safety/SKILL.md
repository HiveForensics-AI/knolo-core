# Valkey Cluster Hash Slots, Multi-Key Tags & Quorum

## Avoiding CROSSSLOT Errors & Split-Brain Writes
- In Valkey Cluster (16,384 hash slots), multi-key commands (`MGET`, `MSET`, Lua scripts, transactions) fail with `CROSSSLOT` unless all keys share a hash tag like `{tenant:42}:profile` and `{tenant:42}:quota`.
- Avoid putting an entire high-traffic table under a single hash tag (which collapses all traffic onto one shard); shard hash tags by tenant, user, or time bucket.
- Deploy at least 3 primary shards each with >= 1 replica in distinct AZs, and tune `cluster-node-timeout` (e.g. `5000`–`15000` ms) + `min-replicas-to-write` when minimizing stale primary writes during network partitions.\n
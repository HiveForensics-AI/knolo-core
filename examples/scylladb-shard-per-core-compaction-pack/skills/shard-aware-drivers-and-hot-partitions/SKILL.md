# ScyllaDB ShardAwareDriverRouting & Partition Hygiene

## Eliminating Cross-Core Hopping & Hot Shards
ScyllaDB runs a shared-nothing Seastar thread pinned per CPU core (shard), each owning its own memory, NVMe queue, and token sub-ranges.
- Always use a shard-aware CQL driver (`ShardAwareDriverRouting`, port `19042` or shard-aware port `9042` handshake) with `TokenAwarePolicy` so client queries land directly on the replica CPU core that owns the partition key without inter-shard forwarding.
- Keep individual partitions under 100 MB (ideally < 10 MB) and bucket time-series keys (e.g. `(sensor_id, day)`) so `system.large_partitions` stays empty and compaction never spikes shard latency.
- Use `LOCAL_QUORUM` for reads and writes on `RF=3` keyspaces to guarantee strong consistency per datacenter without cross-region round trips.\n
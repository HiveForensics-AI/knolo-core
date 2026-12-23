# Eliminating Range Hotspots & Lock Contention

## Primary Key Design
- Never use monotonically increasing `SERIAL` or `SEQUENCE` integers as leading primary key columns on high-write tables; all inserts land on the trailing single Raft range leaseholder and bottleneck throughput.
- Use `UUID DEFAULT gen_random_uuid()` or hash-sharded indexes (`USING HASH WITH (bucket_count = 16)`) when a monotonic timestamp key is required for time-range scans.
- Acquire locks in a deterministic order across multi-row updates and use `SELECT ... FOR UPDATE` when reading rows you intend to mutate in the same transaction to upgrade read intents early and reduce 40001 aborts.\n
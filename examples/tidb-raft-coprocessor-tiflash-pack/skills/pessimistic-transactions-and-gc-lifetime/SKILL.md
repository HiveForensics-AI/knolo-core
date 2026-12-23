# Pessimistic Transactions, Large-Txn Limits & MVCC GC Safety

## Keeping Distributed Transactions Bounded
- Use TiDB's default `pessimistic` transaction mode for general MySQL compatibility and predictable lock contention; keep transactions short (< 5,000 rows per batch) and break bulk backfills into bounded chunks using `BATCH ON` or key-range pagination.
- Set `tidb_mem_quota_query` and `tidb_txn_total_size_limit` appropriately so a single unindexed `UPDATE` cannot OOM a stateless TiDB SQL node.
- Align `tikv_gc_life_time` (default `10m`) with long-running backup/CDC/analytics queries; setting GC lifetime too high bloats MVCC versions and slows Coprocessor scans, while setting it too low aborts snapshots with `GC life time is shorter than transaction duration`.\n
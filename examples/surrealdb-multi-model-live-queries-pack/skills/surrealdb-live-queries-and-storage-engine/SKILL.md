---
name: surrealdb-live-queries-and-storage-engine
description: Operate SurrealDB reliably in production by scoping LIVE SELECT subscriptions, selecting RocksDB/TiKV appropriately, and testing surreal export restores.
---
# Live Queries & Production Storage

## Runtime Operations
- Always scope `LIVE SELECT` queries with narrow `WHERE` predicates and issue `KILL <live_query_id>` on client disconnect/unmount so orphaned live subscriptions do not leak memory or fan-out CPU.
- Run single-node durable workloads on `rocksdb://` (never `memory` in production) and scale distributed multi-node clusters onto `tikv://` or `fdb://` with dedicated storage monitoring.
- Schedule automated `surreal export` backups with periodic import verification into an isolated namespace before major schema migrations.

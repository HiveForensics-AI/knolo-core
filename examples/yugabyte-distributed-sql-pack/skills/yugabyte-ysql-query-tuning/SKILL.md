# YugabyteDB YSQL Pushdown, Batching & Conflict Avoidance

## Operational Rules
- Inspect distributed RPC counts with `EXPLAIN (ANALYZE, DIST)` rather than plain `EXPLAIN`; minimizing storage read/write RPC round-trips is the primary lever for p99 latency.
- Create covering indexes (`INCLUDE (...)`) on hot lookup queries so YSQL satisfies reads directly from the index tablet without an extra round-trip to the main table tablet.
- Enable Batched Nested Loop Joins (`yb_bnl_batch_size`) for medium-sized distributed joins and keep `ANALYZE` statistics fresh for the YSQL cost-based optimizer.
- Use `SELECT ... FOR UPDATE` or explicit retry loops on SQLSTATE `40001` serialization conflicts under high-contention concurrent updates.

## Verification Checklist
- Confirm top-10 queries in `pg_stat_statements` show low `Storage Read Requests` per execution in `EXPLAIN (ANALYZE, DIST)`.
- Verify application database drivers implement bounded exponential backoff retries for SQLSTATE `40001`.\n
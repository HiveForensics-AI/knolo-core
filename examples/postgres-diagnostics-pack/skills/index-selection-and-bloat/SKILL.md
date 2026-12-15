# Index Selection and Bloat

## Hazard

Every index speeds some reads and taxes every write. Agents add single-column
indexes for each new query until inserts crawl, the WAL volume doubles, and
half the indexes are never used — while the one composite index the hot query
actually needed was never built.

## Checklist

1. Check `pg_stat_user_indexes.idx_scan` before adding anything. An index
   with `idx_scan = 0` over a representative traffic window is a deletion
   candidate, not a foundation to build on. Never drop a unique index or one
   backing a constraint based on scan counts alone.
2. Order composite index columns equality-first, range-last: for
   `WHERE tenant_id = $1 AND created_at > $2`, the index is
   `(tenant_id, created_at)`. A range column placed first makes the columns
   after it nearly useless for filtering.
3. Prefer a partial index (`WHERE status = 'pending'`) when a query only ever
   touches a small, stable slice of the table; it stays small, hot, and cheap
   to maintain.
4. Use `CREATE INDEX CONCURRENTLY` outside a transaction for production
   tables, and check `pg_stat_progress_create_index` plus invalid leftovers
   (`ind indisvalid = false`) after a failed build.
5. Measure bloat before reaching for `REINDEX`: compare table and index size
   against live row counts in `pg_stat_user_tables`. Dead tuples from
   update-heavy workloads inflate indexes; fix the vacuum cadence first or
   the rebuilt index bloats again on the same schedule.

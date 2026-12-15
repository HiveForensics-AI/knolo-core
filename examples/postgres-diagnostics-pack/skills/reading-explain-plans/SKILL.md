# Reading EXPLAIN Plans

## Hazard

Agents routinely "optimize" a slow PostgreSQL query by adding an index the
planner never needed, because they read the plan's cost numbers as timings.
Cost is an arbitrary unit the planner uses to compare plans; only
`EXPLAIN (ANALYZE, BUFFERS)` shows what actually happened, and its row
estimates are where bad plans are born.

## Checklist

1. Always capture `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)` on the real data
   volume. A plan from an empty staging table proves nothing: the planner
   correctly prefers sequential scans on small tables.
2. Compare `rows=` (estimated) against `actual rows=` at every node. An
   estimate off by more than roughly 10x at a join or filter node is the
   root cause to fix first — usually stale statistics, a correlated column
   pair, or a function-wrapped predicate that defeats the statistics.
3. Read `Buffers: shared hit=` versus `read=`. High `read=` on a repeated
   query means the working set does not fit in `shared_buffers` plus the OS
   cache; no index fixes a memory problem.
4. Treat `Sort Method: external merge` and a large `Disk:` figure as a
   `work_mem` signal for that one query class, not a reason to raise
   `work_mem` globally — it is per-sort, per-connection memory.
5. A `Seq Scan` with a small `Rows Removed by Filter` count and a selective
   result is often the cheapest correct plan. Do not add an index to remove
   a sequential scan that already discards almost nothing.

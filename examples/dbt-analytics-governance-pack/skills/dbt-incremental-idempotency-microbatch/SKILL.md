# dbt Incremental Models, Late-Arriving Data & Microbatch Runs

## Operational Rules
- Always include a bounded lookback window (for example `>= dateadd(day, -3, max_loaded)`) or use dbt `microbatch` incremental strategy with `event_time` and `lookback` so late-arriving upstream events are merged idempotently.
- Configure `on_schema_change: 'append_new_columns'` or `'fail'` deliberately instead of silently ignoring new columns on evolving source tables.
- Cluster and partition large incremental warehouse tables on the exact filter column used in `is_incremental()` predicates so `MERGE` statements prune partitions instead of scanning full table history.
- Keep `--full-refresh` guarded on multi-terabyte tables via `full_refresh: false` unless explicitly overridden in a controlled backfill job.

## Verification Checklist
- Run an incremental model twice consecutively on identical input and assert identical row counts and aggregates.
- Inspect warehouse query plans to verify partition pruning on `MERGE` target tables.\n
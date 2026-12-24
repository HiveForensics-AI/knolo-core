# StarRocks Asynchronous Materialized Views & Query Rewrite

## Operational Rules
- Align materialized view partitioning with the base table partition column and set `partition_refresh_number` so incremental refreshes rebuild only modified partitions.
- Use `query_rewrite_consistency = 'loose'` only for dashboards tolerating bounded staleness; financial and SLA queries must use `checked` consistency.
- Isolate refresh tasks into dedicated resource groups with capped CPU cores and memory limits so background rebuilds cannot starve interactive analytical queries.
- Run `EXPLAIN LOGICAL` to confirm transparent query rewrite matches the materialized view instead of falling back to full base-table scans.

## Verification Checklist
- Inspect `information_schema.task_runs` for refresh duration, state `SUCCESS`, and zero overlapping queued runs.
- Confirm `EXPLAIN` plan shows `MaterializedView: true` for target analytical queries.\n
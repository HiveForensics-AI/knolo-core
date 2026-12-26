# Dagster Time/Multi-Partitioning & Safe Backfill Policies

## Operational Rules
- Define `DailyPartitionsDefinition` or `MultiPartitionsDefinition` with explicit `BackfillPolicy.single_run()` for warehouse-native SQL assets so a 90-day backfill executes as one efficient warehouse query instead of spawning 90 separate pods.
- Use `BackfillPolicy.multi_run(max_partitions_per_run=7)` for Python memory-bound assets and enforce tag-based `concurrency` limits in `dagster.yaml` to protect downstream databases from overload.
- Ensure every partitioned asset writes idempotently to its target partition slice (for example `DELETE + INSERT` or partition overwrite) so re-materializing any historical partition never duplicates rows.
- Set sensor `minimum_interval_seconds` and persist deterministic cursors so sensors resume cleanly without re-triggering already processed files.

## Verification Checklist
- Re-materialize a single historical partition twice and confirm zero duplicate rows appear downstream.
- Verify `dagster.yaml` enforces global and per-tag run concurrency limits.\n
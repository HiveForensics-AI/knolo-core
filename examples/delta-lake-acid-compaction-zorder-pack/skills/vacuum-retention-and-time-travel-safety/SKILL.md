# Delta Lake VACUUM Retention & Time-Travel Safety

## Enforcing VacuumRetentionGuard
Delta Lake tracks table snapshots in `_delta_log/*.json` and periodic Parquet checkpoints, leaving superseded data files on object storage until `VACUUM` removes them.
- Never disable `spark.databricks.delta.retentionDurationCheck.enabled` or run `VACUUM RETAIN 0 HOURS` on active tables (`VacuumRetentionGuard`); doing so deletes Parquet files still read by in-flight Spark/Trino queries or concurrent streaming writers and corrupts time-travel snapshots.
- Keep `delta.deletedFileRetentionDuration` at least 7 days (default `interval 7 days`) and strictly greater than the longest running batch/streaming reader duration plus checkpoint recovery horizon.
- Align `delta.logRetentionDuration` (default `interval 30 days`) with audit/rollback SLAs so historical versions remain queryable without unbounded log bloat.\n
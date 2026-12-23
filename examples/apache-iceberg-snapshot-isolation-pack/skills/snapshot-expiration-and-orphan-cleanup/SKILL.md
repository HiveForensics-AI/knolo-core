# Snapshot Expiration and Orphan-File Cleanup Safety

Because Iceberg never mutates files in place, compacted and deleted files consume object-storage bill forever until snapshots expire — yet running cleanup aggressively destroys active queries or uncommitted writers!

## Non-negotiable maintenance safety windows

- **`expire_snapshots`**: retain snapshots for at least the maximum duration of your longest-running analytical queries plus rollback/time-travel SLA (commonly 3–7 days via `older_than` AND `retain_last >= 5`), and remember that named Iceberg **tags** and **branches** pin referenced snapshots against expiration automatically.
- **`remove_orphan_files`**: scans raw object-storage directories and deletes files unreferenced by ANY live metadata file. **CRITICAL HAZARD**: ALWAYS pass `older_than` >= **3 days** (strictly longer than any in-flight Spark/Flink/Trino job or staged transaction!), NEVER run `remove_orphan_files` with `older_than = now` (it will delete Parquet files currently being written by active jobs before their commit hits `metadata.json`!), and verify `dry_run => true` first whenever testing custom storage prefixes!

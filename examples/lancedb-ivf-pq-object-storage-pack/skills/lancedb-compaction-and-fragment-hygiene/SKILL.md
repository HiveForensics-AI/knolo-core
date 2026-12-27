---
name: lancedb-compaction-and-fragment-hygiene
description: Prevent LanceDB small-fragment slowdown and S3 storage bloat by batching appends and running periodic optimize() compaction and cleanup_old_versions.
---
# Fragment Compaction & Lifecycle Hygiene

## Storage Operations
- Batch inserts/merges into chunks of thousands of rows (never single-row `table.add([row])` in a tight loop)—each write creates a new Lance version and fragment file on S3/disk.
- Schedule `table.optimize(cleanup_older_than=timedelta(days=7))` periodically to compact small fragments, materialize deletions, update ANN indexes for newly appended rows, and prune expired versions.
- Keep `cleanup_older_than` longer than active read queries or time-travel audit windows so in-flight readers never hit missing fragment errors.

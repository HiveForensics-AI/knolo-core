# `ReplacingMergeTree` Deduplication and `FINAL` Query Caveats

`ReplacingMergeTree` deduplicates rows sharing the same sorting key ONLY asynchronously during background part merges — raw `SELECT` queries without deduplication WILL return duplicate/stale versions!

## Safe query patterns for mutable entities

- Always declare an explicit monotonic version column (`ReplacingMergeTree(updated_at_ver)`) AND (on ClickHouse 23.2+) an `is_deleted` flag column so merge order is deterministic rather than relying on insertion timing.
- Read deduplicated state either with `SELECT ... FROM tbl FINAL` (using `do_not_merge_across_partitions_select_final = 1` when keys stay inside one partition so `FINAL` parallelizes across partitions!) OR with explicit `argMax(col, updated_at_ver) GROUP BY entity_id` aggregations.
- Never assume a row written 1 second ago has replaced its prior version on disk yet without `FINAL` or `argMax`.

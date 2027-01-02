---
name: async-inserts-and-replacing-mergetree
description: Prevent Too Many Parts errors with async_insert batching and query ReplacingMergeTree cleanly.
---
# Asynchronous Inserts, Batch Sizing & ReplacingMergeTree Deduplication

## Ingestion & Deduplication Hygiene
- Batch client writes to 10K-100K rows per `INSERT` (or enable `async_insert = 1` with `wait_for_async_insert = 1`) to avoid `Too many parts` throttling from tiny single-row HTTP inserts.
- Supply an explicit monotonic version column to `ReplacingMergeTree(version)` and use `FINAL` (or `argMax(..., version) GROUP BY id`) for read-after-write consistency because background merges are asynchronous.

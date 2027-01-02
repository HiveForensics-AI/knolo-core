---
name: clickhouse-replacing-mutations
description: Safe update/deduplication patterns with ReplacingMergeTree, FINAL costs, and avoiding heavy ALTER UPDATE mutations.
---

# ClickHouse ReplacingMergeTree, Lightweight Deletes & Mutations

## Deduplication Semantics
- ReplacingMergeTree(ver, is_deleted) deduplicates rows lazily during background merges, not immediately on insert. Queries needing exact latest state must use FINAL (paired with do_not_merge_across_partitions_select_final=1) or explicit argMax(..., ver) aggregation.
- Never treat ALTER TABLE UPDATE/DELETE mutations as OLTP row updates: each mutation rewrites entire affected parts asynchronously and can stall replication queues.
- Prefer append-only versioned inserts or ClickHouse Lightweight Deletes for infrequent compliance erasures, and monitor system.mutations for is_done = 0 failures.

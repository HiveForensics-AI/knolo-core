---
name: clickhouse-replacing-mergetree-dedup
description: Handle at-least-once PeerDB CDC delivery cleanly in ClickHouse using _peerdb_version and soft-delete flags.
---
# ClickHouse ReplacingMergeTree Deduplication & Soft-Delete Queries

## Operational Guidance
- Query PeerDB-synced ClickHouse ReplacingMergeTree tables using FINAL (or ARGMAX / row_number deduplication ordered by _peerdb_version) and filter _peerdb_is_deleted = 0 so analytical aggregates never double-count updated or deleted rows.
- Monitor PeerDB Temporal workflow health and per-mirror lag metrics so schema DDL changes (column type alterations or dropped columns) trigger immediate operator alerts instead of silent mirror stalls.

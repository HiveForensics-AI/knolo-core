---
name: iceberg-snapshots-compaction
description: Managing Iceberg metadata bloat via SnapshotExpiration, rewrite_data_files, rewrite_manifests, and orphan file removal.
---

# Apache Iceberg SnapshotExpiration, Compaction & Orphan Cleanup

## Metadata & File Maintenance
- Schedule regular expire_snapshots (SnapshotExpiration) retaining only the compliance/time-travel window (e.g., older_than 7 days, retain_last 5) so manifest lists and delete files do not balloon query planning latency.
- Run rewrite_data_files (binpack or sort/Z-order) targeting 256-512 MB Parquet data files and rewrite small positional/equality delete files before read amplification degrades scan speed.
- Run remove_orphan_files only with older_than strictly older than the longest running streaming or batch writer transaction (typically >= 3 days).
- Follow data compaction with rewrite_manifests so partition min/max pruning metadata aligns cleanly with compacted files.

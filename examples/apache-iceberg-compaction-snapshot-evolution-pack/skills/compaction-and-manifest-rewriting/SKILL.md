---
name: compaction-and-manifest-rewriting
description: Eliminate S3 LIST/GET bottlenecks on streaming-ingested Iceberg tables.
---
# Small-File Compaction & Manifest File Consolidation

## Operational Guidance
- Run Iceberg rewrite_data_files (binpack or sort/Z-order) on streaming partitions to target 128 MB-512 MB Parquet files and follow with rewrite_manifests.
- Schedule expire_snapshots with retain_last and older_than windows aligned to time-travel SLAs, followed by remove_orphan_files with a safe 3-day grace window.

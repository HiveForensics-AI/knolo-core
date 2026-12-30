---
name: small-file-compaction-and-inlined-data
description: Use DuckLake data inlining for tiny streaming writes and schedule merge_adjacent_files compaction.
---
# Small-File Compaction & Data-Inlining Optimization

## Operational Guidance
- Leverage DuckLake small-insert data inlining inside the SQL catalog for frequent micro-batches, then schedule periodic flush and ducklake_merge_adjacent_files compaction jobs into 128-256 MB Parquet files for fast analytical scans.
- Partition or sort large fact tables by event date/tenant before compaction so DuckLake column min/max statistics in the SQL catalog prune 95%+ of S3 Parquet files during DuckDB queries.

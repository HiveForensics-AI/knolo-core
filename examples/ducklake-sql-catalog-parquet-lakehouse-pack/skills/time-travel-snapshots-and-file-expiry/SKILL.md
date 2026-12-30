---
name: time-travel-snapshots-and-file-expiry
description: Audit pipelines with DuckLake AT (VERSION => ...) time travel and expire old snapshots safely.
---
# ACID Time-Travel Audits & Safe Snapshot Expiration

## Operational Guidance
- Pin analytical reports and ML training runs to explicit DuckLake snapshot versions (SELECT ... FROM tbl AT (VERSION => ...)) for reproducible historical reads without copying Parquet datasets.
- Schedule ducklake_expire_snapshots with a conservative retention window (e.g. 7-14 days) followed by ducklake_cleanup_old_files so obsolete Parquet files reclaim S3 storage without breaking active long-running queries.

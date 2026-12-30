---
name: ufs-metadata-sync-and-cache-coherency
description: Prevent stale reads in Alluxio by configuring UFS metadata sync intervals and immutable dataset conventions.
---
# Under-File-System Metadata Sync & Immutable Dataset Hygiene

## Operational Guidance
- Prefer immutable versioned object paths in S3/GCS for ML training datasets so Alluxio can cache metadata and pages aggressively without per-open HEAD/STAT round-trips to the under-file system.
- For mutable analytics tables, set bounded alluxio.user.file.metadata.sync.interval (or trigger explicit load/free commands after ETL commits) so Presto/Trino/Spark never read stale partition listings.

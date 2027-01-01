---
name: ingester-wal-and-s3-block-compaction
description: Store high-volume distributed traces cheaply on object storage with zero external index DB.
---
# Ingester WAL Durability & S3 Block Compactor Sizing

## Operational Guidance
- Mount Tempo Ingester WAL on fast persistent SSDs with replication_factor >= 2 and flush blocks cleanly to S3/GCS using vParquet4 encoding for fast TraceQL column scans.
- Size Compactor ephemeral disk and block_retention per tenant while monitoring tempo_compactor_blocks_marked_for_deletion and ingester flush errors.

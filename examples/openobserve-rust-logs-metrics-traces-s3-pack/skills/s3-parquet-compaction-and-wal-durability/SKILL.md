---
name: s3-parquet-compaction-and-wal-durability
description: Back OpenObserve clusters with S3/MinIO Parquet storage and SSD-backed ingester WAL volumes.
---
# S3 Parquet Storage, Compactor Sizing & Ingester WAL Safety

## Operational Guidance
- Configure OpenObserve in HA mode (separate ingester, querier, compactor, router, and alertmanager roles) backed by S3/GCS Parquet object storage and fast local SSD PVCs for ingester WAL buffering.
- Monitor WAL file count, compactor merge duration, and S3 PUT/GET error rates so small 60-second Parquet files compact cleanly into query-efficient hour/day blocks.

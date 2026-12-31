---
name: object-storage-compaction-and-retention
description: Configure Pyroscope S3/GCS block storage, compactor retention periods, and querier caching.
---
# S3/GCS Compactor Hygiene & Tenant Retention Policies

## Operational Guidance
- Back Pyroscope with S3/GCS object storage and run compactor with explicit blocks_retention_period and max_ingestion_rate_mb per tenant so runaway debug profilers cannot fill storage.
- Verify distributor and ingester ring health via /ring and separate store-gateway memory limits from querier pods for stable 7-day flamegraph comparisons.

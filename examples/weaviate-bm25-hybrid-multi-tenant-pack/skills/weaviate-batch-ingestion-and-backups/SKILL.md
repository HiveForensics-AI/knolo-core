---
name: weaviate-batch-ingestion-and-backups
description: Ingest millions of objects smoothly into Weaviate with dynamic batching, ASYNC_INDEXING, and automated object-storage snapshots.
---
# Ingestion Throughput & Cluster Operations

## Operations
- Always ingest bulk documents via Weaviate **Batch API** (`batch.dynamic()` with error checking on `failed_objects`) and deterministic UUIDv5 IDs (`generate_uuid5`) so retries stay idempotent.
- Enable `ASYNC_INDEXING=true` during large initial backfills to decouple write acknowledgment from HNSW graph construction, monitoring background queue drain before serving traffic.
- Run 3-node Raft clusters with `replicationFactor: 3` and scheduled S3/GCS backups (`POST /v1/backups/s3`) verified via periodic restore drills.

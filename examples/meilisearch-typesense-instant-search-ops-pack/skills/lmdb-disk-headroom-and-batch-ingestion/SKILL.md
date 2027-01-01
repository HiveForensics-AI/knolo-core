---
name: lmdb-disk-headroom-and-batch-ingestion
description: Avoid task-queue backlogs and map-full errors during catalog syncs.
---
# LMDB Disk Headroom & Batched Document Ingestion

## Operational Guidance
- Batch document upserts into multi-megabyte chunks (thousands of docs per request) rather than single-document HTTP writes so Meilisearch builds inverted indexes efficiently.
- Monitor task queue backlog and maintain at least 2x index size in free NVMe space for LMDB copy-on-write transactions and dump exports.

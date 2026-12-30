---
name: hnsw-metric-and-batch-upsert-hygiene
description: Pin Chroma HNSW cosine/l2 space at creation time and batch deterministic ID upserts for safe re-indexing.
---
# HNSW Distance Metric Pinning & Idempotent Batch Upserts

## Operational Guidance
- Set hnsw:space explicitly at collection creation (cosine for normalized text embeddings, l2 or ip as required by the model) because changing distance space later requires rebuilding the collection.
- Assign deterministic content-hashed document IDs (for example docId:chunkIndex:sha256) and upsert in batches of 100-500 records so interrupted ingestion pipelines re-run idempotently without duplicating vectors.

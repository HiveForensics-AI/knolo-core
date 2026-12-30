---
name: incremental-live-rag-connectors
description: Wire Pathway streaming document connectors (S3, SharePoint, Kafka) into incrementally updated vector/BM25 indexes.
---
# Incremental Live RAG Pipelines & Real-Time Index Sync

## Operational Guidance
- Use Pathway streaming file/object connectors with deterministic document IDs so updated or deleted source PDFs/Markdown files incrementally re-embed and purge stale chunks automatically without full nightly re-indexing.
- Configure Pathway hybrid document store (BM25 + vector KNN) with explicit chunk size/overlap and metadata filters (tenant_id, acl_group) enforced on every live query endpoint.

---
name: persistence-snapshots-and-recovery
description: Enable Pathway persistence backends (S3/local filesystem) and snapshot intervals so restarts avoid re-embedding.
---
# Durable Persistence Snapshots & Zero-Recompute Restarts

## Operational Guidance
- Configure pw.persistence.Config backed by durable persistent volumes or S3 with explicit snapshot_interval_ms so pod restarts resume from committed connector offsets and cached embeddings instead of re-paying LLM embedding API costs.
- Pin deterministic UDF caching (pw.udf(cache_strategy=...)) around expensive external embedding or extraction calls so unchanged document chunks hit persistent cache across pipeline restarts.

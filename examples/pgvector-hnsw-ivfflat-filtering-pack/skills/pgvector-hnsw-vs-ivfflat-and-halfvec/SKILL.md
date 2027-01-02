---
name: pgvector-hnsw-vs-ivfflat-and-halfvec
description: Maximize pgvector recall and halve index RAM using HNSW with halfvec/binary quantization and properly sized maintenance_work_mem during index creation.
---
# pgvector Index Selection & Memory Sizing

## Indexing Rules
- Default to **HNSW** (`USING hnsw (embedding vector_cosine_ops)`) over IVFFlat in `pgvector` for production workloads with ongoing inserts/updates (HNSW requires no training step and keeps steady recall as data grows).
- Store or index 1536–3072 dim embeddings as `halfvec` (`(embedding::halfvec(1536)) halfvec_cosine_ops`) or `binary_quantize(embedding)::bit(1536)` + re-rank top-K to cut index RAM by 2x–32x so the entire HNSW graph fits comfortably in PostgreSQL `shared_buffers` / OS page cache.
- Raise session `SET maintenance_work_mem = '4GB'; SET max_parallel_maintenance_workers = 4;` before running `CREATE INDEX CONCURRENTLY` to avoid 10x slower disk-spilling HNSW builds.

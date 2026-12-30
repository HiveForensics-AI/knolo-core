---
name: hybrid-bm25-pgvector-rrf-queries
description: Combine ParadeDB BM25 lexical scores with pgvector HNSW similarity using bounded CTEs and Reciprocal Rank Fusion.
---
# Hybrid BM25 + pgvector Reciprocal Rank Fusion (RRF) Tuning

## Operational Guidance
- Fetch bounded top-K candidates (for example LIMIT 50) independently from a ParadeDB BM25 CTE and a pgvector HNSW CTE, then fuse rankings via 1/(k + rank) with k=60 so neither score scale dominates arbitrarily.
- Validate hybrid query plans with EXPLAIN (ANALYZE, BUFFERS) to confirm both the BM25 index scan and HNSW index scan run with zero sequential table fallback under tenant filters.

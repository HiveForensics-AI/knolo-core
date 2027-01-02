---
name: pgvector-vacuum-bloat-and-hybrid-rrf
description: Keep pgvector indexes fast under churn with tuned autovacuum and build accurate single-DB hybrid search using PostgreSQL tsvector + Reciprocal Rank Fusion.
---
# Maintenance & Single-Database Hybrid Search

## Operations & Hybrid Retrieval
- Verify vector index usage with `EXPLAIN (ANALYZE, BUFFERS)`—watch for silent fallback to `Seq Scan` when table row counts are small or planner costs misestimate.
- Combine PostgreSQL full-text `tsvector` (GIN index) with `pgvector` HNSW in a single SQL query using Reciprocal Rank Fusion (`1.0 / (60 + rank)`) to capture both exact SKUs/codes and semantic meaning.
- Tune per-table `autovacuum_vacuum_scale_factor` aggressively on frequently updated vector tables and monitor dead-tuple bloat in HNSW graphs.

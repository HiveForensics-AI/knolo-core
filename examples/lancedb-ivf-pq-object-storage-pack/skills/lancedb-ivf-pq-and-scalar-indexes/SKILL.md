---
name: lancedb-ivf-pq-and-scalar-indexes
description: Tune LanceDB vector search latency and recall accurately with IVF_PQ/IVF_HNSW_SQ, BTree/Bitmap scalar indexes, and refine_factor rescoring.
---
# LanceDB Vector & Scalar Index Tuning

## Index Design
- Wait until a `lancedb` table has sufficient rows (~50k–100k+) before building an `IVF_PQ` or `IVF_HNSW_SQ` ANN index (below that threshold, exact flat SIMD scans are faster and 100% accurate), sizing `num_partitions ≈ sqrt(num_rows)` and `num_sub_vectors = dim / 16`.
- Combine `nprobes` (`20–50`) with `refine_factor` (`10–50`) at query time to fetch and re-score full-precision vectors from disk/NVMe cache, recovering >95% recall@10.
- Create **Scalar Indexes** (`BTREE` for timestamps/IDs, `BITMAP` for low-cardinality categories, `FTS` for BM25) on columns used in `.where(...)` pre-filters so filtered searches avoid full column scans.

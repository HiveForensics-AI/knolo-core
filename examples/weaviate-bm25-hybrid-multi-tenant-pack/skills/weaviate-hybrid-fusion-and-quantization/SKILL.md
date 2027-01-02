---
name: weaviate-hybrid-fusion-and-quantization
description: Cut Weaviate RAM usage 4x-32x without sacrificing recall using PQ/SQ/BQ quantization with rescoreLimit and RelativeScoreFusion hybrid search.
---
# Hybrid Search & Vector Quantization

## Recall & RAM Tuning
- Prefer `relativeScoreFusion` over legacy `rankedFusion` in Weaviate hybrid search, tuning `alpha` (`0.5–0.75` depending on exact-ID vs semantic queries) against an offline golden evaluation set.
- Enable **Product Quantization (PQ)**, **Scalar Quantization (SQ)**, or **Binary Quantization (BQ)** (for high-dim 1536+ embeddings with `rescoreLimit: 200`) to cut HNSW RAM footprints by 4x–32x while keeping disk-backed uncompressed vectors for rescoring.
- Set `ef` at query time above `limit` (`ef >= 64–128`) and measure recall@10 before tightening compression segments.

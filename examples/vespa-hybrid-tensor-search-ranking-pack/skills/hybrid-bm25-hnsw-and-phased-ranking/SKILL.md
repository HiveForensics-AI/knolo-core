---
name: hybrid-bm25-hnsw-and-phased-ranking
description: Combine Vespa BM25 and HNSW nearestNeighbor retrieval with cheap first-phase and expressive second-phase rankers.
---
# Hybrid BM25 + HNSW Retrieval & Multi-Phase Ranking

## Operational Guidance
- Pair Vespa weakAnd/BM25 lexical matching with HNSW nearestNeighbor retrieval using targetHits and paged/int8-quantized tensor attributes where appropriate to balance recall against content-node RAM.
- Keep first-phase ranking expressions cheap (dot product + BM25) over all matched documents and reserve expensive cross-encoder or heavy tensor second-phase reranking strictly for rerank-count top candidates (for example 100-400).

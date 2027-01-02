---
name: rag-hybrid-retrieval-rrf-rerank
description: Combining exact lexical BM25 with dense embeddings via HybridRrfFusion and two-stage cross-encoder reranking.
---

# RAG HybridRrfFusion (BM25 + Dense) & Cross-Encoder Reranking

## Recall & Precision Pipeline
- Pair dense vector search with lexical BM25 using Reciprocal Rank Fusion (`1 / (k + rank)`, HybridRrfFusion) so exact identifiers, error codes, SKUs, and version numbers are never missed by semantic embeddings.
- Retrieve top-50 candidates via fast first-stage hybrid search, then rerank down to top-5 to top-8 with a cross-encoder reranker and enforce strict tenant/ACL metadata filters *inside* the retrieval query (pre-filter, never post-filter after top-k).

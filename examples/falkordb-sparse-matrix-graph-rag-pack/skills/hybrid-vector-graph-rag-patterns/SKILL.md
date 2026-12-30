---
name: hybrid-vector-graph-rag-patterns
description: Combine FalkorDB HNSW vector indexes with 1-2 hop Cypher neighborhood expansion for grounded agent RAG.
---
# Vector Entry-Point Retrieval & Bounded Graph Expansion

## Operational Guidance
- Query db.idx.vector.queryNodes with a strict top-K cap (5-15 seed entities) and expand at most 1 to 2 typed relationship hops with score/timestamp filters so LLM context stays compact and low-latency.
- Maintain normalized entity canonicalization keys on nodes before upserting extracted triples so duplicate entity nodes do not fragment graph neighborhoods.

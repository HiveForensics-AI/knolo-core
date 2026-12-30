---
name: graphblas-indexing-and-parameterized-cypher
description: Use parameterized GRAPH.QUERY calls, exact/fulltext/vector indexes, and read-only routing in FalkorDB.
---
# Parameterized Cypher Execution & Multi-Modal Graph Indexing

## Operational Guidance
- Always pass query parameters via CYPHER key=val prefixes rather than interpolating literals into Cypher strings so FalkorDB reuses compiled execution plans in its query cache.
- Use GRAPH.RO_QUERY for read-only traversals so FalkorDB executes concurrent reads without acquiring graph-level write locks and routes read load cleanly to replicas.

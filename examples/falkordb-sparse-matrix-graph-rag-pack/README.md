# FalkorDB Sparse-Matrix Cypher Graph Engine, Vector-Graph Hybrid RAG & Redis Persistence Knowledge Pack

Original Apache-2.0 engineering runbook covering FalkorDB GraphBLAS sparse-matrix traversals, vector+Cypher GraphRAG indexing, and RDB/AOF durability isolation.

## Included Skills
- `graphblas-indexing-and-parameterized-cypher` - Parameterized Cypher Execution & Multi-Modal Graph Indexing
- `hybrid-vector-graph-rag-patterns` - Vector Entry-Point Retrieval & Bounded Graph Expansion
- `memory-isolation-and-aof-rdb-persistence` - Execution Thread Sizing & Fork-Safe RDB/AOF Persistence

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3abf9c7f3054f996708c05b9c8369d995ac1485fe366022f4b486f63e392d7d1`)
- Verified `stateRoot`: `sha256-d4b2f0d7cd8f36449c206b18b85146bbffc8add288058324ad038929a789095a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/falkordb-sparse-matrix-graph-rag-pack/build.mjs
node examples/falkordb-sparse-matrix-graph-rag-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).

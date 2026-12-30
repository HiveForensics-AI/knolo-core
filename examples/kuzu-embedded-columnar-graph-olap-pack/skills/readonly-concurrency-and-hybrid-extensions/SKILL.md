---
name: readonly-concurrency-and-hybrid-extensions
description: Serve concurrent read-only Kuzu queries safely across processes and pair FTS/HNSW extensions with Cypher.
---
# Read-Only Concurrency Boundaries & Vector/FTS Extensions

## Operational Guidance
- Enforce a single-writer process model for mutable Kuzu databases, or open immutable published snapshots with read_only=true across multiple stateless API workers for lock-free concurrent Cypher serving.
- Keep vector HNSW and full-text search indexes rebuilt in offline staging pipelines and atomically swap the verified Kuzu database folder into serving pods.

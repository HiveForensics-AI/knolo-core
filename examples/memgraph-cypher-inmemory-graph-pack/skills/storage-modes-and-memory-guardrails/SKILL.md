---
name: storage-modes-and-memory-guardrails
description: Select IN_MEMORY_TRANSACTIONAL vs IN_MEMORY_ANALYTICAL modes and bound Memgraph RSS headroom.
---
# Storage-Mode Selection & In-Memory RSS Headroom

## Operational Guidance
- Use IN_MEMORY_ANALYTICAL during massive initial graph loads for zero-lock throughput and minimal RAM overhead, then switch back to IN_MEMORY_TRANSACTIONAL before opening concurrent production traffic.
- Set --memory-limit to 75-80% of host RAM, monitor SHOW STORAGE INFO continuously, and reserve headroom for concurrent snapshot serialization and multi-hop Cypher query workspaces.

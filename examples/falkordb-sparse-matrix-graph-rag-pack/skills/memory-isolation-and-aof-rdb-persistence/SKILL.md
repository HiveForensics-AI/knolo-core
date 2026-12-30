---
name: memory-isolation-and-aof-rdb-persistence
description: Size FalkorDB THREAD_COUNT, MAX_QUEUED_QUERIES, and AOF/RDB persistence without fork OOM stalls.
---
# Execution Thread Sizing & Fork-Safe RDB/AOF Persistence

## Operational Guidance
- Disable eviction policies (maxmemory-policy noeviction) on FalkorDB instances because evicting a single graph key drops an entire multi-tenant graph rather than an individual node.
- Reserve 30-40% free host RAM for copy-on-write fork overhead during RDB/AOF rewrites, enable TIMEOUT on GRAPH.QUERY calls, and isolate large tenant graphs into separate graph keys.

---
name: replication-and-client-pipeline-tuning
description: Ensure clean failover and low tail latency for Redis-compatible clients.
---
# Primary-Replica Sync & Pipelined Client Tuning

## Operational Guidance
- Monitor Dragonfly replication_offset and memory_used_bytes Prometheus metrics and verify client libraries enable RESP3 or pipelining where supported.
- Test Lua script determinism and multi-key transactions against Dragonfly atomic-shard semantics before cutting over stateful Redis workloads.

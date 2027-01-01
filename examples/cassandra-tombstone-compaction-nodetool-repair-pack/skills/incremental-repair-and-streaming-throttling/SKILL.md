---
name: incremental-repair-and-streaming-throttling
description: Maintain replica consistency without degrading foreground query latency.
---
# Nodetool Incremental Repair & Streaming Throughput Caps

## Operational Guidance
- Run nodetool repair -pr (or Cassandra Reaper subrange scheduling) on every node inside gc_grace_seconds to keep entropy bounded.
- Cap stream_throughput_outbound and compaction_throughput_mb_per_sec in cassandra.yaml so rebuilds and repairs never saturate NVMe queues.

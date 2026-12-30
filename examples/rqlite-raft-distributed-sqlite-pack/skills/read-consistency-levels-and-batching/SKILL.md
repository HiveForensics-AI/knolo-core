---
name: read-consistency-levels-and-batching
description: Choose weak, linearizable, or none read levels and batch SQL writes into queued or transactional endpoints.
---
# Read Consistency Trade-Offs & High-Throughput Write Batching

## Operational Guidance
- Default to level=weak reads for low-latency leader reads, reserve level=strong or level=linearizable for strict post-failover invariants, and use level=none with freshness bounds on non-voting read nodes.
- Group high-frequency SQL inserts into single POST /db/execute?transaction arrays (or /db/execute?queue for async telemetry) so Raft commits one log entry per batch instead of one fsync per row.

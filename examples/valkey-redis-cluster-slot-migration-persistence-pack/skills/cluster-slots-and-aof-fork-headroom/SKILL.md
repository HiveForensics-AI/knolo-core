---
name: cluster-slots-and-aof-fork-headroom
description: Prevent OOM kills during BGSAVE and AOF rewrites.
---
# Hash-Slot Rebalancing & Copy-on-Write Fork Memory Headroom

## Operational Guidance
- Reserve at least 35%–50% free RAM above maxmemory on Valkey/Redis nodes running AOF rewrite or RDB snapshots so Linux copy-on-write pages never trigger the OOM killer.
- Disable Transparent Huge Pages (THP) on host kernels to eliminate multi-millisecond latency spikes during background forks.

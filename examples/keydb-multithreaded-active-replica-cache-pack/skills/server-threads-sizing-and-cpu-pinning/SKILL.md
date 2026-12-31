---
name: server-threads-sizing-and-cpu-pinning
description: Tune KeyDB server-threads and server-thread-affinity to match container CPU quotas without lock contention.
---
# KeyDB server-threads Sizing & Lock Contention Hygiene

## Operational Guidance
- Set server-threads to 2-4 (matching dedicated vCPU limits rather than oversubscribing 32+ threads) and benchmark with memtier_benchmark, because excessive thread counts increase spinlock contention on hot keys.
- Disable Linux Transparent Huge Pages (THP=never) and set vm.overcommit_memory=1 so background RDB/AOF forks do not cause latency spikes.

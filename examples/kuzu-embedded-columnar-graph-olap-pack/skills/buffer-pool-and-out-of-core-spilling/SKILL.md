---
name: buffer-pool-and-out-of-core-spilling
description: Configure Kuzu buffer_pool_size, max_num_threads, and checkpoint intervals for large analytical graphs.
---
# Buffer-Pool Sizing & Out-of-Core Graph Query Stability

## Operational Guidance
- Set buffer_pool_size explicitly to 60-75% of container cgroup memory (rather than relying on host RAM detection) so Kuzu spills intermediate hash-join partitions safely to disk instead of triggering container OOM kills.
- Run explicit CHECKPOINT after major batch loads before packaging or snapshotting the Kuzu database directory for read-only analytical replicas.

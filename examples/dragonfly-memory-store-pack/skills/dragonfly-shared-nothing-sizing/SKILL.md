# Dragonfly Shared-Nothing Threading & Memory Budgets

## Operational Rules
- Size `--maxmemory` to at most 80 percent of container or host RAM so io_uring buffers, per-thread slabs, and connection queues never trigger the Linux OOM killer.
- Match `--proactor_threads` to the container CPU limit (rather than host physical cores) to prevent CFS throttling and tail-latency jitter in Kubernetes.
- Prefer Linux kernels >= 5.10 with `io_uring` enabled for optimal async I/O throughput; fall back to `--force_epoll` only on restricted container seccomp profiles.
- Monitor per-shard memory balance and key distribution so giant hot keys or huge single collections do not skew one thread shard.

## Verification Checklist
- Confirm `INFO MEMORY` shows `used_memory` comfortably below `maxmemory` with low fragmentation ratio.
- Verify `INFO STATS` reports zero unexpected command rejections or memory eviction spikes.\n
---
name: pool-sizing-and-cow-smart-spawning
description: Maximize Ruby/Python/Node memory efficiency with Copy-on-Write preloading without OOMing hosts.
---
# MaxPoolSize Sizing, MinInstances & Smart Spawning

## Operational Guidance
- Calculate passenger_max_pool_size from available RAM divided by peak per-process RSS and set passenger_min_instances >= 2 with passenger_pre_start for zero cold-start latency.
- Keep passenger_spawn_method smart enabled and close/reopen DB/Redis connections inside PhusionPassenger.on_event(:starting_worker_process) hooks so forked children never share sockets.

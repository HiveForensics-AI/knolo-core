---
name: queue-isolation-and-worker-recycling
description: Stop slow batch exports from starving interactive user notifications.
---
# Dedicated SLA Queue Routing & Max-Tasks-Per-Child Recycling

## Operational Guidance
- Split queues by latency tier (critical/default/bulk) with dedicated worker pools and set soft_time_limit + time_limit on every task.
- Configure --max-tasks-per-child and --max-memory-per-child to recycle Python worker processes cleanly before RSS leaks trigger OOM kills.

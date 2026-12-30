---
name: redis-noeviction-and-graceful-shutdown
description: Run Asynq on dedicated noeviction AOF Redis with ShutdownTimeout aligned to Kubernetes terminationGracePeriod.
---
# Dedicated noeviction Redis & Zero-Drop Worker Shutdown

## Operational Guidance
- Always back Asynq with a dedicated Redis instance configured with maxmemory-policy noeviction and AOF persistence (appendonly yes), never sharing an LRU cache Redis that silently evicts queued task keys.
- Set asynq.Config.ShutdownTimeout shorter than Kubernetes terminationGracePeriodSeconds and monitor archived/retry queue depths via asynqmon or Prometheus metrics.

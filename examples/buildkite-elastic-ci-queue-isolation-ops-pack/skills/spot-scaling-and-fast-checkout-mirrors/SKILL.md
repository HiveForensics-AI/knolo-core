---
name: spot-scaling-and-fast-checkout-mirrors
description: Cut build startup latency while keeping CI infrastructure spend low.
---
# Elastic Spot Scaling & Local Git Mirror Caching

## Operational Guidance
- Use Buildkite git-mirrors-path on persistent warm EBS/NVMe caches (for trusted single-tenant queues) and run disconnected/clean checkouts for untrusted workloads.
- Tune Elastic CI stack ScaleInIdlePeriod and spot-interruption graceful exit hooks so jobs retry cleanly on preemption.

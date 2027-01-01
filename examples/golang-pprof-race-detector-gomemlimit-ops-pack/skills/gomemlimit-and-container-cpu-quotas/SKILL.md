---
name: gomemlimit-and-container-cpu-quotas
description: Prevent Go container OOM kills and CFS CPU throttling stalls.
---
# Container-Aware GOMEMLIMIT & CPU Quota Alignment

## Operational Guidance
- Set GOMEMLIMIT to ~80%-85% of the Kubernetes container memory limit (with GOGC tuned intentionally) so Go GC cycles aggressively before hitting cgroup OOM kills.
- Match GOMAXPROCS to container CPU limits (via automaxprocs or Go runtime cgroup awareness) so goroutine scheduling avoids Linux CFS quota throttling.

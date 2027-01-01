---
name: resource-groups-and-memory-pool-caps
description: Isolate interactive BI dashboards from heavy ad-hoc ETL scans.
---
# Resource Groups & Per-Query Memory Guardrails

## Operational Guidance
- Define Trino resource-groups.json policies separating BI, ad-hoc, and ETL queues with hardMemoryLimit, maxRunning, and softCpuLimit quotas.
- Cap query.max-memory-per-node and query.max-total-memory so a single cartesian join fails cleanly instead of stalling all concurrent workers.

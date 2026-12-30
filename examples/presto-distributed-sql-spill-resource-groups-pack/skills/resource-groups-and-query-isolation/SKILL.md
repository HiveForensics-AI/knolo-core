---
name: resource-groups-and-query-isolation
description: Configure Presto resource-groups.json to isolate interactive BI queries from heavy ad-hoc and ETL workloads.
---
# Presto Resource Groups & Interactive/Batch Queue Isolation

## Operational Guidance
- Separate interactive dashboard users, ad-hoc analysts, and scheduled ETL jobs into distinct Presto resource groups with explicit softMemoryLimit, hardConcurrencyLimit, maxQueued, and hardCpuLimit so one runaway cross-join never starves BI SLA queues.
- Set query.max-execution-time and query.max-total-memory-per-node globally as hard safety rails while granting elevated caps only to designated batch ETL groups.

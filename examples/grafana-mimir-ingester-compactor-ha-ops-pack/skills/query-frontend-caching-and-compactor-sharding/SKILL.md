---
name: query-frontend-caching-and-compactor-sharding
description: Serve multi-week PromQL dashboards in under a second at scale.
---
# Query-Frontend Result Caching & Compactor Sharding

## Operational Guidance
- Back Mimir query-frontend, store-gateway, and chunks cache with Memcached and enable query splitting by interval to parallelize heavy range queries.
- Run Mimir compactor with split-and-merge sharding enabled and monitor cortex_compactor_runs_failed_total.

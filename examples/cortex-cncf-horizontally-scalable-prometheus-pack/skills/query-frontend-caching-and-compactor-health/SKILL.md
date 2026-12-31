---
name: query-frontend-caching-and-compactor-health
description: Front Cortex queriers with query-frontend + Memcached results caching and alert on compactor lag.
---
# Query-Frontend Caching & Compactor Backlog Alerts

## Operational Guidance
- Place query-frontend with split_queries_by_interval and Memcached/Redis index/chunk/results caches ahead of queriers to keep Grafana multi-week dashboards fast.
- Monitor cortex_compactor_runs_failed_total and cortex_bucket_blocks_count so block compaction never falls behind and bloats store-gateway startup syncs.

---
name: store-gateway-index-cache-and-frontend
description: Keep 90-day PromQL dashboards sub-second without OOMing Store Gateways.
---
# Store Gateway Index Caching & Query Frontend Splitting

## Operational Guidance
- Place Thanos Query Frontend in front of Thanos Querier with query-range splitting (--query-range.split-interval=24h) and Memcached/Redis response + Store Gateway index-cache.
- Size Store Gateway --index-cache-size and --chunk-pool-size conservatively relative to container memory limits and filter time ranges with --min-time/--max-time sharding.

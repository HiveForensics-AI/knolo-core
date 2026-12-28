---
name: thanos-mimir-query-frontend-and-store-cache
description: Prevent slow multi-month PromQL queries from crashing Thanos/Mimir by deploying Query Frontend with Redis/Memcached result caching and Store index caches.
---
# Query Acceleration & Caching

## Query Performance
- Place **Query Frontend** in front of Queriers with `--query-range.split-interval=24h` and Memcached/Redis result caching so 30-day Grafana ranges parallelize into 30 cached 1-day sub-queries.
- Size Store Gateway `--index-cache-size` / external Memcached generously and enable `--min-time` / `--max-time` sharding on Store Gateways so hot queries never pull cold S3 index headers repeatedly.
- Set `--query.max-concurrent` and `--query.timeout=2m` to protect Querier RAM from unbounded regex queries.

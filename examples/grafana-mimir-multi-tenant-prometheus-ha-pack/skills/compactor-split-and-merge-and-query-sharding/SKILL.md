---
name: compactor-split-and-merge-and-query-sharding
description: Enable Mimir split-and-merge compactor, bucket index, and query-frontend sharding for fast long-range PromQL.
---
# Split-and-Merge Compaction, Bucket Index & Query Sharding

## Operational Guidance
- Run the compactor with split-and-merge compaction and bucket-index generation enabled so store-gateways avoid listing millions of S3 objects on startup or tenant sync.
- Front queriers with query-frontend (split_queries_by_interval, results caching in Memcached/Redis) and shuffle-sharding so a single tenant's 90-day high-cardinality query cannot starve other tenants.

---
name: online-shard-rebalancer-and-skew
description: Run citus_rebalance_start with logical replication and split hot tenant shards before storage skew hits limits.
---
# Online Shard Rebalancing & Hot-Tenant Isolation

## Operational Guidance
- Verify wal_level=logical and primary/replica identity keys on distributed tables before running citus_rebalance_start so shard moves stream writes online without blocking application transactions.
- Monitor pg_dist_shard_placement sizes and call isolate_tenant_to_new_shard for outlier enterprise tenants before a single shard saturates one worker disk or connection pool.

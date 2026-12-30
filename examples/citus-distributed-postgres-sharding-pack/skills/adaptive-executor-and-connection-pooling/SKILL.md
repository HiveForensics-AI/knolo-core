---
name: adaptive-executor-and-connection-pooling
description: Tune citus.max_adaptive_executor_pool_size and PgBouncer transaction pooling on Citus coordinators.
---
# Adaptive Executor Concurrency & Coordinator Pool Sizing

## Operational Guidance
- Front the Citus coordinator with PgBouncer in transaction pooling mode and keep citus.max_adaptive_executor_pool_size bounded (for example 4-8) so analytical multi-shard queries do not exhaust worker max_connections.
- Inspect citus_stat_statements to separate fast router queries from multi-shard scatter-gather queries and add missing shard-key predicates before scaling worker count.

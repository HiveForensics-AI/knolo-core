---
name: plancache-and-memory-governance
description: Prevent LLVM query compilation spikes and isolate interactive OLTP from analytical scans using Resource Pools.
---
# Parameterized Queries, Plan Cache Hygiene & Resource Pools

## Query Compilation & Isolation
- Always use parameterized queries (and verify `plancache` hit rates) so literal-interpolated SQL does not trigger repeated LLVM codegen stalls and plan-cache bloat.
- Assign BI/analytics users to capped `RESOURCE POOLS` (`MEMORY_PERCENTAGE`, `QUERY_TIMEOUT`, `MAX_CONCURRENCY`) so runaway aggregations cannot OOM leaf nodes serving live traffic.

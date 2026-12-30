---
name: admin-memory-runtime-disk-persistence
description: Follow ProxySQL three-layer configuration promotion (MEMORY -> RUNTIME -> DISK) and digest observability.
---
# Three-Layer Config Promotion & Query Digest Profiling

## Operational Guidance
- Always pair every admin table change with LOAD MYSQL TO RUNTIME followed by SAVE MYSQL TO DISK so hot-reloaded routing rules survive container restarts and config drift checks.
- Query stats_mysql_query_digest ordered by sum_time to identify unindexed queries or hot SELECT candidates suitable for short-TTL cache_ttl rules before scaling database hardware.

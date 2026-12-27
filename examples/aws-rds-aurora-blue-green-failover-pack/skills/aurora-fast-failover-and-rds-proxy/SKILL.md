---
name: aurora-fast-failover-and-rds-proxy
description: Cut Aurora failover outage windows from minutes to seconds by eliminating JVM DNS caching, using RDS Proxy or AWS Advanced JDBC/Go wrappers, and checking read-only status.
---
# Fast Failover & Connection Resilience

## Failover Engineering
- Set JVM `networkaddress.cache.ttl=1` (or adopt the AWS Advanced JDBC/Node/Python Wrapper) so application pools do not keep routing writes to a demoted former primary after an Aurora failover.
- When fronting Aurora with RDS Proxy, avoid session-pinning patterns (session-level `SET` variables, prepared statements on older engines, temporary tables) that prevent connection multiplexing.
- Configure health checks and pools to reject read-only connections on write pools (`target_session_attrs=read-write` in libpq).

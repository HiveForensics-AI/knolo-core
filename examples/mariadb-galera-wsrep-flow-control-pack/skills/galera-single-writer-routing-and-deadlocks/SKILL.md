---
name: galera-single-writer-routing-and-deadlocks
description: Prevent multi-master certification deadlocks and cluster-wide DDL locks in Galera by directing writes to one primary node and choosing TOI vs RSU deliberately.
---
# Write Routing & Online Schema Changes

## Application & DDL Discipline
- Even though Galera supports multi-master writes, route all application writes to a **single active writer** via ProxySQL/HAProxy (with automatic failover) to eliminate optimistic certification deadlocks (`ERROR 1213 Deadlock found when trying to get lock` on `COMMIT`).
- Remember default `wsrep_OSU_method=TOI` (Total Order Isolation) locks the **entire cluster** simultaneously for blocking `ALTER TABLE`; use `pt-online-schema-change` / `gh-ost` or Rolling Schema Upgrade (`RSU`) for backward-compatible index additions on large tables.
- Enable `wsrep_sync_wait=1` selectively only on sessions requiring strict causal read-after-write consistency on a different node.

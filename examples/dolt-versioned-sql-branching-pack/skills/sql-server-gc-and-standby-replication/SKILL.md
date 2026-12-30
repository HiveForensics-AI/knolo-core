---
name: sql-server-gc-and-standby-replication
description: Schedule dolt_gc storage compaction and configure Dolt primary-standby replication for HA reads.
---
# Prolly-Tree Garbage Collection & Standby Replication Hygiene

## Operational Guidance
- Run periodic CALL dolt_gc() (or automated archive/gc windows) on write-heavy Dolt sql-server instances to reclaim unreferenced Prolly-tree chunks from abandoned staging branches.
- Configure cluster standby replication with explicit cluster.standby_remotes and monitor dolt_cluster_status replication lag before promoting a standby during primary maintenance.

---
name: datastore-gc-and-dispatch-clustering
description: Tune SpiceDB PostgreSQL/CockroachDB GC windows, watch API streaming, and consistent-hash dispatch clusters.
---
# Datastore GC Windows & Consistent-Hash Dispatch Clustering

## Operational Guidance
- Deploy multiple SpiceDB pods with consistent-hash dispatch mesh enabled (--dispatch-upstream-addr) so sub-problem permission evaluations route to the same warm cache pod across the cluster.
- Set --datastore-gc-window (for example 24h) and --datastore-gc-interval carefully on PostgreSQL/CockroachDB backends to balance audit/ZedToken snapshot retention against table bloat and MVCC vacuum load.

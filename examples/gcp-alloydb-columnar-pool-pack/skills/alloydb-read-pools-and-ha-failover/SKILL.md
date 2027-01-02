---
name: alloydb-read-pools-and-ha-failover
description: Scale reads and survive zone outages on Google Cloud AlloyDB using separate OLTP vs BI read pools, HA regional primaries, and connection pool rotation.
---
# Read-Pool Isolation & High Availability

## Topology Rules
- Always provision production primary instances as `HIGH_AVAILABILITY` (dual-zone active + standby) for sub-60-second automatic failover with zero data loss backed by AlloyDB's distributed log-processing storage layer.
- Separate latency-sensitive OLTP read traffic and heavy BI/export scans into **two distinct Read Pools** with independent vCPU/node scaling so a giant report never degrades API reads.
- Tune application pool `maxLifetime` (or use AlloyDB built-in / PgBouncer pooling) so connections rebalance cleanly after adding Read Pool nodes.

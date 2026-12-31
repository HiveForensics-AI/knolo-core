---
name: cluster-topology-and-online-slot-migration
description: Manage Kvrocks Cluster topology via kvrocks-controller with safe online slot migration and replication.
---
# Kvrocks Cluster Topology & Online Slot Migration Hygiene

## Operational Guidance
- Use kvrocks-controller (or atomic CLUSTERX SETNODES version increments) to keep topology epochs consistent across every shard, verifying replication lag before initiating failovers.
- Throttle migrate-speed and pipeline-size during online CLUSTERX MIGRATE operations so cross-shard slot transfers do not spike p99 tail latency for live traffic.

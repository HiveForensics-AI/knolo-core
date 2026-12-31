---
name: sharded-raft-namespaces-and-coordinator-ha
description: Partition high-write metadata workloads across Oxia namespaces/shards with HA Coordinator failover.
---
# Sharded Raft Namespace Sizing & Coordinator Availability

## Operational Guidance
- Choose initialShardCount per Oxia namespace based on expected write concurrency and keyspace size so metadata writes scale horizontally across multiple Raft leaders instead of bottlenecking a single consensus group.
- Run the Oxia Coordinator with Kubernetes leader election (or Raft/file metadata store) and spread Oxia Server StatefulSet pods across 3 availability zones with replicationFactor=3.

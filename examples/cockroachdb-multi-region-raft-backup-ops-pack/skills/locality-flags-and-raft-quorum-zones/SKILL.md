---
name: locality-flags-and-raft-quorum-zones
description: Guarantee zero-downtime zone/region failover in CockroachDB clusters.
---
# Node Locality Flags, Odd Replicas & Clock Sync Guards

## Operational Guidance
- Start every CockroachDB node with accurate --locality=region=...,zone=... flags across at least 3 failure domains so Raft replicas spread evenly without losing quorum on a zone outage.
- Enforce --max-offset=500ms (or tighter with Chrony/PTP) and monitor clock offset metrics closely since severe clock drift causes nodes to self-terminate to protect serializable consistency.

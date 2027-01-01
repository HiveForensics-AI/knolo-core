---
name: agency-raft-and-cluster-topology
description: Deploy resilient ArangoDB clusters with isolated Agency consensus nodes and clean failover.
---
# 3-Node Raft Agency & Coordinator/DB-Server Separation

## Operational Guidance
- Run an odd-numbered Agency (3 nodes) on fast low-latency disks dedicated strictly to cluster state consensus, keeping Coordinators stateless behind a load balancer.
- Monitor /_admin/cluster/health across all Agents, Coordinators, and DB-Servers and enforce JWT/mTLS authentication on both internal and external endpoints.

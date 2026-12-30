---
name: voter-standby-spare-role-topology
description: Assign explicit Dqlite voter, standby, and spare roles so large clusters stay fast without Bloated Raft quorums.
---
# Dqlite Voter, Standby & Spare Role Partitioning

## Operational Guidance
- Keep Dqlite voting members at 3 or 5 nodes across failure domains while promoting extra nodes as standby (replicated log without voting latency) or spare so cluster scale-out never slows Raft commit latency.
- Use graceful role handover before decommissioning a Dqlite voter node so leadership transfers cleanly and Raft never loses quorum during planned OS maintenance.

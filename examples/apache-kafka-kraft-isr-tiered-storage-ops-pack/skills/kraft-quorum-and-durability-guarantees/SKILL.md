---
name: kraft-quorum-and-durability-guarantees
description: Operate ZooKeeper-free Kafka clusters with strict durability guarantees.
---
# KRaft Controller Quorum & Zero-Data-Loss Producer Settings

## Operational Guidance
- Deploy 3 or 5 dedicated KRaft controllers on fast local SSDs isolated from broker disk I/O so metadata quorum heartbeats never stall during partition reassignments.
- Combine replication.factor=3, min.insync.replicas=2, unclean.leader.election.enable=false, and producer acks=all + enable.idempotence=true for durable topics.
